-- 장중 급변이 더 센 단계로 번지면 1분 긴급 브리핑을 한 번 더(2026-12-25 사용자 '번지면 한 번 더 보내게 고치고 푸시해').
-- 그날 줄(breaking_alerts, 날짜가 열쇠)에 지금까지 보낸 가장 센 단계를 둔다: 지수 급변 1 < 사이드카 2 < 서킷브레이커 1·2·3단계 3·4·5(core/urgent.ts urgentLevel).
-- 같은 날 이보다 센 급변이 나오면 줄을 새 원고로 바꾸고 다시 보낸다(pipeline/src/breaking.ts). 웹은 단계를 주소 n=로 받아 오늘 화면 토스트를 한 번 더 띄운다.
-- 코드보다 먼저 넣는다. 안 넣고 배포해도 첫 알림은 예전처럼 가고(칸 없이 다시 잡는다) 번짐 알림만 빠진다.

alter table public.breaking_alerts add column if not exists level smallint not null default 1;
