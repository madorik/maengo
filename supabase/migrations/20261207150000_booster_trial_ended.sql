-- 핫부스터를 무료 체험만 하고 결제 없이 끝난 사람에게도(2026-12-07 사용자 '결제 취소 예약 걸어둔 사람들한테 알림 보내서 뭔가 혜택줄테니까 취소예약 캔슬하라는거').
-- 해지 예약을 건 체험자는 체험 시작하자마자 걸고 떠나 알림이 닿지 않고(기기 없음), 광고 수신 동의도 받지 않아서 알림 대신
-- 체험이 끝난 뒤 앱에 다시 오면 바로 핫부스터를 띄운다. 띄운 까닭 'trial_ended'
-- (규칙 packages/core/src/plans.ts boostAudience, 서버 apps/web/lib/server/booster.ts, 팝업 문장 apps/web/components/premium/BoosterPopup.tsx).
-- 코드보다 먼저 넣는다(없으면 'trial_ended' 줄이 막혀 그 사람에게 안 뜰 뿐, 다른 핫부스터는 그대로).

alter table public.boosters drop constraint if exists boosters_reason_check;
alter table public.boosters add constraint boosters_reason_check check (reason in ('listen', 'premium_visit', 'report', 'trial_ended'));
