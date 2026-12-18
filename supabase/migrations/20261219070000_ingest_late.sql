-- 아침 추가 수집(2026-12-19 브리핑·리포트 점검 → 사용자 '지금 해도 되는 것들 진행해').
-- 06:40 수집 뒤에 나온 뉴욕 마감 기사가 07:10 출근길에 빠졌다: 12-18 '뉴욕증시 급등, 나스닥 4.14% 올라'(06:56)는 퇴근길 목록 첫 줄로 밀렸고 토요일 큰 제목이 됐다.
-- 최근 2주 화~토 아침 8번 중 5번 출근길 목록에 미국 마감 기사가 없었다(2번은 06:40 뒤에 나옴).
-- 06:58 KST 차례(5분마다 도는 cron의 07:00에 걸린다), 하루 한 번. 하는 일은 오전 수집과 같고 새 글만 더한다(수집 약 2분, 07:10 브리핑 앞).
-- 일·월 아침은 파이프라인이 건너뛴다(pipeline/src/scheduler.ts). 코드를 먼저 배포하고 적용한다(예전 코드는 'ingest_late'를 몰라 실패로 적는다).
-- 여러 번 돌려도 같다.
insert into public.scheduler_tasks (name, every_minutes, config, next_run_at)
select 'ingest_late', 1440, config,
       case
         when ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '06:58') at time zone 'Asia/Seoul') > now()
           then (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '06:58') at time zone 'Asia/Seoul'
         else (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 06:58') at time zone 'Asia/Seoul'
       end
  from public.scheduler_tasks where name = 'ingest'
on conflict (name) do nothing;
