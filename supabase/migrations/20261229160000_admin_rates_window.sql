-- 재방문율·리텐션 세는 기준(2026-12-29 사용자 '재방문율이랑 리텐션 수치 계산값 맞아?' → 원본으로 다시 세니 식은 맞았지만 읽기에 어긋남 → '응 이대로 고쳐줘').
--   재방문율: 고른 기간과 상관없이 늘 어제까지 7일(그 앞 7일에 온 회원 중 이 7일에도 온 비율). 전엔 처음 여는 '오늘'이 어제 온 3명 중 1명처럼
--             한 명에 33%p씩 움직였고, 하루가 끝나기 전이라 낮았다. prev는 한 주 전의 같은 값, daily는 날마다 그날까지 7일(오늘은 비움), to = 어제.
--   리텐션·가입 주별: '7~13일 사이'·'30~36일 사이'는 그 기간이 다 지난 사람만 센다. 전엔 첫날(7일째·30일째)만 지나면 세어, 아직 올 날이 남은 사람도 안 온 것으로 쳤다.
-- 두 함수만 바꾼다(admin_rates는 20261208150000, admin_members는 20261206130000의 정의 그대로에 위 기준만). 돌려주는 모양은 revisit.to가 느는 것뿐이라 웹보다 먼저 넣어도 된다.

create or replace function public.admin_rates(p_from date, p_to date, p_trend_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today      date := (now() at time zone 'Asia/Seoul')::date;
  -- 재방문율: 어제(yd)까지 7일과 그 앞 7일. 고른 기간(p_from)과 상관없다
  yd         date := (now() at time zone 'Asia/Seoul')::date - 1;
  w0         date := date_trunc('week', p_to::timestamp)::date;
  lo         date := least((now() at time zone 'Asia/Seoul')::date - 21, p_trend_from - 13, w0 - 49);
  reads_from date := (now() at time zone 'Asia/Seoul')::date - 13;
  ix         uuid[];
  out        jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;

  with
  -- 사람·날짜마다 한 줄(union이 겹친 줄을 지운다)
  acts as materialized (
    select v.user_id, v.date as d from public.visits v where v.date between lo and today and v.user_id <> all (ix)
    union
    select r.user_id, (x.t at time zone 'Asia/Seoul')::date from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t)
     where x.t >= greatest(lo, reads_from)::timestamp at time zone 'Asia/Seoul'
       and x.t < (today + 1)::timestamp at time zone 'Asia/Seoul' and r.user_id <> all (ix)
  ),
  uflag as (
    select a.user_id,
      bool_or(a.d between yd - 6 and yd) as c,
      bool_or(a.d between yd - 13 and yd - 7) as p,
      bool_or(a.d between yd - 20 and yd - 14) as p2
      from acts a where a.d between yd - 20 and yd group by a.user_id
  ),
  -- 날마다: 그날까지 7일. 아직 안 끝난 오늘은 0/0(화면이 빈칸으로)
  rday as (
    select g.d::date as d, count(*) filter (where u.p) as base, count(*) filter (where u.p and u.c) as back
      from generate_series(p_trend_from::timestamp, p_to::timestamp, interval '1 day') g(d)
      left join lateral (
        select a.user_id, bool_or(a.d <= g.d::date - 7) as p, bool_or(a.d > g.d::date - 7) as c
          from acts a where g.d::date <= yd and a.d between g.d::date - 13 and g.d::date group by a.user_id
      ) u on true
     group by g.d
  ),
  cm as (
    select p.id, (p.created_at at time zone 'Asia/Seoul')::date as sd from public.profiles p
     where p.created_at >= (w0 - 49)::timestamp at time zone 'Asia/Seoul'
       and p.created_at < (p_to + 1)::timestamp at time zone 'Asia/Seoul' and p.id <> all (ix)
  ),
  ret as (
    select c.sd,
      exists (select 1 from acts a where a.user_id = c.id and a.d = c.sd + 1) as r1,
      exists (select 1 from acts a where a.user_id = c.id and a.d between c.sd + 7 and c.sd + 13) as r7,
      exists (select 1 from acts a where a.user_id = c.id and a.d between c.sd + 30 and c.sd + 36) as r30
      from cm c
  ),
  pay as materialized (
    select q.user_id, q.kind, q.period_type, q.purchased_at, q.expires_at, q.refunded_at from public.purchases q
     where not q.sandbox and q.store in ('app_store', 'mac_app_store', 'play_store') and q.user_id <> all (ix)
  ),
  tr as (select pay.user_id, min(pay.purchased_at) as st, max(pay.expires_at) as ex from pay where pay.kind = 'subscription' and pay.period_type = 'trial' group by pay.user_id),
  paid as (select pay.user_id, min(pay.purchased_at) as at from pay where coalesce(pay.period_type, 'normal') <> 'trial' and pay.refunded_at is null group by pay.user_id)
  select jsonb_build_object(
    'revisit', jsonb_build_object(
      'to', yd,
      'cur', (select jsonb_build_object('base', count(*) filter (where p), 'back', count(*) filter (where p and c)) from uflag),
      'prev', (select jsonb_build_object('base', count(*) filter (where p2), 'back', count(*) filter (where p2 and p)) from uflag),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'base', base, 'back', back) order by d), '[]'::jsonb) from rday)
    ),
    'retention', (
      select jsonb_build_object('from', w0 - 49, 'n', count(*),
        'd1Base', count(*) filter (where sd + 1 < today), 'd1', count(*) filter (where sd + 1 < today and r1),
        'd7Base', count(*) filter (where sd + 13 < today), 'd7', count(*) filter (where sd + 13 < today and r7),
        'd30Base', count(*) filter (where sd + 36 < today), 'd30', count(*) filter (where sd + 36 < today and r30))
        from ret
    ),
    'conversion', jsonb_build_object(
      'members', (select count(*) from public.profiles p where p.id <> all (ix)),
      'payers', (select count(*) from paid),
      'trials', (select count(*) from tr),
      'trialsEnded', (select count(*) from tr where tr.ex <= now()),
      'trialPaid', (select count(*) from tr join paid on paid.user_id = tr.user_id where tr.ex <= now() and paid.at >= tr.st),
      'payersNoTrial', (select count(*) from paid where not exists (select 1 from tr where tr.user_id = paid.user_id and tr.st <= paid.at))
    )
  ) into out;
  return out;
end;
$$;

revoke all on function public.admin_rates(date, date, date) from public, anon, authenticated;
grant execute on function public.admin_rates(date, date, date) to service_role;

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
  -- 가입 주별(최근 8주): 다음 날, 7~13일 사이, 30~36일 사이 활동(그 기간이 다 지난 사람만, 2026-12-29). 다음 날 들음은 지워진 날이면 daily_stats d1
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
      count(*) filter (where c.sd + 13 < today) as d7b,
      count(*) filter (where c.sd + 13 < today and r7.id is not null) as d7,
      count(*) filter (where c.sd + 36 < today) as d30b,
      count(*) filter (where c.sd + 36 < today and r30.id is not null) as d30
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
