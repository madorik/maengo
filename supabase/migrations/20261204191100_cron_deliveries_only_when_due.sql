-- 배송 크론: 할 일이 있을 때와 매시 정각에만 Vercel을 부른다(2026-12-04 사용자 '크론 줄이기 다 해').
-- ⚠ 웹 배포 뒤에 적용한다: 웹의 Sentry 크론 감시(app/api/cron/deliveries)와 관리자 경보(lib/admin-ops.ts)가 '매시 정각' 기준으로 바뀐 판이어야 한다.
--   먼저 적용하면 옛 웹이 5분마다 체크인을 기다려 Sentry가 놓친 체크인으로 알리고 관리자 종에 '5분 넘게 돌지 않았어요'가 뜬다.
-- 전엔 5분마다 무조건 /api/cron/deliveries를 불렀다(하루 288번). 지난 7일 2,016번 중 배송 줄이 실제로 바뀐 5분 칸은 69개(약 3%)였다
-- (알림 시각이 모두 08:10·17:10으로 고정, 2026-12-01).
--
-- 틱마다 하는 일(DB 안에서, Vercel을 깨우지 않고):
--   1) 오늘 줄 채우기(plan_deliveries). 배송 코드도 같은 걸 부르지만, 줄이 미리 있어야 08:10·17:10에 '만들 차례'가 보인다
--   2) 아래 중 하나라도 있으면 /api/cron/deliveries를 부른다. 조건은 배송 코드(pipeline/src/deliveries.ts runDeliveries·insight-prewarm.ts)와 같다
--      - 매시 정각(:00 틱): 살아 있음 확인. Sentry 크론 감시가 이 틱만 본다
--      - 만들 차례: pending이고 build_at이 지남(claim_build_jobs). 빈 소식·AI 막힘·실패로 미룬 다시 하기도 build_at으로 온다
--      - 보낼 차례: ready이고 notify_at이 지남(claim_send_jobs). FCM 다시 보내기(1·5·15분 뒤)도 notify_at으로 온다
--      - 멈춘 줄: building·sending이 10분 넘게 그대로(reclaim_stuck_deliveries)
--      - 날짜가 지난 pending·ready(expireStale)
--      - 오늘의 흐름 미리 만들기 거리: 3시간 안에 브리핑을 받았고 사흘 안에 온 사람 중 그 브리핑 인사이트가 아직 없는 사람(prewarmInsights)
-- 되돌리려면 20261011110000_deliveries_cron.sql의 명령(조건 없이 부르기)으로 cron.alter_job. 여러 번 돌려도 같다.

select cron.alter_job(jobid, command := $cmd$
do $tick$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform public.plan_deliveries(today);
  if extract(minute from now()) < 5
     or exists (
       select 1 from public.delivery_jobs j
        where (j.status = 'pending' and j.build_at <= now())
           or (j.status = 'ready' and j.notify_at <= now())
           or (j.status in ('building', 'sending') and j.updated_at < now() - interval '10 minutes')
           or (j.status in ('pending', 'ready') and j.date < today))
     or exists (
       select 1 from public.delivery_jobs j
        where j.date = today
          and j.status in ('ready', 'sending', 'sent', 'no_device')
          and j.built_at >= now() - interval '3 hours'
          and exists (select 1 from public.visits v where v.user_id = j.user_id and v.date >= today - 2)
          and not exists (select 1 from public.briefing_insights b where b.user_id = j.user_id and b.date = j.date and b.slot = coalesce(j.slot, 'am')))
  then
    perform net.http_post(
      url := 'https://maengo.vercel.app/api/cron/deliveries',
      headers := jsonb_build_object(
        'content-type', 'application/json',
        'authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'), '')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
end
$tick$;
$cmd$)
from cron.job where jobname = 'maengo-deliveries';
