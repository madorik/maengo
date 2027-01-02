# 맹고 인앱 결제(RevenueCat)

> 2026-10-13. 플랜·지갑 숫자는 `packages/core/src/plans.ts` 한 곳에서 정한다. 이 문서는 스토어·RevenueCat·Vercel에서 할 일.

## 구조

- 앱(Capacitor)이 `@revenuecat/purchases-capacitor`로 애플 인앱 결제·구글 플레이 결제를 띄운다(`apps/web/lib/native/billing.ts`, 화면은 설정 > 플랜 `PlanStore`).
- RevenueCat의 app_user_id = Supabase 회원 id.
- 결제·복원을 마치면 앱이 `POST /api/billing/sync`를 부르고, RevenueCat은 웹훅 `POST /api/billing/revenuecat`을 보낸다. 둘 다 내용을 믿지 않고 RevenueCat REST(`GET /v1/subscribers/{id}`)를 다시 읽어 맞춘다(`apps/web/lib/server/billing.ts`).
  - Premium 권한(`premium`)이 살아 있으면 `profiles.plan = plus`, `premium_until = 만료(유예 포함)`, 끝났으면 Free로 내림
  - 맹고 묶음(소모성)은 거래마다 한 번 지갑에 넣음(`wallet_credit`, ref `rc:거래ID`, 스토어 거래 `store_tx`). 같은 거래는 회원이 달라도 한 번만(2026-10-18)
  - 맹고 묶음 환불(웹훅 `CANCELLATION`, 구글 무효 구매 포함)은 넣었던 맹고를 한 번 회수(`wallet_chargeback`, 지갑에 남은 만큼, 0 밑으로 안 내림)
  - 옮기기(`TRANSFER`)가 오면 내준 쪽(`transferred_from`)·받은 쪽을 모두 다시 읽는다. RevenueCat에 Premium 권한이 없어진 스토어 구독 회원은 Free로(운영자가 준 Premium은 그대로)
  - 결제·무료 체험 시작(`INITIAL_PURCHASE`·`RENEWAL`·`NON_RENEWING_PURCHASE`)은 처음 받은 웹훅만 관리자(`ADMIN_EMAILS`) 앱으로 푸시하고, 관리자 화면 알림 종에 최근 7일치를 띄운다(2026-12-02, `lib/billing/admin-notice.ts`·`lib/server/billing-notify.ts`). 샌드박스는 제목 앞에 '(테스트)'
- 새벽 만료 처리(스케줄러 daily)도 기한이 지난 Premium을 내리기 전에 RevenueCat에서 다시 읽는다(`renewal_check`, 못 읽은 사람은 다음 날)
- 웹 브라우저에서는 결제가 없다("맹고 앱에서 살 수 있어요").

## 구매 복원(2026-10-18 사용자 결정)

- **구매는 맹고 계정 사이에 저절로 옮기지 않는다.** 다른 계정으로 옮기는 일(같은 Apple ID·Google 계정으로 다른 맹고 계정에 들어간 경우 등)은 문의하기(메일)로 받아 운영자가 직접 처리한다.
- '구매 복원' 버튼은 둔다(애플 심사 3.1.1: 구독이 있으면 복원 버튼 필수). 같은 맹고 계정으로 다른 기기·재설치 뒤 다시 잇는 용도. 누를 때만 복원하고, 앱을 열거나 로그인할 때 저절로 복원·동기화(`restorePurchases`·`syncPurchases`)를 부르는 곳은 없다(`lib/native/billing.ts`, `components/premium/useStore.ts`, `PlanSync.tsx` 확인).
- 복원했는데 그 스토어 계정의 구매가 다른 맹고 계정에 붙어 있으면(RevenueCat `RECEIPT_ALREADY_IN_USE`·`RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER`) "다른 맹고 계정에서 산 구매라 이 계정으로 복원할 수 없어요. 문의하기"를 보인다. 문의하기는 제목 `[맹고 구매 복원·환불 문의]`, 본문에 회원 번호 앞 8자리를 채운 메일.
- ⚠ **RevenueCat 대시보드에서 직접 할 일**: Project settings → General → **Restore behavior**를 **"Keep with original App User ID"**로 바꾼다(기본값 "Transfer to new App User ID"면 복원·앱 실행 때 SDK가 영수증을 올리면서 구매가 다른 회원에게 옮겨 간다). 바꾼 뒤 다른 계정으로 복원하면 위 오류가 나는지 샌드박스로 확인한다.
- 환불·복원 요청은 약관 6조대로 문의하기로 받는다. 묶음 환불 정책: 구매한 뒤 맹고를 써서 소식을 더 받았으면 환불하지 않는다(구매 버튼 옆 안내, `맹고-문서/환불과-구매-복원.md`).

## 상품(세 곳에 같은 ID)

| ID | 종류 | 맹고 | 가격 |
|---|---|---|---|
| `maengo_premium_monthly` | 자동 갱신 구독 1개월(플레이는 기본 요금제 `monthly`), **첫 구독 7일 무료** | 하루 맹고 10(plans 표) | **₩3,800**(화면엔 정가 ₩5,900 취소선 + 35% 할인) |
| `maengo_pack_10` | 소모성 | 10 | ₩1,100(맹고당 110원) |
| `maengo_pack_30` | 소모성 | 30 | ₩2,900(97원) |
| `maengo_pack_50` | 소모성 | 50 | ₩4,400(88원) |
| `maengo_pack_100` | 소모성 | 100 | ₩7,900(79원) |

구독 가격(2026-10-15 사용자 결정): 정가 ₩5,900을 취소선으로 보여 주고 ₩3,800으로 결제한다(할인율은 화면에서 내림 계산, plans 표 `price_krw`·`list_price_krw`). 스토어 상품 가격은 ₩3,800(애플 순수익 ₩2,936)로 만들고, 가격을 바꾸면 plans 표도 같이 바꾼다.

묶음 가격(결정 D1, 2026-10-14): 많이 살수록 조금 싸게, 100맹고는 Premium 한 달보다 싸지 않게. 애플에 같은 가격이 없으면 가장 가까운 가격으로 하고 이 표를 고친다. 화면은 스토어가 준 가격을 그대로 보여 준다.

무료 체험(결정 D3, 2026-10-18 바꿈): **우리 회원의 첫 구독만 7일 무료**, 끝나면 스토어가 자동 결제·매달 갱신. 결제 창을 띄우기 전에 앱 안 팝업(`components/premium/TrialConsent.tsx`)으로 '무료 체험은 최초 1회만'(맨 위)·체험 기간·첫 결제일·금액·해지 방법을 보여 주고, '위 내용을 확인했습니다.' 체크박스에 체크해야 '7일 무료로 시작'이 눌린다. 동의 기록은 남기지 않는다(10-18 사용자 결정, 처음엔 체크할 때 `trial_consents`에 남겼다가 뺌. 표는 남아 있지만 쓰지 않음). 전에 구독한 적 있으면(`subscriptions`·`purchases` 기록) 체험 없이 바로 결제: 안드로이드는 체험 없는 기본 요금제로 결제하고, iOS는 애플이 체험을 계정당 한 번만 준다. 체험 중에는 Premium을 주고 `subscriptions.status = 'trial'`, 설정 > 플랜과 /premium에 '무료 체험 중 · M월 D일부터 월 3,800원 결제'. Test Store 상품에는 체험을 붙일 수 없어(API에 칸 없음) 실제 체험 결제는 스토어 샌드박스에서 확인한다. 스토어도 체험은 첫 구독만(스토어 계정마다 한 번). 앱은 상품에 0원 첫 기간이 있고 받을 수 있는 사람이면 버튼을 "7일 무료로 시작"으로 바꾸고 체험 뒤 결제 금액을 적는다(`lib/native/billing.ts` `trialDays`). iOS는 RevenueCat에 받을 수 있는지 따로 묻는다. 약관 6조에 체험 조항이 있다.

**2026-11-12 맹고 묶음 판매 중지**(사용자: 오늘 화면 '더 보기'가 무료로 대신한다). Play 구매 옵션 비활성·App Store 판매 지역 비움(`scripts/store/packs-off.mjs`). 상품·웹훅·지갑 표는 지우지 않고 남겨 둔다(산 기록·환불 대비). 아래는 예전 기록. 맹고 추가 구매는 Free·Premium 모두(2026-10-15 사용자 결정, plans 표 `can_buy_maengo`). 스토어 결제에 수량 지정이 없어서 수량마다 상품을 하나씩 둔다. 수량을 바꾸려면 `packages/core/src/plans.ts`의 `MAENGO_PACKS`와 세 곳의 상품을 같이 바꾼다.

## 핫부스터(2026-12-01)

사용자: '원가에 50% 할인 핫부스터 기능 넣자'. 구독한 적 없는 Free가 브리핑을 3번(KST 날짜·오전/오후마다 한 번) 들었거나, 결제 페이지에 두 번 왔거나, 리포트에 들어오면 '2시간 동안 67% 할인'(처음엔 3시간)을 타이머와 함께 아래에서 올라오는 팝업으로 한 번 띄운다(`apps/web/lib/server/booster.ts`, `components/premium/BoosterPopup.tsx`). 모두가 아니라 써 보려는 사람에게만 뜨므로 '오픈 기념'이라 하지 않고 뜬 까닭에 맞춘 문장을 쓴다(다시 들으러 온 사람·결제를 고민하는 사람·리포트를 열어 본 사람). 체험 없이 바로 결제하고, 해지할 때까지 계속 **₩1,900**(정가 ₩5,900 대비 67%, 2026-12-01 사용자 '67% 할인이고'. 처음엔 ₩2,900·50%)으로 매달 결제한다. 해지하려고 설정 > 플랜의 '구독 관리'를 누르면 지금 받고 있는 혜택(핫부스터면 '할인 가격으로 쓰고 있어요, 해지하면 이 가격으로 다시 시작할 수 없어요')을 먼저 보여 준다.

| ID | 종류 | 가격 |
|---|---|---|
| `maengo_premium_monthly_boost` | 자동 갱신 구독 1개월, **무료 체험 없음** | 기본 **₩3,800**, **첫 달 ₩1,900**(2026-12-08부터, 화면엔 정가 ₩5,900 취소선 + 67% 할인). 그 전에 산 사람은 ₩1,900 그대로 |

- **첫 달만 할인으로 바꿈(2026-12-08 사용자 '지금 핫부스터 1900원 첫달만 하게 하자')**: 예전엔 해지할 때까지 매달 ₩1,900이었다. 이제 상품의 기본 가격은 정가 Premium과 같은 ₩3,800이고, 첫 달 ₩1,900은 스토어의 첫 기간 할인이다 — iOS 유입 혜택(사용한 만큼 지불, 1개월 1번, 이 그룹을 처음 구독하는 사람), Play 혜택 `first-month`(1개월 1번, 이 구독을 산 적 없는 사람). 바꾸기 전에 산 사람(안드로이드 2명)은 Play가 예전 가격 묶음에 두어 ₩1,900 그대로다(옮기지 않음, 그 가격으로 계속이라고 보고 샀다). 스크립트 `scripts/store/boost-first-month.mjs`(그냥 돌리면 보여 주기만, `--apply`로 바꿈), 상태 보기 `boost-inspect.mjs`. 2027-01-01부터 첫 달 ₩2,900·기본 가격 ₩4,900으로 올리려던 것은 2026-12-25에 거둬 ₩1,900·₩3,800 그대로다(아래 '가격 인상 거둠').
  - 화면은 스토어가 주는 첫 기간 가격(`lib/native/billing.ts` `StoreItem.first`, iOS는 자격 확인)을 읽어 '첫 달 ₩1,900 · 다음 달부터 월 ₩3,800'으로 쓰고, 첫 기간 할인이 없으면 예전 문장(계속 이 가격)을 쓴다. 그래서 **웹을 먼저 배포하고 스토어를 바꾼다**(거꾸로면 '해지할 때까지 계속 ₩1,900'이라고 보여 주며 둘째 달에 ₩3,800을 받는다).
  - **실제로는 스토어를 먼저 바꿨다**(2026-12-08 사용자 '커밋 푸시까지만하고, 스토어 가격까지 바꿔', 순서 위험을 듣고 고름). Play는 그때 바로(기본 요금제 ₩3,800 03:34:43Z, 혜택 `first-month` 03:35:24Z — 첫 시도는 단계의 다른 나라 가격을 `otherRegionsPrices` 밖에 넣어 실패해 41초 동안 첫 달도 ₩3,800이었다), iOS는 애플이 승인된 구독의 가격을 다음 날부터만 받아서(`Invalid startDate … must be on or after 2026-12-09`) **2026-12-09부터** 기본 ₩3,800 + 유입 혜택이 시작된다(175곳 모두 예약). 그래서 iOS에서 12-08에 산 사람은 ₩1,900 그대로다. 웹 배포 전까지 앱 화면 문구는 예전 것('계속 이 가격')이다.
  - 해지 전 혜택 시트의 '할인 가격으로 쓰고 있어요'는 바꾸기 전에 산 사람에게만(core/plans `BOOST_FIRST_MONTH_SINCE`, 원래 구매 시각으로 가름)

- **App Store Connect**(2026-12-01 만듦, `scripts/store/asc-boost.mjs`): 정가와 **따로** 구독 그룹 `맹고 Premium 할인`(표시 이름 '맹고 Premium')에 만들었다. 같은 그룹이면 아이폰 설정 > 구독에서 정가 구독자도 ₩1,900으로 갈아탈 수 있어서다(사용자 '따로 그룹'). 한국어 이름 '맹고 Premium 할인 가격', 설명 '결과 알림, 이번 주 리포트 전부, 지난 소식 듣기', 175개 나라(한국 ₩1,900, 다른 나라는 애플 환산), 유입 혜택 없음, 심사 메모(리포트 탭을 열면 팝업), 심사용 화면 1206×2622(다른 크기는 IMAGE_INCORRECT_DIMENSIONS). 심사 제출은 `node asc-boost.mjs --submit` — 운영에 핫부스터 화면이 배포되고 스위치가 1이 된 뒤에 낸다(심사자가 리포트 탭에서 팝업을 찾아야 한다). **2026-12-01 운영 배포·`BOOSTER_ENABLED=1` 뒤 iOS 1.4.0(빌드 17)과 함께 제출, WAITING_FOR_REVIEW**(사용자 '67% 상품 추가한 거로 재심사 요청해'). 내부 계정 시험 결제(`internal`)는 건너뛰고 바로 1로 켰다(사용자가 배포까지 진행을 고름)
- **Play Console**(2026-12-01 만듦, `scripts/store/play-products.mjs`): 구독 `maengo_premium_monthly_boost`, 기본 요금제 `monthly`(한국 ₩1,900, 다른 나라 구글 환산, 혜택 없음), 활성. 이 스크립트는 예전엔 맹고 묶음도 다시 켰다 → 이제 `--packs`를 줄 때만 묶음을 건드린다(12-01 1분쯤 묶음이 다시 켜져 `packs-off.mjs play`로 바로 끔)
- **RevenueCat**(2026-12-01, `pnpm revenuecat:setup app_store`·`play_store`): 상품 `maengo_premium_monthly_boost`(iOS)·`maengo_premium_monthly_boost:monthly`(Android)를 권한 `premium`에 붙이고, 오퍼링 `default`에 패키지 `boost`(위치 7)로 넣었다. 앱은 상품 ID로 찾는다(`lib/native/billing.ts` `loadStore`의 boost). 정가 화면엔 영향 없음(서버가 핫부스터를 줄 때만 할인 버튼)
- **띄우는 때 바뀜(2026-12-03 사용자)**: 리포트는 처음 들어오자마자가 아니라 **두 번째부터**('처음 들어온 순간 뜨면 어리둥절'), 탭을 오가며 바로 두 번 세지 않게 KST 날짜·오전/오후마다 한 번으로 센다(`booster_signals.report_visits·report_slot`). 2시간 안에 결제하지 않고 계속 쓰면 **끝난 지 3일 뒤**(처음 7일, 같은 날 사용자 '3일 뒤로') 다시 쓸 때(듣기·리포트·결제 페이지) 한 번 더 띄운다('결제 안 하고 계속 쓸 때도 가끔씩', `boosters.offers` = 몇 번째, core/plans `BOOST_AGAIN_DAYS`). 마이그레이션 `20261203120000_booster_again.sql`
- **체험만 하고 끝난 사람도(2026-12-07 사용자 '결제 취소 예약 걸어둔 사람들한테 알림 보내서 뭔가 혜택줄테니까 취소예약 캔슬하라는거' → 알림 대신 이것으로)**: 해지 예약을 건 실사용자 2명은 둘 다 체험 시작한 날 해지를 걸고 떠나 알림 받을 기기가 없었고, 할인 알림은 광고성이라 광고 수신 동의가 필요하며(맹고는 받지 않는다), 스토어 구독이라 앱이 해지 예약을 대신 풀 수도 없다. 그래서 **무료 체험만 하고 결제 없이 끝난 Free**(`subscriptions.status = 'canceled'`, 스토어 구독, 구독 결제 기록이 모두 `period_type = 'trial'`)가 앱에 다시 오면 바로(듣기·리포트 횟수와 상관없이) 핫부스터를 띄운다. 까닭 `trial_ended`, 문장 '체험이 끝나도 / 다시 와 주셨네요' + '반가운 마음에 2시간 동안'. 체험 중(해지 예약 포함)이거나 자동 갱신을 켜 둔 체험자, 한 번이라도 결제한 사람은 받지 않는다('해지하면 싸진다'는 길이 생기지 않게). 체험 전에 받았던 권유가 있으면 체험 끝난 뒤의 권유로 바꾼다(`offers` +1). 그 뒤 2시간·3일 뒤 다시 규칙은 같다. 규칙 core/plans `boostAudience`, 마이그레이션 `20261207150000_booster_trial_ended.sql`(코드 배포 전에). 결제는 정가 상품과 따로인 핫부스터 상품이라 아이폰(다른 구독 그룹)·안드로이드(다른 구독) 모두 체험 뒤에 바로 살 수 있다(체험 없음)
- **다른 날 다시 온 사람(2026-12-09 사용자 '재방문한 사람에게 부스터 띄우는건?' → 문장 1번)**: 구독한 적 없는 Free 앱 사용자 49명 중 가입한 날 뒤 다시 온 24명의 14명이 듣기·리포트·결제 페이지 조건에 걸리지 않아 핫부스터를 한 번도 받지 못했다(열어서 훑어보는 사람). 그래서 줄이 없는 구독한 적 없는 Free가 앞선 날 앱을 연 적이 있고 오늘 다시 앱을 열면 권유를 넣는다(까닭 `revisit`, 팝업이 앱 안에서 물을 때 서버 `noteRevisit`). 팝업은 오늘 화면에서 화면이 그려지고 2.5초 뒤에, 위에 다른 창이 없을 때 띄운다. 가입 7일 안이라 가입 선물(7일 무료 체험 권유)을 아직 안 봤거나 오늘 봤으면 다음 날로 미룬다(체험 권유와 할인 권유가 한꺼번에 나오지 않게, 타이머는 띄울 때 걸려 줄지 않는다). 문장 '오늘도 / 맹고를 열어 주셨네요' + '반가운 마음에 2시간 동안'. 그 뒤 다시 띄우는 건 3일 규칙 그대로(쓸 때만). 마이그레이션 `20261209150000_booster_revisit.sql`(코드 배포 전에). 스토어를 못 불러왔거나 상품이 없어 못 띄우면 GA4 `booster` `action: skip`으로 남긴다
- **증시에서도·3시간으로(2026-12-26 사용자 '증시 메뉴에도 넣어', '3시간으로 늘려')**: 구독한 적 없는 Free가 증시의 '크게 움직인 날'에서 가려진 지난 날 분석(`/market/<시장>/<날짜>`)을 두 번째 열면 그 자리에서 띄운다(까닭 `market`, 문장 '그날 왜 움직였는지, / 궁금하셨죠?' + '급등락 분석까지 보는 Premium을 3시간 동안'). 뒤로 갔다 같은 날을 다시 연 건 세지 않는다(`booster_signals.market_opens·market_key`, core/plans `marketOpenKey`). 할인 시간은 모든 까닭에서 2시간 → 3시간(core/plans `BOOST_HOURS`), 이미 흐르던 타이머는 그대로. 마이그레이션 `20261226250000_booster_market.sql`(코드 배포 전에). 아래·위의 '2시간'은 그때 기록
- **퇴근길 미리 듣기가 끊기는 자리(2026-12-26 사용자 '퇴근길 자리도 넣고', 2027-01-02 없앰: 퇴근길 앵커를 Free도 끝까지 들어 끊기는 자리가 없다)**: Free가 퇴근길 앵커 미리 듣기를 끝까지 들은 브리핑이 최근 2주에 두 개째면 그 자리에서 띄운다(까닭 `anchor`, 문장 '퇴근길 브리핑도, / 끝까지 듣고 싶으셨죠?', 주말은 '오후 브리핑도,'). 첫 번째는 전처럼 플레이어가 '이어서 끝까지 들어 볼까요?'만 묻는다. 횟수는 표 `anchor_listens`(preview, pct 100)로 세어 새 칸이 없다. 끝나고 오늘 소식으로 저절로 이어지면 소리 중간엔 띄우지 않고 다 들었거나 화면을 옮길 때 뜬다. 2주 동안 Free 11명이 24번 이 자리까지 왔고 7명은 핫부스터를 본 적이 없었다. 마이그레이션 `20261226260000_booster_anchor.sql`(코드 배포 전에)
- **가격 계단(2026-12-03 사용자 '5,800원 → 3,800원 → 1,900원까지 할인되고 있다는 느낌')**: 팝업 가격 줄을 정가 ₩5,900(취소선) → 지금 Premium ₩3,800(취소선) → 2시간만 ₩1,900으로, 카드가 올라온 뒤 차례로 줄이 그어지고 할인가가 떨어진다. 가운데는 plans 표 Premium `price_krw`(실제 판매가), 사용자가 말한 5,800은 실제 정가 5,900으로 썼다
- **언제 뜨나**: 팝업은 **앱 안에서, 스토어가 핫부스터 상품을 줄 때만** 뜬다(`components/premium/BoosterPopup.tsx`). 웹에서는 안 뜬다(결제가 앱에서만이라). iOS 운영 앱은 애플 승인 전엔 상품을 못 받으니 저절로 안 뜨고, 심사 환경·TestFlight(샌드박스)는 받으니 뜬다(사용자 '심사가 통과해야 뜨게'). 타이머(2시간)는 팝업이 뜰 수 있다고 확인한 뒤에 건다(`POST /api/booster`, 못 보여 주는 사람의 시간만 흘러가지 않게)
- **스위치** Vercel 운영 환경 변수 `BOOSTER_ENABLED`: `internal` = 내부 계정만(관리자·회사 메일·데모, `lib/server/admin.ts isInternalAccount`) — TestFlight·안드로이드 라이선스 테스터로 시험 결제할 때, `1` = 모두(안드로이드는 바로, iOS는 승인 뒤부터), 그 밖 = 끔. 환경 변수를 바꾸면 다시 배포해야 먹는다
- **순서**: 운영 마이그레이션 `20261201200000_result_follows.sql` → `20261201210000_boosters.sql`(파일마다 `db query --yes`) → 배포 → `BOOSTER_ENABLED=internal`로 시험 결제(결제 뒤 Premium·`boosters.purchased_at`·구독 관리의 혜택 안내) → `BOOSTER_ENABLED=1` 배포 → `node asc-boost.mjs --submit`
- 할인 표시: 정가 ₩5,900은 그 가격에 판 적이 없다. '정가 대비 67%' 표시는 공정위 가격 표시 기준(실제 판매한 종전 가격과 견주어야 함)에 걸릴 수 있다고 사용자에게 알렸고, 사용자가 정가 기준을 골랐다(2026-12-01)

## 가격 인상 거둠(2026-12-25)

2026-12-25 사용자 '1월 1일부터 가격 올린다는거 하지마, 지금 가격 유지시키자. 비용 세이브됐잖아'. 공통 브리핑(2026-12-24)으로 Premium 앵커 음성이 원고·목소리마다 하나라 Premium 수만큼 늘지 않는다. 아래 12-19 인상은 모두 거뒀다. Premium 월 ₩3,800·정가 ₩5,900·핫부스터 첫 달 ₩1,900 그대로다.

- 코드: core/plans `PRICE_UP`·`priceUpNote`·`boostPriceKrw`, 결제 페이지·소개 페이지 안내 줄, `trialChargePrice`를 지웠다. 요금은 DB `plans` 값 그대로, 아이폰 쿠폰 50%는 늘 '쿠폰 첫 달 50%'(₩1,900) 묶음이다. '쿠폰 첫 달 50% 2027'(₩2,400) 코드는 App Store에 남아 있지만 나눠 주지 않는다.
- App Store: `scripts/store/price-2027-cancel.mjs --apply`로 두 상품의 2027-01-01 시작 가격(173·174곳, 한국은 먼저 `--only=KOR`)을 지우고, 핫부스터 ₩2,900 유입 혜택 175개를 지우고, ₩1,900 혜택 175개의 끝 날짜를 없앴다. 돌린 뒤 `price-2027.mjs`로 2027 예약 0곳·한국 ₩1,900 끝 없음을 확인했다.
- Play: 스토어에 걸린 건 없었다. 1월 1일에 바꾸려던 LaunchAgent `com.mgjeong.maengo-price-2027`을 내리고 plist를 ~/.maengo/disabled로 옮겼다(~/.maengo/price-2027.sh는 그대로).
- 다시 올리게 되면 아래 기록과 `price-2027.mjs`를 다시 쓰면 된다(시작일·가격 상수만 고쳐서).

### 거두기 전 기록: 가격 인상 ₩4,900(2027-01-01)

2026-12-19 사용자 '1월부터 4900원으로 인상하자', '음성 생성 비용이 올라가서 4900원 한다고 가격표에 명시해주자'.

- 새로 결제하는 사람만 2027-01-01 0시(한국)부터 월 ₩4,900이다. 까닭은 Premium AI 음성(Gemini TTS) 단가가 이날부터 두 배라서다.
- 이미 구독 중인 사람(12월 체험·핫부스터 포함)은 지금 가격 그대로다.
  - 기존 구독자 가격을 올리려면 전자상거래법(2025-02-14 시행)상 올리기 전 30일 안에 명시적 동의를 받아야 한다. 동의하지 않으면 구독이 끝난다.
  - 그래서 1월 1일에 기존 구독자까지 올리는 건 법으로도 안 된다. 공지 의무도 없다.
- 화면
  - 결제 페이지 가격 아래와 소개 페이지 요금 칸·FAQ에 안내 한 줄을 둔다(core/plans `PRICE_UP`·`priceUpNote`).
  - 12월에는 '1월 1일부터 월 4,900원으로 바뀌어요. 12월 안에 시작하면 지금 가격 그대로', 1월 한 달은 '4,900원이 됐어요. 그 전에 시작한 분은 예전 가격 그대로'.
  - 웹·서버 가격은 `planFromRow`가 이 시각부터 4,900으로 바꾼다. 앱 결제 화면은 스토어 가격이라 스토어를 같이 바꿔야 한다.
  - 인상 전에 시작한 체험(인상 뒤 8일 안에 끝남)은 체험 줄·끝 안내 띠에 금액 없이 날짜만 보인다(`trialChargePrice`).
- 스토어(2026-12-19 사용자 '스토어 가격도 1월 1일에 바꿔줘', '핫부스터도 가격 올려 2900원'): `scripts/store/price-2027.mjs`(인자 없이 돌리면 지금 상태만 보인다)
  - 핫부스터 첫 달도 ₩1,900 → ₩2,900(core/plans `boostPriceKrw`, 서버 `booster.ts`). 1월부터 정가 ₩7,900 대비 63%로 보인다. 12월에 핫부스터로 시작한 사람은 ₩1,900 그대로.
  - App Store Connect: 2026-12-19 `--ios --apply`로 예약함. 두 상품 모두 시작일 2027-01-01, 대한민국 ₩4,900(다른 나라는 애플 환산), **기존 구독자 현재 가격 유지**(preserveCurrentPrice). 콜롬비아는 환산값이 지금과 같은 COP 9,900이라 그대로다. 핫부스터 유입 혜택은 ₩1,900을 2027-01-01에 끝내고 ₩2,900(1개월 1회)을 2027-01-01부터 걸어 둠(175개 나라).
  - Play Console: 앞날 예약이 없어 LaunchAgent `com.mgjeong.maengo-price-2027`(~/.maengo/price-2027.sh, 30분마다·맥을 켤 때마다)이 2027-01-01 0시(한국)~1월 7일 사이에 `--play --apply`를 한 번 돌린다. 두 기본 요금제 `monthly` ₩3,800 → ₩4,900(다른 나라는 구글 환산), 핫부스터 혜택 `first-month` 첫 달 ₩1,900 → ₩2,900. 기존 구독자는 예전 가격 묶음에 그대로 둔다(옮기지 않는다). 끝나면 맥 알림이 뜨고 ~/.maengo/price-2027.done이 생긴다. 기록은 ~/.maengo/logs/price-2027.log. 맥이 1월 1일에 꺼져 있으면 켤 때 돈다. 다 되면 이 LaunchAgent는 지워도 된다.
  - 스토어 설명(STORE.md '[Premium] 월 3,800원')도 1월 1일에 4,900원으로(Play 등록정보는 시킬 때 올리고, iOS는 다음 버전 때).
  - DB `plans.price_krw`는 1월 1일 뒤 4,900으로 고쳐도 되고 안 고쳐도 된다(코드가 덮는다).
- 정가(취소선)도 같은 시각에 ₩5,900 → ₩7,900(2026-12-19 사용자 '정가도 올리자' → 7,900원 고름). 1월부터 ₩4,900은 37%, 핫부스터 첫 달 ₩1,900은 75% 할인으로 보인다. 받은 적 없는 정가의 취소선은 표시광고법상 할인 과장 위험이 있다고 알렸다.

## 할인 코드·쿠폰(2026-12-03 만들고 보류, 2026-12-19 살림)

2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자, 할인 쿠폰도 발행하고…', '이벤트 페이지를 만드는건 아니야, 그냥 프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야'(SNS 공유 이벤트·쿠폰함은 만들다가 뺐다). 같은 날 '일단 보류'로 브랜치 feat/promo-code에만 두었다.
2026-12-19 사용자 '내가 발급한 할인율 쿠폰 적용하면 할인된 금액으로 결제되게 하고싶어', 혜택은 '한달 무료 쿠폰이라던가 50% 쿠폰, 다음달 결제에 사용할수도있고 첫결제에 사용할수도있고' → 첫 결제는 '첫 결제만', 이미 구독 중이면 '결제일 미루기'(안드로이드는 다음 결제 금액을 깎는 기능이 없어 두 스토어 모두 같은 방식).

- **혜택**(core/plans `COUPON_BENEFITS`, 표 `promos.benefit`): `first_month_half` 첫 달 50% / `first_month_free` 한 달 무료. 관리자 > 쿠폰에서 프로모션을 만들 때 고른다.
- **처음(또는 다시) 구독하는 사람(Free)**: 결제 페이지 '할인 코드가 있어요' → `POST /api/coupons`(DB 함수 `redeem_promo_code`) → 쿠폰이 붙고(`use_for` first) 화면을 새로 그려 가격이 '첫 달 ₩1,900 / ₩3,800 취소선 50% 할인' 또는 '첫 달 무료 / ₩3,800 취소선'으로, 주 버튼이 '첫 달 ₩1,900으로 시작'·'한 달 무료로 시작'으로 바뀐다(`components/coupon/PromoCodeForm.tsx`, `components/premium/StoreParts.tsx`). 핫부스터가 떠 있으면 핫부스터가 먼저. 한 달 무료는 7일 체험처럼 결제 전 안내 팝업(무료 기간 뒤 자동 결제 날짜)에 체크받는다(`couponFreeNotice`).
  - **안드로이드**: Play 혜택(개발자가 대상을 정함) `coupon-half-1m`(태그 `coupon50`, 모든 지역 relativeDiscount 0.5 → 1월부터 ₩2,450)·`coupon-free-1m`(태그 `coupon100`, 한 달 무료). 앱이 쿠폰 있는 사람에게만 그 태그 선택지로 `purchaseSubscriptionOption`(`lib/native/billing.ts buyWithCoupon`). 이 혜택은 모두에게 내려오므로 태그 `rc-ignore-offer`로 RevenueCat 기본 선택지에서 뺐다(체험 못 받는 예전 구독자 일반 결제에 저절로 붙지 않게. 태그 없이 켜져 있던 때 12-03 약 3분). `scripts/store/play-coupon.mjs`.
  - **아이폰**: 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 한다(promotional offer는 기존·예전 구독자만). 그래서 App Store **오퍼 코드** 셋(한국만, 새 고객·끝난 고객, 7일 체험 대신, 일회용 코드 500개씩): '쿠폰 첫 달 50%'(₩1,900, 2026년, 만료 2027-06-03)·'쿠폰 첫 달 50% 2027'(₩2,400, 1월부터 ₩4,900의 반 ₩2,450을 애플 100원 단위로 내림, 만료 2027-06-18)·'쿠폰 첫 달 무료'(만료 2027-06-18). 코드를 DB `apple_offer_codes`(benefit = 묶음 열쇠, core/plans `APPLE_COUPON_KRW`)에 넣어 두고 쿠폰 있는 아이폰 회원이 결제 페이지를 열면 그때 가격에 맞는 묶음에서 하나씩 붙여(`take_apple_offer_code`) 버튼이 코드가 채워진 App Store 화면(`https://apps.apple.com/redeem?ctx=offercodes&id={앱 ID}&code=…`)을 연다(인앱 브라우저 말고 App Store 앱으로: `data-system-open`). 돌아오면 서버 동기화를 몇 번 보고, 끝까지 안 보이면 그때만 `syncPurchases`를 한 번(`waitCouponPurchase`). `scripts/store/asc-coupon.mjs`.
  - **쓴 것으로**: Premium 구독이 시작되면(한 달 무료도 체험 기간이라 체험 포함) 첫 결제용 쿠폰은 `used_at`(어느 가격으로 샀는지 RevenueCat이 알려 주지 않아서, `markCouponsUsed`).
- **이미 스토어 구독 중인 사람(Premium)**: 결제 페이지·설정 > 플랜의 '할인 코드가 있어요'에 넣으면 그 자리에서 **다음 결제일을 미룬다**(`use_for` extend, `applyCoupon`): 한 달 무료 = 다음 달 같은 날까지(28~31일), 50% = 15일(core/plans `couponExtendDays`). RevenueCat v1 API(비밀 키)로 — 아이폰은 `POST /subscribers/{id}/subscriptions/{스토어 거래 ID}/extend`(App Store Server API, RevenueCat에 앱 내 구입 키가 올라가 있음 `subscription_key_configured`, 한 번 1~90일·한 사람 한 해 두 번까지, 애플이 바로 메일을 보낸다), 안드로이드는 `…/subscriptions/{구독 ID}/defer`(구글은 알리지 않아 화면에 '2월 20일로 바꿨어요'). 돈은 받지 않는다(`lib/server/billing.ts extendRenewal`).
  - 체험 중·결제 재시도 중이면 애플이 미루지 못하게 해서 기다렸다가 첫 결제가 반영될 때(`syncBilling` → `retryCouponExtends`) 미룬다. 설정 > 플랜에 '체험이 끝나고 첫 결제가 되면 다음 결제일을 미뤄 드려요'.
  - 다시 해도 같은 실패(한 해 두 번 넘음 등)는 `extend_error` failed:로 남기고 화면은 '문의하기로 알려 주시면', 잠깐의 실패는 retry:로 다음 결제 반영 때 다시. 관리자 > 쿠폰 최근 목록 상태: 결제일 미룸·첫 결제 뒤 미룸·못 미룸.
  - 운영자가 준 Premium(스토어 구독 없음)이면 미룰 구독이 없어 첫 결제용으로 둔다.
- **관리자 > 쿠폰 탭**: 프로모션 만들기(혜택·이름(회원에게도 보임)·코드를 넣은 뒤 쓸 수 있는 날·발급 마감·최대 수)·끄기, 할인 코드 만들기(같이 쓰는 코드 예: THREADS50은 한 사람 한 번 / 한 장짜리 묶음 최대 500개), 최근 붙은 쿠폰과 거두기(안 쓴 것만), 회원 번호로 직접 주기(구독 중이면 바로 결제일을 미룸), App Store 오퍼 코드 남은 수.
- **표**: `promos`·`promo_codes`·`coupons`·`apple_offer_codes`(마이그레이션 `20261219120000_coupons.sql`, 서버만 읽고 씀).
- **운영에 낼 때 순서**: ① 마이그레이션 `20261219120000_coupons.sql`(`db query --yes`) ② 아이폰 코드 넣기: 코드 값은 `~/.maengo/apple-offer-codes.tsv`(2026-12-19 `node asc-coupon.mjs --values`로 꺼냄, 1,500줄 '코드·만료일·열쇠', 저장소 밖) → apps/web에서 `node --conditions=react-server --env-file=<운영 키 파일> --import tsx scripts/apple-offer-codes.ts ~/.maengo/apple-offer-codes.tsv` ③ 배포 ④ GTM 트리거 정규식에 `coupon_redeem`(gtm-import.json은 고침) 게시 ⑤ 관리자 > 쿠폰에서 프로모션·코드 만들기.
- **스토어에 만든 것(2026-12-19)**: Play `coupon-free-1m` 새로 만들고 켬(`coupon-half-1m`은 12-03부터 켜져 있음), App Store 오퍼 코드 '쿠폰 첫 달 50% 2027'·'쿠폰 첫 달 무료'와 일회용 코드 500개씩. 코드를 나눠 주기 전엔 아무에게도 보이지 않는다.
- **확인할 것**: TestFlight·샌드박스에서 시험하려면 샌드박스 오퍼 코드 묶음이 따로 있어야 한다(지금은 운영 코드뿐). 안드로이드는 라이선스 테스터로 바로 시험할 수 있다. 결제일 미루기는 샌드박스에서 날이 분으로 센다.

## 할 일

### 1. App Store Connect
1. 계약·세금·금융: 유료 앱 계약(Paid Apps)에 서명, 은행·세금 정보. 스몰 비즈니스 프로그램(수수료 15%) 신청
2. 앱 만들기(번들 `kr.maengo.app`, STORE.md의 iOS 순서. Xcode에 애플 계정 로그인이 먼저)
3. 구독 그룹 `맹고 Premium` → 자동 갱신 구독 `maengo_premium_monthly`(1개월, ₩3,800, 한국어 표시 이름·설명, 심사용 스크린숏) → 구독 가격 → **유입 혜택(Introductory Offer)**: 무료, 1주, 모든 국가
4. 앱 내 구입 → 소모성 `maengo_pack_10`·`30`·`50`·`100`
   - **3·4는 2026-10-18 `scripts/store/asc-products.mjs`로 만듦**(175개 나라, 한국 가격 기준 애플 환산, 1주 무료 체험 175개 나라, 심사용 스크린숏까지, 5개 모두 제출 준비 완료). 애플이 보여 준 수익(부가세 10%와 수수료 15%를 뺀 값): 구독 ₩2,936, 묶음 ₩850·2,241·3,400·6,105. 첫 인앱 상품은 앱 버전과 함께 심사받으므로 버전 화면의 '앱 내 구입 및 구독'에서 5개를 고른다
5. 사용자 및 액세스 → 통합 → **앱 내 구입 키**(.p8) 만들기 → RevenueCat에 올림
6. 앱 정보 → App Store 서버 알림 V2 URL에 RevenueCat이 알려 주는 주소
7. 사용자 및 액세스 → 샌드박스 테스터 계정

### 2. Play Console
1. 결제 프로필(판매자 계정) 만들기
2. **BILLING 권한이 든 새 AAB**를 비공개 테스트에 올린다(예전 `maengo-1.0.0-1.aab`에는 없음 → 버전 코드 올려 다시 빌드). 올려야 상품을 만들 수 있다
3. 수익 창출 → 구독 `maengo_premium_monthly`, 기본 요금제 `monthly`(매월 자동 갱신, ₩3,800) → **혜택 추가**: 무료 체험 7일, 자격은 '신규 고객'(이 구독을 산 적 없는 사람)
4. 인앱 상품 `maengo_pack_10`·`30`·`50`·`100`
5. Google Cloud 서비스 계정(Play Developer API) JSON → Play Console 사용자 권한(재무 데이터 보기·주문 관리) → RevenueCat에 올림
6. 실시간 개발자 알림(Pub/Sub)은 RevenueCat 안내대로 연결
7. 라이선스 테스터에 테스트 계정

> 2026-10-30 판매자 계정(결제 프로필: 비즈니스, 와타랩스, 명세서 이름 MAENGO)을 만든 뒤 3·4는 `scripts/store/play-products.mjs`로 만듦(구글 환산 가격 174개 나라, 혜택 `free-trial-7d`, 묶음은 이전 버전 호환 구매 옵션 `buy`). 6은 서비스 계정에 '게시/구독 관리자' 역할을 준 뒤 RevenueCat이 주제 `projects/maengo-adfc4/topics/Play-Store-Notifications`와 푸시 구독을 만듦(Play Console 실시간 개발자 알림에 이 주제 이름). 15% 수수료 계정 그룹 와타랩스 등록

### 3. RevenueCat
> 2026-10-29 API v2로 함: 앱 `맹고 iOS`(app4ed76f981e)·`맹고 Android`(app7485d1d7ea, 배포용 서비스 계정 JSON 그대로), 두 스토어 모두 `pnpm revenuecat:setup app_store`·`play_store`(상품 5·권한·오퍼링), 웹훅 `맹고 서버`(whintgr9eb8d0e591, 운영·샌드박스 모두, 비밀값은 `.env.local`의 `REVENUECAT_WEBHOOK_AUTH`). 남은 것: 앱 내 구입 키(.p8) 올리기, App Store 서버 알림 주소(대시보드에만 보임) → ASC API로 넣기, Play 실시간 알림(Pub/Sub, 판매자 계정 뒤), Vercel 운영 키
1. 프로젝트 `맹고` → 앱 2개(App Store `kr.maengo.app`, Play Store `kr.maengo.app`)에 1·2의 키 연결
2. 상품 가져오기 → **Entitlement `premium`**에 두 스토어의 `maengo_premium_monthly`를 붙인다(묶음은 붙이지 않음)
3. **Offering `default`(Current)**: 패키지 `$rc_monthly` → 구독, 사용자 지정 패키지 `pack_10`·`pack_30`·`pack_50`·`pack_100` → 맹고 추가 구매(두 스토어 상품 모두)
4. API 키: 공개 키 `appl_…`·`goog_…`, 비밀 키(v1) `sk_…`
5. 통합 → 웹훅: URL `https://watalabs.com/maengo/api/billing/revenuecat`(예전 `https://maengo.vercel.app/api/billing/revenuecat`도 그대로 받는다), Authorization `Bearer {REVENUECAT_WEBHOOK_AUTH}`(아무 긴 무작위 값)

### 4. Vercel(운영)·`.env.local`
```
NEXT_PUBLIC_REVENUECAT_IOS_KEY=appl_…
NEXT_PUBLIC_REVENUECAT_ANDROID_KEY=goog_…
REVENUECAT_SECRET_KEY=sk_…
REVENUECAT_WEBHOOK_AUTH=…
```
`NEXT_PUBLIC_`은 빌드 때 들어가니 넣은 뒤 다시 배포한다. 앱은 웹을 띄우므로 앱 다시 빌드는 필요 없다(플러그인 네이티브 쪽은 이번 앱 빌드에 들어 있어야 함).

### 5. 확인
- 샌드박스로 Premium 구매 → 설정 > 플랜이 Premium, 하루 맹고 10개 → 구독 관리에서 해지 → 만료 뒤 Free
- 맹고 추가 구매(Free·Premium) → 수량 고르고 결제 → 지갑 +수량, 같은 거래가 웹훅·sync로 두 번 와도 한 번만
- 앱 지우고 다시 깔아 구매 복원 → Premium 그대로

## 이력(2026-10-18)

결제(`purchases`)·웹훅 원본(`billing_events`)·플랜 변경(`plan_changes`)·맹고 지갑(`wallet_ledger`)을 DB에 남긴다. 무엇이 언제 쌓이는지와 문의 대응 SQL은 `맹고-문서/결제-이력-기록.md`. 플랜은 앱 코드가 직접 고치지 않고 `set_plan(회원, 플랜, 만료, 이유)`로 바꾼다(트리거가 이유와 함께 남긴다).

## Test Store로 먼저 시험(로컬, 2026-10-18)

애플·구글 계약 없이 RevenueCat 안의 가짜 스토어로 결제 흐름(구독 → Premium, 묶음 → 지갑, 복원)을 본다. 실제 결제창·가격·무료 체험 자격·웹훅은 못 본다(RevenueCat이 로컬 서버에 닿지 않음. 앱이 결제 직후 `/api/billing/sync`를 부르니 상태는 맞춰진다).

1. **사용자**: RevenueCat 가입 → 프로젝트 `맹고` → Apps & providers → Test configuration에서 Test Store 만들기 → 키 `test_…`
2. **사용자**: Project settings → API keys → 비밀 키 두 개: v1(`sk_…`, 서버가 구독 상태를 읽음), v2(`sk_…`, 권한 Project configuration 읽기·쓰기, 아래 스크립트용). 프로젝트 ID(`proj…`)는 주소창이나 Project settings
3. `apps/web/.env.local`에만 넣는다(운영 Vercel에는 **절대** `test_` 키를 넣지 않는다. 릴리스 앱이 이 키를 받으면 SDK가 일부러 멈춘다. `lib/native/billing.ts`도 운영 빌드에서는 `test_` 키를 무시한다)
   ```
   NEXT_PUBLIC_REVENUECAT_IOS_KEY=test_…
   NEXT_PUBLIC_REVENUECAT_ANDROID_KEY=test_…
   REVENUECAT_SECRET_KEY=sk_…(v1)
   REVENUECAT_API_V2_KEY=sk_…(v2)
   REVENUECAT_PROJECT_ID=proj…
   ```
4. **나**: `pnpm revenuecat:setup`(상품 5개·권한 `premium`·오퍼링 `default` Current. 테스트 상품은 API로 가격을 못 넣어 RevenueCat 기본값으로 보인다) → 로컬 서버 다시 띄우기(`NEXT_PUBLIC_`은 서버를 켤 때 들어감) → 디버그 앱(`CAP_SERVER_URL=http://localhost:3100/maengo`)에서 아래 5. 확인
5. 무료 체험 흐름(동의 팝업)을 Test Store로 보려면 `.env.local`에 `NEXT_PUBLIC_TEST_TRIAL_DAYS=7`. Test Store 상품엔 체험을 붙일 수 없어서 test_ 키일 때만 체험이 있는 것처럼 보인다(결제는 체험 없이 되고 상태도 trial이 아님). 데모 계정을 '처음 구독' 상태로 되돌리려면 그 회원의 `subscriptions`·`purchases`(kind subscription)·`trial_consents`를 지우고 `set_plan(…, 'free', null, 'demo_reset')`, RevenueCat은 `DELETE /v1/subscribers/{id}`
6. 실제 스토어를 붙일 때도 같은 스크립트를 `pnpm revenuecat:setup app_store`·`play_store`로 돌릴 수 있다(스토어에 상품을 먼저 만든 뒤)

### 시험 결과(2026-10-18, 데모 계정)
- 안드로이드 에뮬레이터·iOS 시뮬레이터 모두 Test Store 결제 창(정상·실패·취소)이 뜨고 원화 가격(₩3,800, 묶음 ₩1,100~₩7,900)으로 보임
- 구독 정상 → Premium(만료 5분 뒤), 묶음 10 정상 → 지갑 +10(안드로이드·iOS 각각, 거래마다 한 줄), 같은 거래로 `/api/billing/sync`를 두 번 더 불러도 추가 지급 0
- 실패 → "결제하지 못했어요. 다시 시도해 주세요.", 취소 → 아무 문구·변화 없음(구독·묶음, 두 플랫폼). 처음 한 번 안드로이드 구독 창에서 취소를 눌렀는데 결제가 된 적이 있으나 다시는 재현되지 않음(터치가 다른 버튼에 걸린 것으로 봄)
- 구매 복원 → RevenueCat 복원 + 서버 동기화
- Test Store 구독은 5분짜리이고 자동 갱신된다. 로컬엔 웹훅이 안 와서 만료 시각이 지나면 Free로 내려갔다 → 내리기 직전에 RevenueCat을 다시 읽도록 고침(`lib/server/profile.ts` renewedUntil). 운영에서도 갱신 웹훅이 늦을 때 Premium이 끊겨 보이지 않는다
- 알게 된 것: 새 프로젝트에는 예시(상품 monthly·yearly·lifetime, 권한 `maengo_pro`, 오퍼링 `default`의 `$rc_monthly`에 monthly)가 있다. 스크립트가 `$rc_monthly`에서 예시를 떼고 우리 상품을 붙인다. 예시 자체는 앱이 무시하니 그대로 둠. Test Store 상품은 가격이 없으면 SDK가 "Could not find ProductDetails"로 못 찾고, 가격은 만들기 API에 칸이 없어 `test_store_prices`로 넣는다. 고객 지우기(`DELETE /v1/subscribers`)를 해도 Test Store 구독은 다시 붙는다
- 못 본 것: 실제 애플·구글 결제창, 7일 무료 체험(Test Store 상품엔 체험 없음), 웹훅, 해지 → 만료

## 결제 시나리오(2026-10-18 Test Store로 모두 통과, 안드로이드 에뮬레이터 + iOS 시뮬레이터 일부)

실제 스토어 샌드박스로 넘어가면 같은 순서로 다시 확인한다. Test Store 결과에서 다른 점은 ⚠︎로 적었다.

| # | 시나리오 | 기대 결과 | Test Store 결과 |
|---|---|---|---|
| S1 | 처음 구독(체험) | 버튼 '7일 무료로 시작' → 안내 맨 위 '최초 1회만' → 체크 전 시작 막힘 → 체크하면 시작 눌림(서버 요청 없음) → 결제 → '7일 무료 체험을 시작했어요(10월 25일 결제)' 팝업 → Premium, `plan_changes` free→plus `app_sync`, `purchases` 한 줄 | 통과 ⚠︎ Test Store엔 체험이 없어 `NEXT_PUBLIC_TEST_TRIAL_DAYS`로 흉내, 상태는 trial이 아닌 active |
| S2 | 결제 뒤 화면 | 결제 화면 'Premium을 쓰고 있어요', 계정 메뉴·설정 Premium | 통과 |
| S3 | 구독한 적 있는 회원 | 체험 버튼·안내 팝업이 안 나옴(서버가 구독 기록으로 판단, S4) | 통과(동의 API는 10-18에 뺌) |
| S4 | 해지 뒤 다시 구독 | 'Premium 시작 · 월 ₩3,800', 안내 팝업 없이 바로 결제 | 통과 ⚠︎ 안드로이드 실제 Play에서는 체험 없는 기본 요금제로 결제되는지 확인 |
| S5 | 맹고 묶음 결제 실패 | '결제하지 못했어요' 문구, 지갑·동기화 그대로 | 통과 |
| S6 | 맹고 묶음 결제 창 취소 | 문구·팝업 없음, 지갑 그대로 | 통과 |
| S7 | 맹고 10개 구매 | '맹고 10개를 지갑에 넣었어요~' 팝업, 지갑 +10, `purchases.rc_id` = `wallet_ledger.ref`의 rc: 뒤 | 통과 |
| S8 | 같은 거래 다시 동기화 | 추가 지급 0 | 통과 |
| S9 | 구매 복원 | 오류 없음, 서버 동기화 | 통과 |
| S10 | 기한은 지났지만 스토어에서 갱신됨 | Premium 유지(`renewal_check`) | 통과 |
| S11 | 스토어에서도 끝남 | Free(`expiry`), 계정 메뉴도 Free | 통과 |
| S12 | 체험 중 표시 | 설정·결제 화면 '무료 체험 중 · 10월 25일부터 월 3,800원 결제', 체험 중 해지면 '10월 25일에 끝나요' | 통과(상태를 DB에서 trial로 두고 확인) ⚠︎ 실제 trial 상태는 샌드박스에서 |
| S13 | 웹 브라우저 | 결제 화면은 '결제는 맹고 앱에서만' 안내, 주 메뉴에 '요금', 소개 페이지 요금 영역엔 안내 없음 | 통과 |
| S14 | 결제를 켰는데 웹훅 비밀값이 없음 | 401 + 관리자 빨간 줄(결제를 켜기 전엔 알리지 않음) | 통과 |
| (앞서) | 가짜 웹훅 RENEWAL 두 번 | `billing_events`·`purchases` 한 줄씩 | 통과(10-18 오전) |

샌드박스에서만 볼 수 있는 것: 실제 7일 체험(`period_type` trial → `subscriptions.status` trial), 체험 끝 자동 결제(`is_trial_conversion`) → active, 체험 중 해지 → 끝나는 날 Free, 실제 결제창·원화 가격, 웹훅 전체.

## 베타 종료(2026-10-14, 코드 반영)
- `BETA` 상수와 Beta 배지를 없앴다. Premium 하루 10개, 설정에 결제가 늘 보인다(앱에서만)
- 마이그레이션 `20261014100000_end_beta.sql`: 가입하면 Free, 베타 Premium(`premium_until` 없음)은 Free로
- 약관 6조(앱 안 결제·자동 갱신·해지·청약철회), 처리방침(결제 기록 항목, RevenueCat 위탁·국외 이전), 시행일 2026-10-14
- 남은 것: 스토어 개인정보(애플 '구입 항목', 플레이 데이터 보안 '구매 내역')는 앱을 다시 낼 때
