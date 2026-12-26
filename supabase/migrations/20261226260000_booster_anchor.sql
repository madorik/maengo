-- 핫부스터를 퇴근길 앵커 미리 듣기가 끊기는 자리에도(2026-12-26 사용자 '퇴근길 자리도 넣고').
-- Free가 미리 듣기를 끝까지 들은 브리핑이 두 개째면 띄운다. 띄운 까닭 'anchor'. 횟수는 anchor_listens(preview, pct)로 세어 새 칸은 없다
-- (규칙 packages/core/src/plans.ts BOOST_ANCHOR_ENDS, 서버 apps/web/lib/server/booster.ts, 부르는 곳 app/api/anchor/heard).
-- 코드보다 먼저 넣는다(없으면 이 자리에서 안 뜰 뿐, 다른 핫부스터는 그대로).

alter table public.boosters drop constraint if exists boosters_reason_check;
alter table public.boosters add constraint boosters_reason_check
  check (reason in ('listen', 'premium_visit', 'report', 'trial_ended', 'revisit', 'urgent', 'market', 'anchor'));
