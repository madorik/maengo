-- 안 쓰는 지갑 함수 정리(2026-12-03 사용자 '관리자 함수가 아니어도 지금 안 쓰는 함수 있으면 제거하자').
-- wallet_spend·wallet_refund는 '하나 더 받기'에 맹고를 쓰고 되돌리던 함수(20261013100000_maengo_wallet.sql).
-- 2026-11-12 '더 보기'로 바꾸며 맹고 재화·추가 구매를 없앤 뒤(커밋 8e62353) 부르는 코드가 없고, 같은 날 웹의 spendMaengo·refundMaengo도 지웠다.
-- 지갑 표(wallets·wallet_ledger)와 남은 함수(wallet_sync·wallet_credit·wallet_chargeback)는 그대로 둔다(가입 선물·추가 구매 기록·환불 회수).
-- 운영 중인 코드가 부르지 않으므로 배포와 상관없이 언제 올려도 된다.
drop function if exists public.wallet_spend(uuid, int, text);
drop function if exists public.wallet_refund(uuid, text);
