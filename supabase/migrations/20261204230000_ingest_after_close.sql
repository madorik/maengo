-- 수집 시각을 마감 기사 뒤로(2026-12-04 알림 점검, 사용자 '전체 다 진행해'): 오전 06:00 → 06:40, 오후 15:00 → 16:20 KST.
-- 06:00 수집은 뉴욕 마감 기사(06:05~06:30 보도)를 못 넣어 출근길 알림에 빠졌고, 그 소식이 퇴근길로 밀려
-- 12-04 저녁 알림 17건 중 9건이 11시간 묵은 뉴욕 소식이었다. 15:00 수집은 코스피 마감(15:30 뒤 보도)을 다음 날 아침으로 미뤘다.
-- 브리핑은 알림 시각(08:10·17:10)에 만드니(delivery_jobs build_at = notify_at) 30~50분 앞에 끝난다(수집은 2분쯤). 비용은 같다(하루 두 번 그대로).
-- 웹 코드와 상관없어 배포 없이 적용해도 된다. 여러 번 돌려도 같다(다음 그 시각으로 맞춘다).

update public.scheduler_tasks
   set next_run_at = case
         when ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '06:40') at time zone 'Asia/Seoul') > now()
           then (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '06:40') at time zone 'Asia/Seoul'
         else (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 06:40') at time zone 'Asia/Seoul'
       end
 where name = 'ingest';

update public.scheduler_tasks
   set next_run_at = case
         when ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '16:20') at time zone 'Asia/Seoul') > now()
           then (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '16:20') at time zone 'Asia/Seoul'
         else (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 16:20') at time zone 'Asia/Seoul'
       end
 where name = 'ingest_pm';
