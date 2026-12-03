-- 관리자 통계 개편(2026-12-03 사용자: '통계 데이터 싹 갈아엎자', 시안 캔버스 항목대로 '통계 항목은 좋다', '성능 괜찮은지 확인도 하면서 해').
-- 탭마다 함수 하나: 한눈에 admin_overview, 회원 admin_members, 기능 admin_features, 매출 admin_sales(+ 체험 목록 admin_trial_list).
-- 돌려주는 모양은 화면 계약(apps/web 관리자 타입)과 같다. 날짜는 한국 날짜, 시각은 ISO.
--
-- 공통 규칙
-- - 회원 숫자는 모두 내부 계정(internal_users, 20261203150000_internal_accounts.sql)을 뺀다. 로그인 전 방문자(guest_visits)는 회원과 잇지 않아 그대로.
-- - 활동 = 앱을 열었거나(visits) 읽었거나(reads.read_at) 들은 것(reads.listened_at). 읽음·들음은 14일 뒤 지워지므로
--   그보다 앞 날의 날마다 활동·읽음·들음·도장·이슈 분석·가입 다음 날 들음은 daily_stats(20261203170000_daily_stats.sql)가 남긴 값을 쓴다.
--   기간 전체의 '사람 수'(한 사람 한 번)는 날마다 값으로 만들 수 없어서, 기록이 지워진 날이 끼면 null(화면은 '—').
-- - 실제 결제 = purchases에서 샌드박스가 아니고 스토어가 app_store·mac_app_store·play_store. 체험 = period_type 'trial'.
--   체험·취소 예약은 RevenueCat 웹훅 원본(billing_events, environment PRODUCTION)으로 본다.
-- - 비용 usd = usage_log.est_usd 합에서 google:tts를 뺀 값. Google TTS는 매달 100만 자 무료라 화면이 글자 수(ttsMonthChars)로 넘은 만큼만 더한다.
-- - 날짜 조건은 timestamptz 범위(한국 날짜의 시작·끝)로 써서 btree 인덱스(20261203200000_admin_indexes.sql)를 탄다.
-- - 옛 함수(admin_stats_summary·growth·revenue·ops)는 웹을 새로 배포하기 전까지 옛 화면이 쓰므로 여기서 지우지 않는다(배포 뒤 따로 지운다).
-- 성능(로컬, 운영의 약 100배 합성 데이터에서 90일 기간): 맹고-문서/관리자-요약.md '2026-12-03 개편'.

-- 체험 목록: 사람마다 첫 실제 체험(시작이 p_since ~ p_until), 최근 시작한 것부터 p_limit개
create or replace function public.admin_trial_list(p_since timestamptz, p_until timestamptz, p_limit int) returns jsonb
language sql stable security definer set search_path = '' as $$
  with
  t as (
    select distinct on (p.user_id) p.user_id, p.purchased_at as start, p.store, p.expires_at
      from public.purchases p
     where not p.sandbox and p.store in ('app_store', 'mac_app_store', 'play_store')
       and p.kind = 'subscription' and p.period_type = 'trial'
       and not exists (select 1 from public.internal_users i where i.user_id = p.user_id)
     order by p.user_id, p.purchased_at
  ),
  top as (
    select * from t where t.start >= p_since and t.start < p_until order by t.start desc limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'start', top.start,
    'store', top.store,
    'cancelAt', c.event_at,
    'cancelReason', c.reason,
    'uncanceled', coalesce(un.at > lc.at, false),
    'endsAt', coalesce(ie.ends, top.expires_at),
    'expiredAt', ex.at,
    'converted', exists (
      select 1 from public.purchases q
       where q.user_id = top.user_id and not q.sandbox and q.store in ('app_store', 'mac_app_store', 'play_store')
         and q.kind = 'subscription' and coalesce(q.period_type, 'normal') <> 'trial' and q.refunded_at is null and q.purchased_at >= top.start)
  ) order by top.start desc), '[]'::jsonb)
  from top
  left join lateral (
    select e.event_at, e.payload->>'cancel_reason' as reason from public.billing_events e
     where e.user_id = top.user_id and e.type = 'CANCELLATION' and e.environment = 'PRODUCTION' and e.event_at >= top.start
     order by e.event_at limit 1) c on true
  left join lateral (
    select max(e.event_at) as at from public.billing_events e
     where e.user_id = top.user_id and e.type = 'CANCELLATION' and e.environment = 'PRODUCTION' and e.event_at >= top.start) lc on true
  left join lateral (
    select max(e.event_at) as at from public.billing_events e
     where e.user_id = top.user_id and e.type = 'UNCANCELLATION' and e.environment = 'PRODUCTION' and e.event_at >= top.start) un on true
  left join lateral (
    select min(e.event_at) as at from public.billing_events e
     where e.user_id = top.user_id and e.type = 'EXPIRATION' and e.environment = 'PRODUCTION' and e.event_at >= top.start) ex on true
  left join lateral (
    select to_timestamp((e.payload->>'expiration_at_ms')::bigint / 1000.0) as ends from public.billing_events e
     where e.user_id = top.user_id and e.type = 'INITIAL_PURCHASE' and e.environment = 'PRODUCTION'
       and e.event_at >= top.start - interval '1 day' and e.payload->>'expiration_at_ms' is not null
     order by e.event_at limit 1) ie on true;
$$;


-- 한눈에: 기간(cur)과 바로 앞 같은 길이 기간(prev), 가입 다음 날 다시 들음(watch), 단계(flow), 지금 값, 최근 체험, 날마다 추이
create or replace function public.admin_overview(p_from date, p_to date, p_trend_from date, p_watch_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today       date := (now() at time zone 'Asia/Seoul')::date;
  len         int := p_to - p_from + 1;
  pf          date := p_from - len;
  pt          date := p_from - 1;
  -- 앞 기간의 '두 기간 연속'(returning)까지 세려면 앞앞 기간 활동도 읽는다
  lo          date := least(p_from - 2 * len, p_trend_from, p_watch_from);
  -- 가입 다음 날 활동을 보려고 하루 더(오늘까지)
  hi          date := least(p_to + 1, (now() at time zone 'Asia/Seoul')::date);
  reads_from  date := (now() at time zone 'Asia/Seoul')::date - 13;
  guest_first date;
  ix          uuid[];
  out         jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;
  select min(date) into guest_first from public.guest_visits;

  with
  per as (
    select * from (values ('cur'::text, p_from, p_to), ('prev', pf, pt), ('prev2', pf - len, pf - 1)) v(k, a, b)
  ),
  -- 읽음·들음은 한 번 훑어 두 시각을 함께 본다(reads는 14일치만 있어 범위 인덱스보다 순차 읽기가 빠르다)
  acts as (
    select v.user_id, v.date as d from public.visits v
     where v.date between lo and hi and v.user_id <> all (ix)
    union
    select r.user_id, (x.t at time zone 'Asia/Seoul')::date from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t)
     where x.t >= greatest(lo, reads_from)::timestamp at time zone 'Asia/Seoul'
       and x.t < (hi + 1)::timestamp at time zone 'Asia/Seoul' and r.user_id <> all (ix)
  ),
  act_d as (select a.d, count(*) as n from acts a group by a.d),
  -- 날마다 활동: 읽음·들음이 지워진 날은 그날 남긴 값(daily_stats)
  dact as (
    select g.d, case when g.d < reads_from then coalesce((ds.data->>'active')::int, a.n, 0) else coalesce(a.n, 0) end as n
      from (select gs::date as d from generate_series(lo::timestamp, p_to::timestamp, interval '1 day') gs) g
      left join act_d a on a.d = g.d
      left join public.daily_stats ds on ds.date = g.d
  ),
  -- 사람마다 어느 기간에 활동했는지(기간 사람 수·두 기간 연속을 한 번에)
  uflag as (
    select a.user_id, bool_or(a.d between p_from and p_to) as c, bool_or(a.d between pf and pt) as p, bool_or(a.d between pf - len and pf - 1) as p2
      from acts a where a.d between pf - len and p_to group by a.user_id
  ),
  vflag as (
    select v.user_id, bool_or(v.date between p_from and p_to) as c, bool_or(v.date between pf and pt) as p
      from public.visits v where v.date between pf and p_to and v.user_id <> all (ix) group by v.user_id
  ),
  sign as materialized (
    select p.id, (p.created_at at time zone 'Asia/Seoul')::date as sd from public.profiles p
     where p.created_at >= least(pf, p_trend_from, p_watch_from)::timestamp at time zone 'Asia/Seoul'
       and p.created_at < (p_to + 1)::timestamp at time zone 'Asia/Seoul' and p.id <> all (ix)
  ),
  g_d as materialized (
    select gv.date as d, count(*) as n from public.guest_visits gv where gv.date between least(pf, p_trend_from) and p_to group by gv.date
  ),
  pay as materialized (
    select * from public.purchases where not sandbox and store in ('app_store', 'mac_app_store', 'play_store') and user_id <> all (ix)
  ),
  paid as materialized (select * from pay where coalesce(period_type, 'normal') <> 'trial'),
  tr as materialized (select user_id, min(purchased_at) as at from pay where kind = 'subscription' and period_type = 'trial' group by user_id),
  cn as materialized (
    select e.user_id, e.event_at from public.billing_events e
     where e.type = 'CANCELLATION' and e.environment = 'PRODUCTION' and e.user_id <> all (ix)
  ),
  cost_d as materialized (
    select (l.at at time zone 'Asia/Seoul')::date as d, sum(l.est_usd) as usd from public.usage_log l
     where l.at >= pf::timestamp at time zone 'Asia/Seoul' and l.at < (p_to + 1)::timestamp at time zone 'Asia/Seoul'
       and not (l.provider = 'google' and l.kind = 'tts')
     group by 1
  ),
  pstat as (
    select per.k,
      case when guest_first is null or per.b < guest_first then null
           else (select coalesce(sum(g.n), 0) from g_d g where g.d between per.a and per.b) end as guests,
      (select count(*) from vflag where case per.k when 'cur' then vflag.c else vflag.p end) as members,
      (select count(*) from sign s where s.sd between per.a and per.b) as signups,
      (select count(*) from uflag where case per.k when 'cur' then uflag.c else uflag.p end) as active,
      round((select coalesce(sum(x.n), 0) from dact x where x.d between per.a and per.b)::numeric / len, 1) as dau_avg,
      (select count(*) from uflag where case per.k when 'cur' then uflag.c and uflag.p else uflag.p and uflag.p2 end) as back_n,
      (select count(*) from tr where tr.at >= per.a::timestamp at time zone 'Asia/Seoul' and tr.at < (per.b + 1)::timestamp at time zone 'Asia/Seoul') as trials,
      (select count(distinct cn.user_id) from cn where cn.event_at >= per.a::timestamp at time zone 'Asia/Seoul' and cn.event_at < (per.b + 1)::timestamp at time zone 'Asia/Seoul') as cancels,
      (select coalesce(sum(price), 0) from paid where refunded_at is null and currency = 'KRW'
          and purchased_at >= per.a::timestamp at time zone 'Asia/Seoul' and purchased_at < (per.b + 1)::timestamp at time zone 'Asia/Seoul') as krw,
      (select coalesce(sum(price_usd), 0) from paid where refunded_at is null and currency is distinct from 'KRW'
          and purchased_at >= per.a::timestamp at time zone 'Asia/Seoul' and purchased_at < (per.b + 1)::timestamp at time zone 'Asia/Seoul') as usd,
      (select coalesce(sum(c.usd), 0) from cost_d c where c.d between per.a and per.b) as cost_usd
    from per where per.k <> 'prev2'
  ),
  -- 가입한 날마다: 다음 날이 다 지난 사람(n), 그중 다음 날 다시 온 사람(ret), 다음 날 들은 사람(lis, 지워진 날은 daily_stats d1)
  coh as (select s.id, s.sd from sign s where s.sd between least(p_from, p_watch_from) and p_to),
  coh_ret as (select distinct c.id from coh c join acts a on a.user_id = c.id and a.d = c.sd + 1),
  coh_lis as (
    select distinct c.id from coh c join public.reads r on r.user_id = c.id
     where c.sd + 1 >= reads_from
       and r.listened_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and r.listened_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
  ),
  cday as (
    select c.sd,
      count(*) filter (where c.sd + 1 < today) as n,
      count(*) filter (where c.sd + 1 >= today) as pending,
      count(*) filter (where c.sd + 1 < today and r.id is not null) as ret,
      count(*) filter (where c.sd + 1 < today and l.id is not null) as lis_live
      from coh c left join coh_ret r on r.id = c.id left join coh_lis l on l.id = c.id
     group by c.sd
  ),
  cday2 as (
    select cd.*, case when cd.n = 0 or cd.sd + 1 >= reads_from then cd.lis_live else (ds.data->'d1'->>'listened')::int end as lis
      from cday cd left join public.daily_stats ds on ds.date = cd.sd + 1
  ),
  daily as (
    select g.d,
      case when guest_first is null or g.d < guest_first then null else coalesce(gd.n, 0) end as guests,
      (select count(*) from sign s where s.sd = g.d) as signups,
      x.n as active
      from (select gs::date as d from generate_series(p_trend_from::timestamp, p_to::timestamp, interval '1 day') gs) g
      left join g_d gd on gd.d = g.d
      left join dact x on x.d = g.d
  )
  select jsonb_build_object(
    'today', today,
    'range', jsonb_build_object('from', p_from, 'to', p_to, 'prevFrom', pf, 'prevTo', pt),
    'watch', jsonb_build_object(
      'n', (select coalesce(sum(n), 0) from cday2 where sd >= p_watch_from),
      'listened', (select coalesce(sum(lis), 0) from cday2 where sd >= p_watch_from),
      'returned', (select coalesce(sum(ret), 0) from cday2 where sd >= p_watch_from),
      'pending', (select coalesce(sum(pending), 0) from cday2 where sd >= p_watch_from),
      'days', (select coalesce(jsonb_agg(jsonb_build_object('date', sd, 'n', n, 'listened', coalesce(lis, 0)) order by sd desc), '[]'::jsonb)
                 from (select * from cday2 where sd >= p_watch_from and n > 0 order by sd desc limit 7) w)
    ),
    'cur', (select jsonb_build_object('guests', guests, 'members', members, 'signups', signups, 'active', active, 'dauAvg', dau_avg,
              'returning', back_n, 'trials', trials, 'cancels', cancels, 'krw', krw, 'usd', usd, 'costUsd', cost_usd) from pstat where k = 'cur'),
    'prev', (select jsonb_build_object('guests', guests, 'members', members, 'signups', signups, 'active', active, 'dauAvg', dau_avg,
              'returning', back_n, 'trials', trials, 'cancels', cancels, 'krw', krw, 'usd', usd, 'costUsd', cost_usd) from pstat where k = 'prev'),
    'now', jsonb_build_object(
      'paying', (select count(distinct user_id) from paid where kind = 'subscription' and refunded_at is null and purchased_at <= now() and expires_at > now()),
      'trialing', (select count(distinct user_id) from pay where kind = 'subscription' and period_type = 'trial' and refunded_at is null and purchased_at <= now() and expires_at > now()),
      'cancelPending', (select count(*) from public.subscriptions s
                         where s.status in ('trial', 'active', 'past_due') and s.cancel_at_period_end and s.current_period_end > now() and s.user_id <> all (ix))
    ),
    'flow', jsonb_build_object(
      'guests', (select guests from pstat where k = 'cur'),
      'signups', (select signups from pstat where k = 'cur'),
      'judged', (select coalesce(sum(n), 0) from cday2 where sd >= p_from),
      'returned', (select coalesce(sum(ret), 0) from cday2 where sd >= p_from),
      'listened', (select coalesce(sum(lis), 0) from cday2 where sd >= p_from)
    ),
    'trials', public.admin_trial_list('-infinity', now(), 5),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'guests', guests, 'signups', signups, 'active', active) order by d), '[]'::jsonb) from daily)
  ) into out;
  return out;
end;
$$;


-- 회원: 날마다 방문, 플랫폼, 가입, 가입 주별 재방문(최근 8주), 지금 회원 상태, 14일 중 온 날 수
create or replace function public.admin_members(p_from date, p_to date, p_trend_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today       date := (now() at time zone 'Asia/Seoul')::date;
  len         int := p_to - p_from + 1;
  w0          date := date_trunc('week', p_to::timestamp)::date;
  lo          date := least(date_trunc('week', p_to::timestamp)::date - 49, p_to - 29, p_trend_from);
  reads_from  date := (now() at time zone 'Asia/Seoul')::date - 13;
  guest_first date;
  ix          uuid[];
  out         jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;
  select min(date) into guest_first from public.guest_visits;

  with
  acts as (
    select v.user_id, v.date as d from public.visits v where v.date between lo and today and v.user_id <> all (ix)
    union
    select r.user_id, (x.t at time zone 'Asia/Seoul')::date from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t)
     where x.t >= greatest(lo, reads_from)::timestamp at time zone 'Asia/Seoul' and r.user_id <> all (ix)
  ),
  mem as (
    select p.id, (p.created_at at time zone 'Asia/Seoul')::date as sd from public.profiles p
     where p.created_at < (p_to + 1)::timestamp at time zone 'Asia/Seoul' and p.id <> all (ix)
  ),
  vis as materialized (select v.user_id, v.date, v.platform from public.visits v where v.date between least(p_from, p_trend_from) and p_to and v.user_id <> all (ix)),
  vis_d as materialized (select vis.date as d, count(distinct vis.user_id) as n from vis group by vis.date),
  g_d as (select gv.date as d, count(*) as n from public.guest_visits gv where gv.date between p_trend_from and p_to group by gv.date),
  -- 가입 주별(최근 8주): 다음 날, 7~13일 뒤, 30~36일 뒤 활동. 다음 날 들음은 지워진 날이면 daily_stats d1
  cm as (select m.id, m.sd from mem m where m.sd >= w0 - 49),
  r1 as (select distinct c.id from cm c join acts a on a.user_id = c.id and a.d = c.sd + 1),
  r7 as (select distinct c.id from cm c join acts a on a.user_id = c.id and a.d between c.sd + 7 and c.sd + 13),
  r30 as (select distinct c.id from cm c join acts a on a.user_id = c.id and a.d between c.sd + 30 and c.sd + 36),
  l1 as (
    select distinct c.id from cm c join public.reads r on r.user_id = c.id
     where c.sd + 1 >= reads_from
       and r.listened_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and r.listened_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
  ),
  cday as (
    select c.sd, count(*) as n,
      count(*) filter (where c.sd + 1 < today) as d1b,
      count(*) filter (where c.sd + 1 < today and r1.id is not null) as d1,
      count(*) filter (where c.sd + 1 < today and l1.id is not null) as l1_live,
      count(*) filter (where c.sd + 7 < today) as d7b,
      count(*) filter (where c.sd + 7 < today and r7.id is not null) as d7,
      count(*) filter (where c.sd + 30 < today) as d30b,
      count(*) filter (where c.sd + 30 < today and r30.id is not null) as d30
      from cm c left join r1 on r1.id = c.id left join r7 on r7.id = c.id left join r30 on r30.id = c.id left join l1 on l1.id = c.id
     group by c.sd
  ),
  cday2 as (
    select cd.*, case when cd.d1b = 0 or cd.sd + 1 >= reads_from then cd.l1_live else (ds.data->'d1'->>'listened')::int end as lis
      from cday cd left join public.daily_stats ds on ds.date = cd.sd + 1
  ),
  weeks as (
    select (w0 - 7 * k) as week from generate_series(0, 7) k
  ),
  coh as (
    select w.week,
      coalesce(sum(c.n), 0) as n, coalesce(sum(c.d1b), 0) as d1b, coalesce(sum(c.d1), 0) as d1,
      -- 가입한 날이 있는데 다음 날 들음을 모르는 날이 끼면 null. 가입자가 없는 주(left join이 c.* 모두 null인 줄 하나)는 0(2026-12-03 정합성 검증)
      case when bool_or(c.sd is not null and c.lis is null) then null else coalesce(sum(c.lis), 0) end as d1l,
      coalesce(sum(c.d7b), 0) as d7b, coalesce(sum(c.d7), 0) as d7, coalesce(sum(c.d30b), 0) as d30b, coalesce(sum(c.d30), 0) as d30
      from weeks w left join cday2 c on c.sd between w.week and w.week + 6
     group by w.week
  ),
  -- p_to 기준 상태와 14일 중 온 날 수
  ua as (
    select a.user_id,
      bool_or(a.d between p_to - 6 and p_to) as a7,
      bool_or(a.d between p_to - 13 and p_to - 7) as a14,
      bool_or(a.d between p_to - 29 and p_to - 7) as a30,
      count(*) filter (where a.d between p_to - 13 and p_to) as days14
      from acts a where a.d between p_to - 29 and p_to group by a.user_id
  ),
  st as (
    select m.sd >= p_to - 6 as is_new, coalesce(ua.a7, false) as a7, coalesce(ua.a14, false) as a14, coalesce(ua.a30, false) as a30,
           coalesce(ua.days14, 0) as days14
      from mem m left join ua on ua.user_id = m.id
  ),
  -- 등급(2026-12-03 사용자 '등급도 볼 수 있게, 현재 등급별 인원 수'): 지금 값. 등급은 화면이 core tierOf로 정한다(SQL로 따라 만들지 않는다).
  -- 도장 찍은 날 = 오늘까지 최근 14일(core STAMP_DAYS_WINDOW) 도장 키의 서로 다른 날짜(apps/web/lib/server/abilities.ts stampDaysOf와 같게)
  stamp_days as (
    select l.user_id, count(distinct split_part(l.key, ':', 2)) as n from public.ability_log l
     where l.key like 'stamp:%' and l.created_at >= (today - 13)::timestamp at time zone 'Asia/Seoul' and l.user_id <> all (ix)
     group by l.user_id
  ),
  ab as (
    select a.user_id, a.scores, a.gold, a.started_on from public.abilities a
      join public.profiles p on p.id = a.user_id
     where a.user_id <> all (ix)
  )
  select jsonb_build_object(
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', g.d,
        'guests', case when guest_first is null or g.d < guest_first then null else coalesce(gd.n, 0) end,
        'members', coalesce(vd.n, 0)) order by g.d), '[]'::jsonb)
      from (select gs::date as d from generate_series(p_trend_from::timestamp, p_to::timestamp, interval '1 day') gs) g
      left join g_d gd on gd.d = g.d
      left join vis_d vd on vd.d = g.d
    ),
    'guestPlatforms', (
      select jsonb_build_object(
        'web', count(*) filter (where gv.platform = 'web'),
        'ios', count(*) filter (where gv.platform = 'ios'),
        'android', count(*) filter (where gv.platform = 'android'))
        from public.guest_visits gv where gv.date between p_from and p_to
    ),
    'memberPlatforms', (
      select jsonb_build_object(
        'web', count(distinct vis.user_id) filter (where vis.platform = 'web'),
        'ios', count(distinct vis.user_id) filter (where vis.platform = 'ios'),
        'android', count(distinct vis.user_id) filter (where vis.platform = 'android'))
        from vis where vis.date between p_from and p_to
    ),
    'signups', (select count(*) from mem where sd between p_from and p_to),
    'prevSignups', (select count(*) from mem where sd between p_from - len and p_from - 1),
    'total', (select count(*) from mem),
    'pushOn', (select count(*) from public.profiles p where p.push_enabled and p.id <> all (ix)),
    'providers', (
      select jsonb_build_object(
        'google', count(*) filter (where u.raw_app_meta_data->>'provider' = 'google'),
        'apple', count(*) filter (where u.raw_app_meta_data->>'provider' = 'apple'),
        'other', count(*) filter (where coalesce(u.raw_app_meta_data->>'provider', '') not in ('google', 'apple')))
        from mem m join auth.users u on u.id = m.id
    ),
    'cohorts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'week', week, 'n', n, 'd1Base', d1b, 'd1', d1, 'd1Listen', d1l, 'd7Base', d7b, 'd7', d7, 'd30Base', d30b, 'd30', d30) order by week desc), '[]'::jsonb)
        from coh
    ),
    'states', (
      select jsonb_build_object(
        'new', count(*) filter (where is_new),
        'continuing', count(*) filter (where not is_new and a7 and a14),
        'back', count(*) filter (where not is_new and a7 and not a14),
        'resting', count(*) filter (where not is_new and not a7 and a30),
        'gone', count(*) filter (where not is_new and not a7 and not a30))
        from st
    ),
    'activeDays', (
      select jsonb_agg(coalesce(h.n, 0) order by k)
        from generate_series(0, 14) k left join (select days14, count(*) as n from st group by days14) h on h.days14 = k
    ),
    -- [listen, read, analyze, insight, foresee, endure, stampDays, gold, started], 순서는 core ABILITY_IDS
    'abilities', (
      select coalesce(jsonb_agg(jsonb_build_array(
        round(coalesce((ab.scores->>'listen')::numeric, 30), 1),
        round(coalesce((ab.scores->>'read')::numeric, 30), 1),
        round(coalesce((ab.scores->>'analyze')::numeric, 30), 1),
        round(coalesce((ab.scores->>'insight')::numeric, 30), 1),
        round(coalesce((ab.scores->>'foresee')::numeric, 30), 1),
        round(coalesce((ab.scores->>'endure')::numeric, 30), 1),
        coalesce(sd.n, 0),
        case when ab.gold then 1 else 0 end,
        case when ab.started_on is not null then 1 else 0 end)), '[]'::jsonb)
        from ab left join stamp_days sd on sd.user_id = ab.user_id
    ),
    'abilityNone', (
      select count(*) from public.profiles p
       where p.id <> all (ix) and not exists (select 1 from public.abilities a where a.user_id = p.id)
    )
  ) into out;
  return out;
end;
$$;


-- 기능: 기간 활동 회원, 기능별 쓴 사람·횟수, 출퇴근 알림(보냄·눌러 들어옴), 기기·앱 버전
create or replace function public.admin_features(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today        date := (now() at time zone 'Asia/Seoul')::date;
  len          int := p_to - p_from + 1;
  t_from       timestamptz := p_from::timestamp at time zone 'Asia/Seoul';
  t_to         timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Seoul';
  -- 기록이 남아 있는 첫날(그 앞은 daily_stats). 기능을 만들기 전 날은 0으로 본다
  reads_from   date := (now() at time zone 'Asia/Seoul')::date - 13;
  stamps_start date := date '2026-12-02';
  stamps_from  date := greatest(date '2026-12-02', (now() at time zone 'Asia/Seoul')::date - 55);
  ins_start    date := date '2026-11-11';
  ins_from     date := greatest(date '2026-11-11', (now() at time zone 'Asia/Seoul')::date - 29);
  -- 기간 안에 기록이 지워진 날이 있는지(기능을 만들기 전 날은 기록이 없었을 뿐이라 지워진 게 아니다)
  reads_lost   boolean := p_from < (now() at time zone 'Asia/Seoul')::date - 13;
  stamps_lost  boolean := p_from < greatest(date '2026-12-02', (now() at time zone 'Asia/Seoul')::date - 55)
                          and (now() at time zone 'Asia/Seoul')::date - 55 > date '2026-12-02';
  ins_lost     boolean := p_from < greatest(date '2026-11-11', (now() at time zone 'Asia/Seoul')::date - 29)
                          and (now() at time zone 'Asia/Seoul')::date - 29 > date '2026-11-11';
  opens_first  date;
  ix           uuid[];
  -- 지워진 날의 합(daily_stats). 하루라도 값이 없으면 null
  old_reads    bigint;
  old_listens  bigint;
  old_am       bigint;
  old_pm       bigint;
  old_made     bigint;
  old_opened   bigint;
  out          jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;
  select min(date) into opens_first from public.push_opens;

  select
    case when count(*) filter (where ds.data->'reads' is null or ds.data->>'reads' is null) > 0 then null else sum((ds.data->>'reads')::bigint) end,
    case when count(*) filter (where ds.data->>'listens' is null) > 0 then null else sum((ds.data->>'listens')::bigint) end
    into old_reads, old_listens
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, reads_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;
  select
    case when count(*) filter (where g.d >= stamps_start and ds.data->'stamps'->>'am' is null) > 0 then null
         else coalesce(sum((ds.data->'stamps'->>'am')::bigint) filter (where g.d >= stamps_start), 0) end,
    case when count(*) filter (where g.d >= stamps_start and ds.data->'stamps'->>'pm' is null) > 0 then null
         else coalesce(sum((ds.data->'stamps'->>'pm')::bigint) filter (where g.d >= stamps_start), 0) end
    into old_am, old_pm
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, stamps_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;
  select
    case when count(*) filter (where g.d >= ins_start and ds.data->'insights'->>'made' is null) > 0 then null
         else coalesce(sum((ds.data->'insights'->>'made')::bigint) filter (where g.d >= ins_start), 0) end,
    case when count(*) filter (where g.d >= ins_start and ds.data->'insights'->>'opened' is null) > 0 then null
         else coalesce(sum((ds.data->'insights'->>'opened')::bigint) filter (where g.d >= ins_start), 0) end
    into old_made, old_opened
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, ins_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;

  with
  acts as (
    select v.user_id from public.visits v where v.date between p_from and p_to and v.user_id <> all (ix)
    union
    select r.user_id from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t)
     where x.t >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and x.t < t_to and r.user_id <> all (ix)
  ),
  rd as (
    select r.user_id, r.read_at from public.reads r
     where r.read_at >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and r.read_at < t_to and r.user_id <> all (ix)
  ),
  ls as (
    select r.user_id, r.listened_at from public.reads r
     where r.listened_at >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and r.listened_at < t_to and r.user_id <> all (ix)
  ),
  stp as (
    select l.user_id, right(l.key, 2) as slot from public.ability_log l
     where l.key like 'stamp:%' and l.created_at >= greatest(t_from, stamps_from::timestamp at time zone 'Asia/Seoul') and l.created_at < t_to
       and l.user_id <> all (ix)
  ),
  ins_made as (
    select bi.user_id from public.briefing_insights bi
     where bi.date between greatest(p_from, ins_from) and p_to and bi.user_id <> all (ix)
       and jsonb_array_length(coalesce(bi.data->'flows', '[]'::jsonb)) > 0
  ),
  ins_open as (
    select bi.user_id from public.briefing_insights bi
     where bi.date between greatest(p_from, ins_from) and p_to and bi.user_id <> all (ix)
       and jsonb_array_length(coalesce(bi.data->'marks'->'opened', '[]'::jsonb)) > 0
  ),
  rep as (
    select r.user_id, r.seen_at, r.created_at from public.reports r
     where ((r.seen_at >= t_from and r.seen_at < t_to) or (r.created_at >= t_from and r.created_at < t_to)) and r.user_id <> all (ix)
  ),
  ask as (
    select l.user_id from public.usage_log l
     where l.at >= t_from and l.at < t_to and l.provider = 'maengo' and l.kind = 'ask' and l.user_id <> all (ix)
  ),
  quiz as (select q.user_id from public.quiz_picks q where q.created_at >= t_from and q.created_at < t_to and q.user_id <> all (ix)),
  fol as (select f.user_id from public.result_follows f where f.created_at >= t_from and f.created_at < t_to and f.user_id <> all (ix)),
  noti as (
    select n.user_id, n.read_at, n.created_at from public.notifications n
     where ((n.read_at >= t_from and n.read_at < t_to) or (n.created_at >= t_from and n.created_at < t_to)) and n.user_id <> all (ix)
  ),
  dj as materialized (
    select j.slot, j.status, j.date >= p_from as cur, count(*) as n from public.delivery_jobs j
     where j.date between p_from - len and p_to and j.user_id <> all (ix)
     group by 1, 2, 3
  ),
  po as (select o.kind from public.push_opens o where o.date between p_from and p_to and o.user_id <> all (ix)),
  feat as (
    select 'listen' as key,
      case when not reads_lost then (select count(distinct user_id) from ls) end as users,
      case when not reads_lost then (select count(*) from ls) else old_listens + (select count(*) from ls) end as count,
      null::bigint as extra, date '2026-10-09' as since, 1 as ord
    union all
    select 'read',
      case when not reads_lost then (select count(distinct user_id) from rd) end,
      case when not reads_lost then (select count(*) from rd) else old_reads + (select count(*) from rd) end,
      null, date '2026-10-09', 2
    union all
    select 'report',
      (select count(distinct user_id) from rep where seen_at >= t_from and seen_at < t_to),
      (select count(*) from rep where seen_at >= t_from and seen_at < t_to),
      (select count(*) from rep where created_at >= t_from and created_at < t_to),
      (select min(created_at at time zone 'Asia/Seoul')::date from public.reports), 3
    union all
    select 'stamp_pm',
      case when not stamps_lost then (select count(distinct user_id) from stp where slot = 'pm') end,
      case when not stamps_lost then (select count(*) from stp where slot = 'pm') else old_pm + (select count(*) from stp where slot = 'pm') end,
      null, stamps_start, 4
    union all
    select 'stamp_am',
      case when not stamps_lost then (select count(distinct user_id) from stp where slot = 'am') end,
      case when not stamps_lost then (select count(*) from stp where slot = 'am') else old_am + (select count(*) from stp where slot = 'am') end,
      null, stamps_start, 5
    union all
    select 'insight',
      case when not ins_lost then (select count(distinct user_id) from ins_open) end,
      case when not ins_lost then (select count(*) from ins_open) else old_opened + (select count(*) from ins_open) end,
      case when not ins_lost then (select count(*) from ins_made) else old_made + (select count(*) from ins_made) end,
      ins_start, 6
    union all
    select 'bookmark',
      (select count(distinct r.user_id) from public.reads r where r.starred and r.user_id <> all (ix)),
      (select count(*) from public.reads r where r.starred and r.user_id <> all (ix)),
      null, null, 7
    union all
    select 'ask', (select count(distinct user_id) from ask), (select count(*) from ask), null,
      (select (l.at at time zone 'Asia/Seoul')::date from public.usage_log l where l.provider = 'maengo' and l.kind = 'ask' order by l.at limit 1), 8
    union all
    select 'quiz', (select count(distinct user_id) from quiz), (select count(*) from quiz), null,
      (select min(q.created_at at time zone 'Asia/Seoul')::date from public.quiz_picks q), 9
    union all
    select 'follow', (select count(distinct user_id) from fol), (select count(*) from fol), null,
      (select min(f.created_at at time zone 'Asia/Seoul')::date from public.result_follows f), 10
    union all
    select 'notif',
      (select count(distinct user_id) from noti where read_at >= t_from and read_at < t_to),
      (select count(*) from noti where read_at >= t_from and read_at < t_to),
      (select count(*) from noti where created_at >= t_from and created_at < t_to),
      (select min(n.created_at at time zone 'Asia/Seoul')::date from public.notifications n), 11
  )
  select jsonb_build_object(
    'active', (select count(*) from acts),
    'features', (select jsonb_agg(jsonb_build_object('key', key, 'users', users, 'count', count, 'extra', extra, 'since', since) order by ord) from feat),
    'push', (
      select jsonb_agg(jsonb_build_object(
        'slot', s.slot,
        'sent', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'sent'),
        'opened', case when opens_first is null or p_to < opens_first then null else (select count(*) from po where po.kind = s.slot) end,
        'muted', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'muted'),
        'had', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'had'),
        'failed', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'failed'),
        'noDevice', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'no_device'),
        'prevSent', (select coalesce(sum(n), 0) from dj where not dj.cur and dj.slot = s.slot and dj.status = 'sent')) order by s.ord)
        from (values ('am', 1), ('pm', 2)) s(slot, ord)
    ),
    'pushOther', case when opens_first is null or p_to < opens_first then null else (select count(*) from po where po.kind in ('report', 'other')) end,
    'pushOpensSince', opens_first,
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'version', app_version, 'n', n) order by n desc, platform, app_version), '[]'::jsonb)
        from (select t.platform, t.app_version, count(*) as n from public.device_tokens t where t.user_id <> all (ix) group by 1, 2) d
    )
  ) into out;
  return out;
end;
$$;


-- 매출: 기간과 앞 기간 매출·비용, 지금 구독 상태, 최근 90일 체험, 취소 예약 이유, 핫부스터, 날마다 비용·이번 달 항목별
create or replace function public.admin_sales(p_from date, p_to date, p_trend_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  len      int := p_to - p_from + 1;
  t_from   timestamptz := p_from::timestamp at time zone 'Asia/Seoul';
  t_to     timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Seoul';
  t_pfrom  timestamptz := (p_from - len)::timestamp at time zone 'Asia/Seoul';
  m_from   timestamptz := date_trunc('month', p_to::timestamp) at time zone 'Asia/Seoul';
  m_to     timestamptz := (date_trunc('month', p_to::timestamp) + interval '1 month') at time zone 'Asia/Seoul';
  ix       uuid[];
  out      jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;

  with
  pay as (
    select * from public.purchases where not sandbox and store in ('app_store', 'mac_app_store', 'play_store') and user_id <> all (ix)
  ),
  paid as (select * from pay where coalesce(period_type, 'normal') <> 'trial'),
  paid_r as (select * from paid where purchased_at >= t_pfrom and purchased_at < t_to),
  -- 지금 유료 구독 기간 안인 사람마다 마지막 구독 결제
  live as (
    select distinct on (user_id) user_id, price, currency, price_usd from paid
     where kind = 'subscription' and refunded_at is null and purchased_at <= now() and expires_at > now()
     order by user_id, purchased_at desc
  ),
  cost as (
    select (l.at at time zone 'Asia/Seoul')::date as d, sum(l.est_usd) as usd from public.usage_log l
     where l.at >= least(t_pfrom, p_trend_from::timestamp at time zone 'Asia/Seoul') and l.at < t_to
       and not (l.provider = 'google' and l.kind = 'tts')
     group by 1
  ),
  bo as (
    select b.reason, b.expires_at, b.purchased_at from public.boosters b
     where b.created_at >= t_from and b.created_at < t_to and b.user_id <> all (ix)
  )
  select jsonb_build_object(
    'cur', jsonb_build_object(
      'krw', (select coalesce(sum(price), 0) from paid_r where purchased_at >= t_from and refunded_at is null and currency = 'KRW'),
      'usd', (select coalesce(sum(price_usd), 0) from paid_r where purchased_at >= t_from and refunded_at is null and currency is distinct from 'KRW'),
      'unpriced', (select count(*) from paid_r where purchased_at >= t_from and refunded_at is null and price is null and price_usd is null),
      'payers', (select count(distinct user_id) from paid_r where purchased_at >= t_from and refunded_at is null),
      'subscriptions', (select count(*) from paid_r where purchased_at >= t_from and kind = 'subscription'),
      'refunds', (select count(*) from pay where refunded_at >= t_from and refunded_at < t_to),
      'costUsd', (select coalesce(sum(usd), 0) from cost where d between p_from and p_to)
    ),
    'prev', jsonb_build_object(
      'krw', (select coalesce(sum(price), 0) from paid_r where purchased_at < t_from and refunded_at is null and currency = 'KRW'),
      'usd', (select coalesce(sum(price_usd), 0) from paid_r where purchased_at < t_from and refunded_at is null and currency is distinct from 'KRW'),
      'costUsd', (select coalesce(sum(usd), 0) from cost where d between p_from - len and p_from - 1)
    ),
    'now', jsonb_build_object(
      'paying', (select count(*) from live),
      'trialing', (select count(distinct user_id) from pay where kind = 'subscription' and period_type = 'trial' and refunded_at is null and purchased_at <= now() and expires_at > now()),
      'cancelPending', (select count(*) from public.subscriptions s
                         where s.status in ('trial', 'active', 'past_due') and s.cancel_at_period_end and s.current_period_end > now() and s.user_id <> all (ix)),
      'mrr', jsonb_build_object(
        'krw', (select coalesce(sum(price), 0) from live where currency = 'KRW'),
        'usd', (select coalesce(sum(price_usd), 0) from live where currency is distinct from 'KRW'))
    ),
    'trials', public.admin_trial_list((p_to - 89)::timestamp at time zone 'Asia/Seoul', t_to, 500),
    'cancelReasons', (
      select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb) from (
        select coalesce(e.payload->>'cancel_reason', 'UNKNOWN') as reason, count(distinct e.user_id) as n from public.billing_events e
         where e.type = 'CANCELLATION' and e.environment = 'PRODUCTION' and e.event_at >= t_from and e.event_at < t_to and e.user_id <> all (ix)
         group by 1) x
    ),
    'boosters', jsonb_build_object(
      'made', (select count(*) from bo),
      'shown', (select count(*) from bo where expires_at is not null),
      'paid', (select count(*) from bo where purchased_at is not null),
      'byReason', (select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb) from (select reason, count(*) as n from bo group by reason) x)
    ),
    'cost', jsonb_build_object(
      'daily', (
        select coalesce(jsonb_agg(jsonb_build_object('date', g.d, 'usd', coalesce(c.usd, 0)) order by g.d), '[]'::jsonb)
          from (select gs::date as d from generate_series(p_trend_from::timestamp, p_to::timestamp, interval '1 day') gs) g
          left join cost c on c.d = g.d
      ),
      'monthByKind', (
        select coalesce(jsonb_object_agg(k, usd), '{}'::jsonb) from (
          select l.provider || ':' || l.kind as k, round(sum(l.est_usd)::numeric, 4) as usd from public.usage_log l
           where l.at >= m_from and l.at < m_to group by 1 having sum(l.est_usd) > 0) x
      ),
      'ttsMonthChars', (select coalesce(sum(l.units), 0) from public.usage_log l where l.at >= m_from and l.at < m_to and l.provider = 'google' and l.kind = 'tts')
    )
  ) into out;
  return out;
end;
$$;

revoke all on function public.admin_trial_list(timestamptz, timestamptz, int) from public, anon, authenticated;
revoke all on function public.admin_overview(date, date, date, date) from public, anon, authenticated;
revoke all on function public.admin_members(date, date, date) from public, anon, authenticated;
revoke all on function public.admin_features(date, date) from public, anon, authenticated;
revoke all on function public.admin_sales(date, date, date) from public, anon, authenticated;
grant execute on function public.admin_trial_list(timestamptz, timestamptz, int) to service_role;
grant execute on function public.admin_overview(date, date, date, date) to service_role;
grant execute on function public.admin_members(date, date, date) to service_role;
grant execute on function public.admin_features(date, date) to service_role;
grant execute on function public.admin_sales(date, date, date) to service_role;
