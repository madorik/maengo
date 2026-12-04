-- 안 쓰는 표·칸 지우기(2026-12-04 사용자 'db 정리할거없어?'). 운영 DB 함수·뷰·정책 본문과 저장소 코드(apps/web·pipeline·packages/core)
-- 어디서도 읽거나 쓰지 않는 것만. 모두 비어 있거나(0줄·전부 null) 쓰지 않는 값이라 지워도 화면·배송·결제는 그대로다.
-- 크기는 1MB가 안 된다(용량 때문이 아니라, 없는 기능의 흔적을 치우는 정리). 지금 배포된 웹도 이 표·칸을 안 쓰므로 언제 적용해도 된다.
--
-- 표
--   unmatched_interests  1줄(2026-10-10 시험 입력). 온보딩 '못 찾은 관심사' 기록, 온보딩은 2026-11-29에 없앴다
--   ability_seasons      0줄. 능력치 시즌제(12-02)를 12-03에 없앴다(20261203130000_abilities_keep.sql '더는 쓰지 않는다')
--   payments             0줄. 처음 설계(init)의 직접 결제 기록. 결제는 스토어·RevenueCat(purchases·billing_events)으로 한다
--   episodes             0줄. 처음 설계의 팟캐스트 에피소드(정책 '본인 에피소드'). 음성은 audio_segments로 한다
--   packs                0줄. 처음 설계의 스터디 팩(pdf·pptx 열쇠). 맹고 묶음 구매는 wallet_ledger로 센다
-- 칸
--   profiles.podcast_token        팟캐스트 구독 주소용 토큰. 쓰는 곳이 없다(고유 색인 profiles_podcast_token_key도 같이 빠진다)
--   summaries.evidence            전부 null
--   abilities.season              시즌제를 없앤 뒤 안 쓴다('2027-Q1' 아니면 null)
--   subscriptions.billing_key     직접 카드 결제 시절 칸, 전부 null(결제 키를 남겨 두지 않게)
--   subscriptions.retry_count     같은 시절 칸, 전부 0
-- 남기는 것: plan_changes(플랜 바뀜 기록, 트리거 log_plan_change가 쓴다. 문의·환불 때 사람이 본다),
--   trial_consents.trial_days·charge_on(체험 동의 때 보여 준 조건, 동의 증거), wallets·wallet_ledger(가입 환영·맹고 묶음 구매).
-- 여러 번 돌려도 같다.

drop table if exists public.unmatched_interests;
drop table if exists public.ability_seasons;
drop table if exists public.payments;
drop table if exists public.episodes;
drop table if exists public.packs;

alter table public.profiles drop column if exists podcast_token;
alter table public.summaries drop column if exists evidence;
alter table public.abilities drop column if exists season;
alter table public.subscriptions drop column if exists billing_key;
alter table public.subscriptions drop column if exists retry_count;
