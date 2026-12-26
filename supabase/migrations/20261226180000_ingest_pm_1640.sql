-- 오후 수집 16:20 → 16:40 KST(2026-12-26 사용자 '응 수집 옮겨').
-- 코스피·코스닥 마감 기사는 15:33~16:30에 나온다. 16:20 수집은 뒤쪽 마감 종합·수급 기사를 놓쳤다.
-- 퇴근길 브리핑은 17:10 그대로라 30분 앞에 모은다. 다음 시각은 끝날 때 같은 시각으로 다시 잡혀 한 번만 옮기면 된다.
-- 웹 코드와 상관없어 배포 없이 적용해도 된다. 여러 번 돌려도 같다.

update public.scheduler_tasks
   set next_run_at = case
         when ((date_trunc('day', now() at time zone 'Asia/Seoul') + interval '16:40') at time zone 'Asia/Seoul') > now()
           then (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '16:40') at time zone 'Asia/Seoul'
         else (date_trunc('day', now() at time zone 'Asia/Seoul') + interval '1 day 16:40') at time zone 'Asia/Seoul'
       end
 where name = 'ingest_pm';
