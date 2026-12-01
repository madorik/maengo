-- 이번 주 리포트 '깊게 보기'(2026-12-01 사용자: 블로그 분석 글처럼 '전문 애널리스트가 정리해 주는 방식'으로, 월요일 + 일정 전날 저녁).
-- 새 작업 report_deep(30분마다, pipeline/src/report-deep.ts runReportDeep): 이번 주 주요 일정 최대 3개의 깊게 보기가 없으면 만들고,
-- 일정 전날 21시 뒤엔 다시 만든다. 07~10시 KST엔 코드가 아무것도 하지 않는다. 결과는 report_outlooks.data.deep(표는 그대로).
-- 코드를 먼저 배포하고 적용한다(예전 스케줄러는 report_deep을 모르는 작업으로 실패로 적는다). 첫 차례는 적용한 직후(다음 스케줄러 실행, 5분 안).

insert into public.scheduler_tasks (name, every_minutes, config, next_run_at)
values ('report_deep', 30, '{}', now())
on conflict (name) do nothing;
