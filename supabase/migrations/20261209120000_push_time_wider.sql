-- 알림 시각 범위 넓히기(2026-12-09 사용자 '알림 시간을 폭 넓게 설정할 수 있게해줘. 오전 브리핑은 12시까지, 오후는 24시까지').
-- 전: 아침 07:10~09:50·오후 17:10~20:00(20261208120000_push_time_choice.sql) → 아침 07:10~12:00·오후 17:10~24:00(core/util/kst.ts PUSH_TIME_RANGE).
-- 근거: 밤(22~01시)에 앱을 쓰는 결제자가 07:10·17:10 알림을 한 번도 누르지 않았다.
--
-- '24:00'은 그날 퇴근길 알림을 다음 날 0시에 보낸다: profiles.notify_at_pm(time)은 '24:00:00'을 받고, 날짜 + time '24:00'은 다음 날 0시다.
-- 브리핑(build_at)은 그대로 17:10에 만들어져 바로 보이고, 알림만 0시에 간다. 배송은 이미 만든 어제 줄 중 알림 시각이 자정 뒤인 것을
-- 0시 30분까지 보낸다(pipeline/src/deliveries.ts expireStale·lib/retry.ts pushDeadline). 배송 크론의 '날짜가 지난 대기·보낼 차례' 조건은
-- 그 30분 동안 Vercel을 더 부를 뿐이라 그대로 둔다.
--
-- 코드 배포 전에 적용해도 된다: 예전 코드의 설정 화면·저장은 09:50·20:00까지만 받아 그 밖의 값이 들어오지 않는다.
-- 코드를 먼저 배포하면 그사이 고른 10:00~12:00·20:10~24:00은 이 함수가 예전 끝(09:50·20:00)으로 잘라 보낸다(틀리진 않고 늦게 맞춰진다).
-- 여러 번 돌려도 같다.

create or replace function public.plan_deliveries(p_date date) returns int
language sql security definer set search_path = '' as $$
  with want as (
    select p.id as user_id, s.slot,
           (p_date + s.build) at time zone 'Asia/Seoul' as build_at,
           (p_date + greatest(s.build, least(s.latest, coalesce(s.chosen, s.build)))) at time zone 'Asia/Seoul' as notify_at
    from public.profiles p
    cross join lateral (values
      ('am', time '07:10', time '12:00', p.notify_at),
      ('pm', time '17:10', time '24:00', p.notify_at_pm)) as s(slot, build, latest, chosen)
    where p.onboarded_at is not null
  ), ins as (
    insert into public.delivery_jobs (user_id, date, slot, build_at, notify_at)
    select user_id, p_date, slot, build_at, notify_at from want
    on conflict (user_id, date, slot) do update
      set notify_at = excluded.notify_at, updated_at = now()
      where public.delivery_jobs.status in ('pending', 'ready')
        and public.delivery_jobs.notify_at <> excluded.notify_at
        and excluded.notify_at > now()
    returning 1
  )
  select count(*)::int from ins;
$$;
revoke execute on function public.plan_deliveries(date) from public, anon, authenticated;
