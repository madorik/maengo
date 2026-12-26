-- 핫부스터를 증시 메뉴에도(2026-12-26 사용자 '증시 메뉴에도 넣어').
-- 구독한 적 없는 Free가 증시에서 가려진 지난 날 분석을 두 번째 열면 그 자리에서 띄운다. 띄운 까닭 'market'
-- (규칙 packages/core/src/plans.ts BOOST_MARKET_OPENS·marketOpenKey, 서버 apps/web/lib/server/booster.ts, 문장 components/premium/BoosterPopup.tsx).
-- market_opens는 연 횟수, market_key는 마지막에 센 것('2026-12-26pm:kospi/2026-12-22'): 뒤로 갔다 다시 연 건 세지 않게.
-- 코드보다 먼저 넣는다(없으면 증시에서 안 뜰 뿐, 다른 핫부스터는 그대로).

alter table public.booster_signals
  add column if not exists market_opens int not null default 0,
  add column if not exists market_key text;

alter table public.boosters drop constraint if exists boosters_reason_check;
alter table public.boosters add constraint boosters_reason_check
  check (reason in ('listen', 'premium_visit', 'report', 'trial_ended', 'revisit', 'urgent', 'market'));
