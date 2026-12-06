-- 앵커 브리핑 들음도 '들음'으로 센다(2026-12-06 사용자: 관리자 '가입 다음 날 다시 들은 사람' 검증 → '이상한 점 2도 수정해').
-- '들음'은 플레이어로 소식을 하나씩 들을 때만 reads.listened_at에 남아, 앵커 브리핑(12-05~, 12-06부터 알림을 누르면 먼저 열림)만 들은 사람이 빠졌다.
-- anchor_listens: 앵커 소리가 10초 넘게 나면 그날 그때(오전·오후) 한 줄(app/api/anchor/heard, components/providers/AnchorProvider.tsx).
--   소식 데이터처럼 14일만 둔다(남길 때 14일 지난 줄을 API가 지운다).
-- 바꾼 함수(20261203210000_admin_tabs_v2·20261203170000_daily_stats의 정의 그대로에 앵커만 더함):
--   admin_overview 가입 다음 날 들음(coh_lis) → 4주 관찰 숫자·단계의 들음
--   admin_members 가입 주별 다음 날 들음(l1)
--   snapshot_daily_stats listeners·d1.listened에 앵커 더하고 anchorListeners(그날 앵커 브리핑을 들은 사람 수) 추가

create table if not exists public.anchor_listens (
  user_id   uuid not null references public.profiles on delete cascade,
  date      date not null,   -- 브리핑 날짜(한국)
  slot      text not null check (slot in ('am', 'pm')),
  heard_at  timestamptz not null default now(),
  primary key (user_id, date, slot)
);
create index if not exists anchor_listens_heard_at_idx on public.anchor_listens (heard_at);
alter table public.anchor_listens enable row level security;
revoke all on table public.anchor_listens from anon, authenticated;
grant select, insert, update, delete on table public.anchor_listens to service_role;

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
    select c.id from coh c join public.reads r on r.user_id = c.id
     where c.sd + 1 >= reads_from
       and r.listened_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and r.listened_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
    union
    -- 앵커 브리핑을 들은 것도 들음(2026-12-06, anchor_listens)
    select c.id from coh c join public.anchor_listens al on al.user_id = c.id
     where c.sd + 1 >= reads_from
       and al.heard_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and al.heard_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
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
    select c.id from cm c join public.reads r on r.user_id = c.id
     where c.sd + 1 >= reads_from
       and r.listened_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and r.listened_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
    union
    -- 앵커 브리핑을 들은 것도 들음(2026-12-06, anchor_listens)
    select c.id from cm c join public.anchor_listens al on al.user_id = c.id
     where c.sd + 1 >= reads_from
       and al.heard_at >= (c.sd + 1)::timestamp at time zone 'Asia/Seoul' and al.heard_at < (c.sd + 2)::timestamp at time zone 'Asia/Seoul'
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

create or replace function public.snapshot_daily_stats(p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today       date := (now() at time zone 'Asia/Seoul')::date;
  day_start   timestamptz := p_date::timestamp at time zone 'Asia/Seoul';
  day_end     timestamptz := (p_date + 1)::timestamp at time zone 'Asia/Seoul';
  -- 그날 끝(오늘이면 지금)
  at_end      timestamptz := least(now(), (p_date + 1)::timestamp at time zone 'Asia/Seoul');
  acts_ok     boolean := p_date >= date '2026-10-11';
  reads_ok    boolean := p_date >= today - 13;
  stamps_ok   boolean := p_date >= date '2026-12-02' and p_date >= today - 56;
  insights_ok boolean := p_date >= date '2026-11-11' and p_date >= today - 30;
  opens_ok    boolean;
  state_ok    boolean := p_date between today - 1 and today;
  out         jsonb;
begin
  select coalesce(p_date >= min(date), false) into opens_ok from public.push_opens;

  with
  ext as (select p.id from public.profiles p where not exists (select 1 from public.internal_users i where i.user_id = p.id)),
  acts as (
    select v.user_id, v.date as d from public.visits v where v.date between p_date - 29 and p_date
    union
    select r.user_id, (r.read_at at time zone 'Asia/Seoul')::date from public.reads r
     where r.read_at >= day_start - interval '29 days' and r.read_at < day_end
    union
    select r.user_id, (r.listened_at at time zone 'Asia/Seoul')::date from public.reads r
     where r.listened_at >= day_start - interval '29 days' and r.listened_at < day_end
  ),
  acts_x as (select a.* from acts a join ext on ext.id = a.user_id),
  day_reads as (
    select r.user_id, r.read_at, r.listened_at from public.reads r join ext on ext.id = r.user_id
     where (r.read_at >= day_start and r.read_at < day_end) or (r.listened_at >= day_start and r.listened_at < day_end)
  ),
  -- 앵커 브리핑을 들은 사람(2026-12-06, anchor_listens, 14일 보관이라 reads_ok와 같이 본다)
  day_anchor as (
    select al.user_id from public.anchor_listens al join ext on ext.id = al.user_id
     where al.heard_at >= day_start and al.heard_at < day_end
  ),
  stamps as (
    select l.user_id, split_part(l.key, ':', 3) as slot from public.ability_log l join ext on ext.id = l.user_id
     where l.key in ('stamp:' || p_date::text || ':am', 'stamp:' || p_date::text || ':pm')
  ),
  asks as (
    select l.user_id from public.usage_log l join ext on ext.id = l.user_id
     where l.provider = 'maengo' and l.kind = 'ask' and l.at >= day_start and l.at < day_end
  ),
  ins as (
    select bi.data from public.briefing_insights bi join ext on ext.id = bi.user_id
     where bi.date = p_date and jsonb_array_length(coalesce(bi.data->'flows', '[]'::jsonb)) > 0
  ),
  coh as (
    select p.id from public.profiles p join ext on ext.id = p.id
     where p.created_at >= day_start - interval '1 day' and p.created_at < day_start
  ),
  sent as (
    select j.slot from public.delivery_jobs j join ext on ext.id = j.user_id where j.date = p_date and j.status = 'sent'
  ),
  opens as (
    select o.kind from public.push_opens o join ext on ext.id = o.user_id where o.date = p_date
  ),
  pay as (
    select pu.user_id, coalesce(pu.period_type, 'normal') = 'trial' as trial from public.purchases pu join ext on ext.id = pu.user_id
     where not pu.sandbox and pu.store in ('app_store', 'mac_app_store', 'play_store') and pu.kind = 'subscription'
       and pu.refunded_at is null and pu.purchased_at <= at_end and pu.expires_at > at_end
  )
  select jsonb_build_object(
    'v', 1,
    'active', case when acts_ok then (select count(distinct user_id) from acts_x where d = p_date) end,
    'wau', case when acts_ok then (select count(distinct user_id) from acts_x where d between p_date - 6 and p_date) end,
    'mau', case when acts_ok then (select count(distinct user_id) from acts_x where d between p_date - 29 and p_date) end,
    'reads', case when reads_ok then (select count(*) from day_reads where read_at >= day_start and read_at < day_end) end,
    'readers', case when reads_ok then (select count(distinct user_id) from day_reads where read_at >= day_start and read_at < day_end) end,
    'listens', case when reads_ok then (select count(*) from day_reads where listened_at >= day_start and listened_at < day_end) end,
    'listeners', case when reads_ok then (select count(*) from (
      select user_id from day_reads where listened_at >= day_start and listened_at < day_end
      union select user_id from day_anchor) x) end,
    'anchorListeners', case when reads_ok then (select count(distinct user_id) from day_anchor) end,
    'stamps', case when stamps_ok then jsonb_build_object(
      'am', (select count(distinct user_id) from stamps where slot = 'am'),
      'pm', (select count(distinct user_id) from stamps where slot = 'pm'),
      'users', (select count(distinct user_id) from stamps)) end,
    'asks', jsonb_build_object('count', (select count(*) from asks), 'users', (select count(distinct user_id) from asks)),
    'insights', case when insights_ok then jsonb_build_object(
      'made', (select count(*) from ins),
      'opened', (select count(*) from ins where jsonb_array_length(coalesce(data->'marks'->'opened', '[]'::jsonb)) > 0)) end,
    'reportsSeen', (select count(*) from public.reports r join ext on ext.id = r.user_id where r.seen_at >= day_start and r.seen_at < day_end),
    'd1', jsonb_build_object(
      'base', (select count(*) from coh),
      'returned', case when acts_ok then (select count(*) from coh where exists (select 1 from acts_x a where a.user_id = coh.id and a.d = p_date)) end,
      'listened', case when reads_ok then (select count(*) from coh where exists (
        select 1 from public.reads r where r.user_id = coh.id and r.listened_at >= day_start and r.listened_at < day_end)
        or exists (select 1 from day_anchor da where da.user_id = coh.id)) end),
    'push', jsonb_build_object(
      'am', jsonb_build_object('sent', (select count(*) from sent where coalesce(slot, 'am') = 'am'),
                               'opened', case when opens_ok then (select count(*) from opens where kind = 'am') end),
      'pm', jsonb_build_object('sent', (select count(*) from sent where slot = 'pm'),
                               'opened', case when opens_ok then (select count(*) from opens where kind = 'pm') end),
      'report', case when opens_ok then (select count(*) from opens where kind = 'report') end,
      'other', case when opens_ok then (select count(*) from opens where kind = 'other') end),
    'state', case when state_ok then jsonb_build_object(
      'members', (select count(*) from public.profiles p join ext on ext.id = p.id where p.created_at < at_end),
      'pushOn', (select count(*) from public.profiles p join ext on ext.id = p.id where p.push_enabled),
      'premium', (select count(*) from public.profiles p join ext on ext.id = p.id where p.plan = 'plus'),
      'paying', (select count(distinct user_id) from pay where not trial),
      'trialing', (select count(distinct user_id) from pay where trial),
      'cancelPending', (select count(*) from public.subscriptions s join ext on ext.id = s.user_id
                         where s.status in ('trial', 'active', 'past_due') and s.cancel_at_period_end and s.current_period_end > at_end),
      'devices', jsonb_build_object(
        'ios', (select count(distinct t.user_id) from public.device_tokens t join ext on ext.id = t.user_id where t.platform = 'ios'),
        'android', (select count(distinct t.user_id) from public.device_tokens t join ext on ext.id = t.user_id where t.platform = 'android'),
        'web', (select count(distinct t.user_id) from public.device_tokens t join ext on ext.id = t.user_id where t.platform = 'web'))) end
  ) into out;

  insert into public.daily_stats (date, data, made_at) values (p_date, out, now())
  on conflict (date) do update set data = excluded.data, made_at = excluded.made_at;
  return out;
end;
$$;

revoke all on function public.admin_overview(date, date, date, date) from public, anon, authenticated;
revoke all on function public.admin_members(date, date, date) from public, anon, authenticated;
revoke all on function public.snapshot_daily_stats(date) from public, anon, authenticated;
grant execute on function public.admin_overview(date, date, date, date) to service_role;
grant execute on function public.admin_members(date, date, date) to service_role;
grant execute on function public.snapshot_daily_stats(date) to service_role;
