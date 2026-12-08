-- 알림 시각 고르기(2026-12-08 사용자 '브리핑은 지금처럼 정해진 시간에 바로 보이더라도, 알림만 설정된 시간으로 보내는거야',
-- '알림 보내기 전에 미리 들어와서 오전/오후 브리핑 읽거나 들었으면 알림 안보내도돼').
-- 브리핑은 모두 07:10·17:10(core/util/kst.ts BRIEFING_TIMES)에 만들어져 바로 보이고, 알림만 회원이 설정 > 알림에서 고른 시각
-- (profiles.notify_at·notify_at_pm, 10분 단위, 아침 07:10~09:50·오후 17:10~20:00 = PUSH_TIME_RANGE)에 간다.
--
-- 1) delivery_jobs.status에 'seen': 알림 시각 전에 그 브리핑을 이미 봐서(앵커 10초 넘게 듣기, 그때 소식 읽기·듣기) 알리지 않음.
--    pipeline/src/deliveries.ts가 보내기 직전에 본다. 이번 주 리포트 알림의 'seen'(reports.push_result)과 같은 뜻.
-- 2) plan_deliveries: 만들 시각(build_at) = 그날 + 브리핑 시각(고정), 알림 시각(notify_at) = 그날 + 회원이 고른 시각(범위 밖이면 범위 끝으로 자름).
--    이미 있는 줄은 아직 안 보낸 것(pending·ready)만, 새 알림 시각이 아직 안 지났을 때만 알림 시각을 옮긴다.
--    - 만들 시각은 건드리지 않는다: 빈 소식·AI 막힘·실패 다시 하기가 build_at을 미뤄 둔다.
--    - 이미 지난 시각으로 바꿨으면 그날은 원래 시각에, 다음 날부터 새 시각에 간다(설정 화면 안내 '내일부터'와 같다).
--    - FCM 다시 보내기가 notify_at을 1·5·15분 뒤로 미뤄도 고른 시각은 이미 지나 있어 되돌리지 않는다.
--
-- 코드 배포 전에 적용한다(새 코드가 'seen'을 쓴다). 먼저 적용해도 옛 코드는 그대로 돈다: 옛 코드도 build_at에 만들고 ready를 notify_at에 보내고,
-- 지금은 모두 07:10·17:10이라 만들 시각과 알림 시각이 같다. 여러 번 돌려도 같다.

alter table public.delivery_jobs drop constraint if exists delivery_jobs_status_check;
alter table public.delivery_jobs add constraint delivery_jobs_status_check
  check (status in ('pending','building','ready','empty','had','sending','sent','seen','no_device','muted','failed'));

create or replace function public.plan_deliveries(p_date date) returns int
language sql security definer set search_path = '' as $$
  with want as (
    select p.id as user_id, s.slot,
           (p_date + s.build) at time zone 'Asia/Seoul' as build_at,
           (p_date + greatest(s.build, least(s.latest, coalesce(s.chosen, s.build)))) at time zone 'Asia/Seoul' as notify_at
    from public.profiles p
    cross join lateral (values
      ('am', time '07:10', time '09:50', p.notify_at),
      ('pm', time '17:10', time '20:00', p.notify_at_pm)) as s(slot, build, latest, chosen)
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
