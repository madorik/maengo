-- 토·일 브리핑 알림 안 보냄(2026-12-13 사용자 '토일 주말에는 경제 뉴스 기사가 거의 안올라와. 토, 일은 푸시알림 보내지마').
-- delivery_jobs.status에 'weekend': 알림을 켠 사람이지만 그 브리핑 날짜가 토·일이라 푸시를 보내지 않음(pipeline/src/deliveries.ts, core/util/kst.ts isPushDay).
-- 브리핑은 주말에도 07:10·17:10에 열리고 받은 알림 목록(종)에도 남는다. 알림을 꺼 둔 사람은 주말에도 'muted'(알림 끔 수가 섞이지 않게).
--
-- 코드 배포 전에 적용한다(새 코드가 'weekend'를 쓴다). 먼저 적용해도 옛 코드는 그대로 돈다. 여러 번 돌려도 같다.

alter table public.delivery_jobs drop constraint if exists delivery_jobs_status_check;
alter table public.delivery_jobs add constraint delivery_jobs_status_check
  check (status in ('pending','building','ready','empty','had','sending','sent','seen','weekend','no_device','muted','failed'));
