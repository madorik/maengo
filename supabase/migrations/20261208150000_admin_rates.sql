-- 관리자 한눈에 '재방문율·리텐션·결제 전환율'(2026-12-08 사용자 'admin 페이지에 재방문율, 리텐션, 결제 전환율도 보여주자').
-- admin_overview를 다시 쓰지 않고 함수를 하나 더 둔다(apps/web/components/admin/OverviewTab.tsx가 둘을 함께 부른다).
-- 공통 규칙은 20261203210000_admin_tabs_v2.sql과 같다: 내부 계정(internal_users)을 빼고, 활동 = 앱을 열었거나(visits) 읽었거나 들은 것(reads).
-- 읽음·들음은 14일만 남아 그보다 앞 날은 앱을 연 기록만으로 센다. 실제 결제 = 샌드박스가 아니고 스토어가 app_store·mac_app_store·play_store.
--   재방문율: 바로 앞 같은 길이 기간에 활동한 회원 중 고른 기간에도 활동한 비율(cur). prev는 앞 기간의 같은 값(그 앞 기간 대비).
--             daily는 p_trend_from ~ p_to 날마다 '전날 온 회원 중 그날도 온 회원'.
--   리텐션: 회원 탭 '재방문(가입한 주별)'(admin_members cohorts)과 같은 가입자(p_to가 든 주부터 8주)·같은 규칙
--           (다음 날, 7~13일 뒤, 30~36일 뒤에 활동, 그 첫날이 지난 사람만)을 합친 값. 회원 탭 표의 줄을 더하면 같다.
--   결제 전환율: 지금 회원 중 체험이 아닌 실제 결제를 한 사람(환불 뺌). 체험 → 결제는 체험이 끝난 사람 중 체험 시작 뒤 결제한 사람.
--                기간과 상관없이 지금까지(사람이 적어 기간으로 나누면 0·100%만 나온다).
-- 이 함수 하나만 만든다(다른 함수·표는 그대로). 웹(admin_rates를 부르는 화면)보다 먼저 넣는다. 옛 웹과 같이 있어도 괜찮다.

create or replace function public.admin_rates(p_from date, p_to date, p_trend_from date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today      date := (now() at time zone 'Asia/Seoul')::date;
  len        int := p_to - p_from + 1;
  pf         date := p_from - len;
  w0         date := date_trunc('week', p_to::timestamp)::date;
  lo         date := least(p_from - 2 * len, p_trend_from - 1, w0 - 49);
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
      bool_or(a.d between p_from and p_to) as c,
      bool_or(a.d between pf and p_from - 1) as p,
      bool_or(a.d between pf - len and pf - 1) as p2
      from acts a where a.d between pf - len and p_to group by a.user_id
  ),
  rday as (
    select g.d::date as d, count(y.user_id) as base, count(t.user_id) as back
      from generate_series(p_trend_from::timestamp, p_to::timestamp, interval '1 day') g(d)
      left join acts y on y.d = g.d::date - 1
      left join acts t on t.user_id = y.user_id and t.d = g.d::date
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
      'cur', (select jsonb_build_object('base', count(*) filter (where p), 'back', count(*) filter (where p and c)) from uflag),
      'prev', (select jsonb_build_object('base', count(*) filter (where p2), 'back', count(*) filter (where p2 and p)) from uflag),
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'base', base, 'back', back) order by d), '[]'::jsonb) from rday)
    ),
    'retention', (
      select jsonb_build_object('from', w0 - 49, 'n', count(*),
        'd1Base', count(*) filter (where sd + 1 < today), 'd1', count(*) filter (where sd + 1 < today and r1),
        'd7Base', count(*) filter (where sd + 7 < today), 'd7', count(*) filter (where sd + 7 < today and r7),
        'd30Base', count(*) filter (where sd + 30 < today), 'd30', count(*) filter (where sd + 30 < today and r30))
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
