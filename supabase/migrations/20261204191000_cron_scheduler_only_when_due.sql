-- 스케줄러 크론: 차례가 된 작업이 있을 때만 Vercel을 부른다(2026-12-04 사용자 '크론 줄이기 다 해').
-- 전엔 5분마다 무조건 /api/cron/scheduler를 불러 하루 288번이었고, 그중 실제로 가져갈 작업이 있는 건 하루 약 80번
-- (report_result 1시간·report_deep 30분·하루 작업 다섯·다 못 해 이어 하기)이었다.
-- 조건은 claim_scheduler_tasks와 같다: 켜져 있고 차례가 됐고, 돌고 있지 않거나 10분 넘게 멈춘 작업. 다 못 한 작업은 놓아주면(release)
-- 차례 시각이 그대로라 다음 틱(5분 뒤)이 바로 부른다. 웹 코드는 바꿀 것이 없어 배포 없이 적용해도 된다.
-- 되돌리려면 where 줄을 뺀 명령(20261011120000_scheduler_tasks.sql)으로 cron.alter_job. 여러 번 돌려도 같다.

select cron.alter_job(jobid, command := $cmd$
  select net.http_post(
    url := 'https://maengo.vercel.app/api/cron/scheduler',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  where exists (
    select 1 from public.scheduler_tasks
     where enabled and next_run_at <= now()
       and (running_since is null or running_since < now() - interval '10 minutes')
  );
$cmd$)
from cron.job where jobname = 'maengo-scheduler';
