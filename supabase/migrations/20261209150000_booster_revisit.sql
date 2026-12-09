-- 핫부스터를 앱에 다시 온 사람에게도(2026-12-09 사용자 '재방문한 사람에게 부스터 띄우는건?' → 문장 1번).
-- 구독한 적 없는 Free가 가입한 날 뒤 다른 날 앱을 다시 열면(듣기·리포트·결제 페이지 횟수와 상관없이) 오늘 화면에서 한 번 띄운다. 띄운 까닭 'revisit'
-- (서버 apps/web/lib/server/booster.ts, 팝업 문장 apps/web/components/premium/BoosterPopup.tsx '오늘도 / 맹고를 열어 주셨네요').
-- 코드보다 먼저 넣는다(없으면 'revisit' 줄이 막혀 그 사람에게 안 뜰 뿐, 다른 핫부스터는 그대로).

alter table public.boosters drop constraint if exists boosters_reason_check;
alter table public.boosters add constraint boosters_reason_check check (reason in ('listen', 'premium_visit', 'report', 'trial_ended', 'revisit'));
