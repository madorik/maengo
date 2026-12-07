-- 아침 브리핑 시각을 08:10 → 07:10 KST로(2026-12-07 사용자 '7시 10분으로 하자'). 코드의 BRIEFING_TIMES.am(packages/core/src/util/kst.ts)과 같은 값.
-- 12-01~12-07 아침 첫 듣기 23번 중 8번이 08:00 전(출근이 이른 회원 셋)이라, 그때는 어제 퇴근길밖에 못 들었다.
-- 배송 시각은 이 칸이 정한다(plan_deliveries → delivery_jobs build_at·notify_at). 수집은 06:40에 2분쯤이라 07:10 만들기 전에 끝난다.
-- 코드 배포 뒤에 적용한다(먼저 적용하면 07:10~08:10에 알림은 왔는데 화면은 '8:10 전'이라 지난 퇴근길을 보여 준다).
-- 그날 이미 만든 '만들 차례' 줄은 plan_deliveries가 다음 틱에 새 시각으로 고친다(pending만). 여러 번 돌려도 같다.

update public.profiles set notify_at = '07:10' where notify_at <> '07:10';
alter table public.profiles alter column notify_at set default '07:10';
