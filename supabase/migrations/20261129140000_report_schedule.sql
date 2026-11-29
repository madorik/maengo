-- 이번 주 리포트 만드는 시각 08:00 → 05:00 KST, 알림은 09:00 KST에 따로(2026-11-29 사용자: '이번 주 리포트는 아침 5시에 만들어. 8시엔 부하가 있어',
-- 알림은 '오전 9시에 따로'). 만들기는 reports 작업(pipeline/src/reports.ts runReports, 새로 만든 줄은 push_result 'pending'),
-- 알림은 새 report_push 작업(runReportPushes). 다음 차례만 옮기면 그 뒤로는 finish_scheduler_task가 이 시각에 맞춰 하루씩 민다.
-- 코드를 먼저 배포하고 적용한다(예전 스케줄러는 report_push를 모르는 작업으로 실패로 적는다).

update public.scheduler_tasks
   set next_run_at = (date_trunc('day', (now() at time zone 'Asia/Seoul') - interval '5 hours') + interval '1 day 5 hours') at time zone 'Asia/Seoul'
 where name = 'reports';

insert into public.scheduler_tasks (name, every_minutes, config, next_run_at)
values ('report_push', 1440, '{}',
        (date_trunc('day', (now() at time zone 'Asia/Seoul') - interval '9 hours') + interval '1 day 9 hours') at time zone 'Asia/Seoul')
on conflict (name) do nothing;
