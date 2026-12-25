-- 받은 알림(종) 목록에서 이미 열었거나 들은 출퇴근 브리핑은 뺀다(2026-12-25 사용자 '작은 거 둘 다 고치고 배포해').
-- 14일 동안 2,213줄 가운데 90%가 브리핑 알림이라 리포트·결과·긴급 알림이 묻혔다. 읽음(read_at)은 목록을 열거나 '모두 읽기'로도 바뀌어,
-- 그 브리핑을 실제로 연 것(오늘 화면에 보임·알림 눌러 들어옴·앵커 들음·목록에서 누름)을 따로 남긴다. apps/web/lib/server/notifications.ts
alter table public.notifications add column if not exists opened_at timestamptz;

-- 이미 읽은 지난 브리핑 알림은 연 것으로(배포하자마자 목록이 정리되게). 리포트·결과·긴급 알림은 그대로 보인다
update public.notifications
set opened_at = read_at
where opened_at is null
  and read_at is not null
  and path like '/today?from=push&%';
