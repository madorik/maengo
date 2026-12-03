-- 날마다 숫자 한 줄(2026-12-03 사용자: 관리자 통계 갈아엎기 2번 '날마다 숫자 한 줄 남기기').
-- 읽음·들음(reads)은 14일, 출퇴근 도장(ability_log)은 8주, 오늘의 이슈 분석(briefing_insights)은 30일 뒤 지워지고,
-- 구독자·알림 켠 사람·기기 같은 값은 '지금'만 알 수 있어서 지난 추이를 다시 셀 수 없었다. 그래서 하루가 끝나면 그날 숫자를 한 줄로 남긴다.
-- 4주 관찰(맹고-문서/타겟.md)의 '가입 다음 날 다시 들음'도 가입 2주가 지나면 0으로 바뀌던 것을 d1.listened로 남긴다.
--
-- snapshot_daily_stats(p_date): 그날(한국 날짜) 숫자를 세서 daily_stats에 넣는다(같은 날을 다시 부르면 덮어쓴다).
--   스케줄러 daily 작업(매일 00:05 KST, pipeline/src/scheduler.ts)이 지우기(prune_archive) 전에 어제를 찍는다.
--   내부 계정(internal_users, 20261203150000_internal_accounts.sql)은 모두 뺀다.
--   이미 지워졌을 수 있는 값은 0이 아니라 null로 둔다: 읽음·들음은 오늘 − 13일보다 앞, 도장은 2026-12-02(능력치 시작) 전이거나 오늘 − 56일보다 앞,
--   이슈 분석은 2026-11-11(시작) 전이거나 오늘 − 30일보다 앞, 접속은 2026-10-11(visits 시작) 전, 알림 열림은 push_opens 첫 기록 전,
--   state(그때만 아는 값)는 어제·오늘이 아니면 null.
--
-- data(형식 v 1)
--   active·wau·mau: 그날·그날까지 7일·30일 동안 앱을 열었거나(visits) 읽었거나 들은 사람. 지워진 읽음·들음은 못 세지만 읽거나 들으면 거의 늘 visits가 남는다
--   reads·readers·listens·listeners: 그날 읽은·들은 소식 수와 사람 수
--   stamps {am, pm, users}: 출근길·퇴근길 도장 찍은 사람 수, 둘 중 하나라도 찍은 사람
--   asks {count, users}: 맹고 AI 질문(usage_log maengo:ask)
--   insights {made, opened}: 오늘의 이슈 분석 중 흐름이 있는 것, 그중 상세를 하나라도 연 것(metrics.sql insight7과 같게)
--   reportsSeen: 그날 이번 주 리포트를 처음 연 수(reports.seen_at)
--   d1 {base, returned, listened}: 전날 가입한 사람, 그중 그날 다시 온 사람, 그날 들은 사람
--   push {am {sent, opened}, pm {sent, opened}, report, other}: 브리핑 알림 보냄(delivery_jobs sent)·눌러 들어옴(push_opens), 리포트·그 밖 알림을 눌러 들어온 사람
--   state {members, pushOn, premium, paying, trialing, cancelPending, devices {ios, android, web}}: 그날 끝(오늘이면 지금) 값.
--     paying = 실제 스토어 유료 구독 기간 안(체험·샌드박스·환불 빼고), trialing = 체험 기간 안, cancelPending = 해지 예약(기간 끝에 끝남)

create table if not exists public.daily_stats (
  date     date primary key,   -- 한국 날짜
  data     jsonb not null,
  made_at  timestamptz not null default now()
);
alter table public.daily_stats enable row level security;
revoke all on table public.daily_stats from anon, authenticated;
grant select, insert, update, delete on table public.daily_stats to service_role;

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
    'listeners', case when reads_ok then (select count(distinct user_id) from day_reads where listened_at >= day_start and listened_at < day_end) end,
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
        select 1 from public.reads r where r.user_id = coh.id and r.listened_at >= day_start and r.listened_at < day_end)) end),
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
revoke all on function public.snapshot_daily_stats(date) from public, anon, authenticated;
grant execute on function public.snapshot_daily_stats(date) to service_role;

-- 지난날 채우기(2026-10-09 첫 가입부터 어제까지). 이미 지워진 값은 위 규칙대로 null, state는 어제만 채워진다
select count(public.snapshot_daily_stats(g::date))
  from generate_series(date '2026-10-09', (now() at time zone 'Asia/Seoul')::date - 1, interval '1 day') g;
