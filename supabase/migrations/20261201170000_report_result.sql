-- 결과 바로 알림(2026-12-01 사용자: 결제할 이유 1번). 새 작업 report_result(1시간마다, 밤에도, 2026-12-01 사용자 '10분은 너무 … 1시간에 한 번씩', pipeline/src/report-result.ts runReportResults):
-- 딥리서치가 있는 일정 날(다음 날 18시까지) 통신사 RSS·DB 기사에서 결과를 찾아 report_outlooks.data.results에 적고 Premium(알림 켠 사람)에게 바로 알린다.
-- 코드를 먼저 배포하고 적용한다(예전 스케줄러는 report_result를 모르는 작업으로 실패로 적는다). 첫 차례는 적용한 직후.

insert into public.scheduler_tasks (name, every_minutes, config, next_run_at)
values ('report_result', 60, '{}', now())
on conflict (name) do nothing;
