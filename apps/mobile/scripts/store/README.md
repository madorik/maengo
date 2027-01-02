# 스토어 스크린샷·등록 정보

버전을 올릴 때 스크린샷과 설명을 다시 만들고 두 스토어에 올리는 스크립트. 문구는 `apps/mobile/STORE.md`에서 읽는다.

준비: 이 폴더 밖 임시 폴더에 `npm i playwright-core@1.56.1`(설치된 Chrome을 쓴다), 스크립트를 그 폴더로 복사해서 실행한다.

1. 웹을 운영 빌드로 로컬에 띄운다(데모 로그인은 `.env.local`의 `DEMO_USER_ID`): `apps/web`에서 `npx next build && npx next start -p 3100`
2. 원본 화면: `node raw.mjs <원본폴더> 393 852 3 ios`, `node raw.mjs <원본폴더> 360 800 3 android`
3. 스토어 이미지: `node compose.mjs <원본폴더> <결과폴더> apps/web/app/icon.svg` → iOS 1290×2796(6.7인치) 6장, Android 1080×1920 6장, Play 그래픽 1024×500
4. 지금 상태 보기(읽기만): `node inspect.mjs`
5. 올리기: `node upload.mjs <결과폴더> apps/mobile/STORE.md <512 아이콘> [play|asc]`
   - App Store Connect: 제출 준비 중인 버전의 설명·키워드·홍보 문구·URL, 부제·처리방침, 6.7인치 스크린샷 세트를 새로 채운다
   - Play: 한국어 등록정보·연락처·휴대전화 스크린샷·그래픽·아이콘. 서비스 계정에 '스토어 등록정보 관리' 권한이 있어야 커밋된다

6. 빌드 올리기: `node release.mjs <aab> [트랙=internal] [출시 노트]`(Play), `node release.mjs --ios`(iOS 빌드 처리 상태. 올리기는 xcodebuild -exportArchive)
7. 인앱 상품(App Store Connect): `node asc-products.mjs`, 심사용 스크린숏 `node asc-products.mjs --shot <구독 화면 png> <묶음 화면 png>`
8. 인앱 상품(Play): `node play-products.mjs`(판매자 계정이 있어야 한다)
9. 리뷰: `node reviews.mjs`(두 스토어 리뷰·답글 여부, 읽기만), 답글은 `node reviews.mjs reply <asc|play> <리뷰 ID> "<답글>"`. Play API는 최근 7일 안의 리뷰만 주고 답글은 350자까지. App Store 답글은 고칠 수 없어서 `node reviews.mjs replace asc <리뷰 ID> "<답글>"`로 옛 답글을 지우고 새로 단다(Play는 reply가 덮어쓴다)
10. 쿠폰 할인(2026-12-03, 2026-12-19 한 달 무료 더함, BILLING.md '할인 코드·쿠폰'):
   - Play: `node play-coupon.mjs` → `maengo_premium_monthly`/`monthly`에 개발자가 대상을 정하는 혜택 `coupon-half-1m`(첫 달 50%, 태그 `coupon50`)·`coupon-free-1m`(한 달 무료, 태그 `coupon100`), 둘 다 `rc-ignore-offer`(RevenueCat이 일반 결제에 저절로 고르지 않게)
   - App Store: `node asc-coupon.mjs` → 정가 구독에 오퍼 코드 셋(열쇠 first_month_half ₩1,900·first_month_half_2027 ₩2,400·first_month_free, 새 고객·끝난 고객, 7일 체험 대신, 한국만) + 일회용 코드 500개씩(최대 6개월). 코드가 모자라면 `--more 500 --offer <열쇠>`, 값 꺼내기는 `--values > 저장소 밖 파일`(코드·만료일·열쇠 탭 구분, 저장소에 넣지 않는다)

키는 모두 저장소 밖 `~/.maengo/`에 있다: App Store Connect API 키(`AuthKey_<키 ID>_Connect.p8`)와 키 ID·Issuer ID·앱 ID(`store-api.json`), Play 서비스 계정 JSON(`play-service-account.json`). 공개 저장소라 값은 여기 적지 않는다.

### 2026-11-10 개편판에서 쓴 방법
- 원본: 운영 빌드 대신 **로컬 개발 서버(:3000, 로컬 DB 데모 계정)**에서 `node raw2.mjs <원본폴더> 393 852 3 ios <main|pm|onboarding>`(안드로이드는 `360 800 3 android`).
  - 개발 표시(N)는 숨긴다.
  - `pm`은 `.env.development.local`의 `DEV_BRIEFING_SLOT=pm`, `onboarding`은 데모 계정 `onboarded_at`을 비운 뒤 찍는다.
  - 맹고 AI 화면과 주간 리포트 정리에 Gemini가 필요하다. 찍는 동안만 개발 서버에 키를 넣었다.
- iOS 새 버전: `node asc-version.mjs 1.3.3 "<새 기능>"`(제출 준비 중 버전을 만든다) → `upload.mjs … asc` → 빌드 처리 확인 `node asc-build-state.mjs 10`(읽기만)

### 2026-11-11 (1.3.4) 바꾼 것
- 원본은 `raw3.mjs`(raw2에서 듣는 중 오늘 화면 `playing` 추가, 물어보기는 예상 질문 칩 화면, 플레이어 창·'찾았어요' 뺌). 첫 소식은 예상 질문이 로컬 DB에 있어 Gemini를 부르지 않는다
- 퇴근길(`pm`)은 그날 로컬 퇴근길 피드가 있어야 한다. 없으면 전날 퇴근길 피드를 오늘로 잠깐 복사하고 `feed_days.visible`을 20으로 둔 뒤 찍고 되돌린다
- iOS는 출시된 버전의 스크린샷·설명을 못 바꾸므로 새 버전 + 새 빌드: pbxproj의 `MARKETING_VERSION`·`CURRENT_PROJECT_VERSION`을 올리고 archive → exportArchive(업로드) → `asc-build-state.mjs 11` → `asc-version.mjs` → `upload.mjs … asc` → `asc-submit.mjs 1.3.4 11`. Play는 빌드 없이 `upload.mjs … play`


### 2026-11-26 (1.3.6) 새 아이콘·새 화면, 설명 '제작 계기 + 주요 기능'판
- 원본은 `raw5.mjs <원본폴더> <w> <h> <3> <ios|android> <main|pm|onboarding>`(개발 서버 :3200, `PORT`로 바꾼다). iOS `393 852`, 안드로이드 `360 800`. 찍는 화면: 소식 상세(article, 핵심 요약), 오늘(today, 인사이트 제목+흐름 카드), 흐름 상세(flow, 맹고 분석), 주간 리포트(report, Premium), 플레이어(listen, 시간 표시 없음), 물어보기(ask, 예상 질문 칩), 보관함(library), 온보딩(pick), 퇴근길 오늘(today-pm). 앞의 6개가 스토어 6장, 나머지는 소개 페이지 사진.
- 개발 DB(로컬 Supabase)에서만 데모 상태를 바꾼다(찍은 뒤 되돌린다): `profiles.plan='plus'`·`premium_until`(리포트·듣기 Premium 화면), `display_name='지민'`, 오늘 날짜 `feeds`·`feed_days`·`briefing_insights`를 지난 날(11-24 am) 것으로 복사(오늘 소식 오기 전 화면이 아니라 채워진 홈), 오늘 소식의 `reads` 비우기(읽음 흐림 없이), 온보딩은 `onboarded_at` 비우기, 퇴근길은 11-25 am 피드·인사이트를 오늘 `slot='pm'`(rank 11~20, `visible` 20)으로 복사하고 `.env.development.local`의 `DEV_BRIEFING_SLOT=pm`(파일만 고치면 개발 서버가 다시 읽는다. 끝나면 `am`으로). 플랜을 바꾸면 `plan_changes`에 줄이 생기고 듣기·읽기는 `user_topics` 비중·`usage_log`를 바꾸니 지운다(찍기 전 CSV로 받아 두고 되돌렸다)
- 듣기 화면: 개발 서버도 처음 듣는 소식은 TTS로 만들어 `audio_segments`에 남긴다(R2). 맹고 AI 예상 질문은 로컬 DB에 질문이 이미 있는 소식(우리투자증권 공모채)으로 열어 Gemini를 안 부른다
- 스토어 이미지: `node compose.mjs <원본폴더> <결과폴더> apps/web/app/icon.svg`. 순서는 설명 차례(핵심 요약 → 흐름 → 영향 → 주간 리포트 → 듣기 → 맹고 AI). 안드로이드는 폰 아래가 잘려서 폭을 조금 좁혔고, 원본도 그에 맞춰 article은 80px 내려 찍고 ask는 높이 680으로 찍는다
- Play 아이콘: `apps/mobile/assets/icon-only.png`를 512×512로 줄여 `icon-512.png`
- 소개 페이지 사진 8장(`apps/web/components/landing/app-*.webp`, 600×1301)은 같은 iOS 원본을 `sharp`로 줄인 것(today·today-pm·listen·article·ask·found(온보딩 pick)·library·report). 회사 소개 `apps/company/img/maengo-today·maengo-pm·maengo-listen.webp`는 today·today-pm·listen의 복사본이다

### 2026-11-29 (1.3.9) 스토어 제목·부제 새로, 경제·부동산만, 이번 주 리포트
- 원본은 `raw6.mjs <원본폴더> <w> <h> 3 <ios|android> main`(raw5에서 오늘 화면 카드 줄 이름 '오늘의 이슈 분석 카드', 처음부터 듣기는 맞춤 소식의 '전체 듣기', 온보딩 모드 없음). 결과는 `~/Desktop/maengo-store/2026-11-29/`(원본은 그 안 `raw/`)
- 데모 준비(개발 DB만, 찍기 전 데모 행을 CSV로 받아 두고 끝나면 되돌렸다): Premium·이름 '지민', 오늘 피드는 11-24 출근길에서 경제 밖(ai) 소식을 빼고 반도체 소식은 주식으로, 11-25 경제 소식 2개를 더해 10개(Premium이 9개 이하면 '남은 소식 받기' 버튼이 뜬다), 그 소식 `reads`를 비움. 오늘 인사이트는 넣지 않고 오늘 화면을 한 번 열어 개발 서버가 형식 20으로 만들게 했다(OpenAI, 3분쯤). 이번 주 리포트는 로컬에 넣어 둔 11-30 주 리포트
- 이미지 차례는 새 제목·부제에 맞춰 오늘 → 듣기 → 이번 주 리포트 → 묶어서 요약 → 맹고 분석 → 맹고 AI(compose.mjs `SLIDES_KO`)
- iOS: pbxproj 1.3.9/빌드 16 → archive → exportArchive(ExportOptions: app-store-connect, upload, teamID QYS79FM739) → `asc-build-state.mjs 16` → `asc-version.mjs 1.3.9 "<새 기능>"` → `upload.mjs … asc` → `asc-submit.mjs 1.3.9 16`. Play는 `upload.mjs … play`(글·스크린샷·그래픽·아이콘)

### 2026-12-03 (1.4.1, 준비 중) 로딩 화면 F, 앱 버전·업데이트
- 로딩 화면 F(사용자, 시안 캔버스 '맹고 로딩 화면 시안'): 웹 첫 화면이 뜰 때까지 지금처럼 막대가 차례로 솟고 잎이 내려앉기를 2초마다 되풀이, '맹고'와 대표 문구 두 줄은 표시 바로 아래.
  시스템 로딩 화면은 이름을 맨 아래에만(안드로이드)·그림 한 장만(iOS) 둘 수 있어서 앱이 직접 그린다: 안드로이드 `LaunchCoverView.java`(+`LaunchCoverPlugin`, `MainActivity`),
  iOS `LaunchCover.swift`(+`NativeAuth.swift` MainViewController). 표시는 화면 정가운데·186.24(안드로이드 12+ 시스템 아이콘 안 표시와 같은 자리·크기라 이어받을 때 튀지 않는다).
  글·iOS 실행 그림은 `node scripts/render-assets.mjs --splash`. `capacitor.config.ts` SplashScreen launchShowDuration 0(플러그인 그림이 위를 덮지 않게).
  웹이 첫 화면을 붙이면 `LaunchCover.hide()`(apps/web/lib/native/shell.ts)로 걷고, 웹이 안 불러도 페이지를 다 불러오고 1.5초·실패하면 바로·최대 12초에 걷는다. 에뮬레이터(maengo_api36)·iPhone 17 시뮬레이터 녹화로 확인
- `apps/mobile/package.json` version을 앱 버전과 맞춤(1.3.2 → 1.4.1). User-Agent `MaengoApp/<버전>`이 이 값이라 1.4.0까지는 앱 버전과 달랐다. 앞으로 앱 버전을 올릴 때 같이 올린다
- 설정 > 앱 정보 '최신으로 업데이트하기': iOS는 App Store 조회로 바로, 안드로이드는 운영 출시가 끝나면 `apps/web/lib/site.ts` ANDROID_LATEST_VERSION을 올린다

### 2026-12-01 (1.4.0) 로딩 화면 E, 핫부스터 구독 심사
- 로딩 화면 E(사용자 고름): 남색 바탕 아이콘 + 아래 '맹고'·'오늘 경제 핵심 요약, 출퇴근길 듣기'. `node scripts/render-assets.mjs --splash`가 스플래시 그림(iOS Splash.imageset, 안드로이드 11 이하 drawable*/splash.png)과 안드로이드 12+ 아래 글 그림(splash_branding.png)을 만든다(글자는 apps/web/assets/fonts의 Pretendard, sharp text fontfile). 안드로이드 12+ 움직이는 아이콘은 `res/drawable/splash_icon_anim.xml`(막대가 60ms씩 차례로 솟고 잎이 내려앉음, 0.8초), `values-v31/styles.xml`. 에뮬레이터(maengo_api36, Android 16)에서 녹화로 확인(에뮬레이터에 있던 옛 1.3.1 시험 설치는 서명이 달라 지우고 깔았다)
- iOS 1.4.0 빌드 17: archive → exportArchive(upload) → 바로 VALID → `asc-version.mjs 1.4.0` → 심사 메모를 1.4.0판으로(STORE.md) → `asc-boost.mjs --submit`(핫부스터 구독 WAITING_FOR_REVIEW) → `asc-submit.mjs 1.4.0 17`(WAITING_FOR_REVIEW)
- Android 1.4.0 versionCode 11: `gradlew bundleRelease` → `release.mjs <aab> production "<출시 노트>"`(심사 뒤 전체 출시)
- 출시 노트: 앱을 열 때 보이는 첫 화면을 새로 다듬었어요. / 이번 주 일정과 '다음에 확인할 것'의 결과가 나오면 바로 알려 드려요(Premium).


### 2026-12-07 (1.4.3) 앵커 판, 두 스토어 재심사
- '앵커가 경제 뉴스 브리핑하는 느낌'(사용자): `compose.mjs` 첫 장이 hero(남색 바탕, AI 가상 앵커 사진 + 앵커 브리핑 플레이어 화면), Play 그래픽은 남색 바탕에 앵커 두 사람. 앵커 사진은 `apps/web/app/login/anchor-female.webp`·`anchor-male.webp`를 원본 폴더에 같이 둔다
- 차례: 앵커(hero) → 앵커 브리핑 원고 → 오늘 출근길 → 받은 알림(데모 계정에 실제 기사로 알림 4줄을 넣고 찍은 뒤 되돌림) → 묶어서 요약 → 이슈 분석('그게 나한테 어떤 영향을 주지?') → 이번 주 리포트. 원본 이름은 `<ios|android>-anchor·today·alerts·article·issue·report.png`
- 원본은 블로그 비교 글(12-07)에서 찍은 로컬 개발 서버 화면(393×852 ×3)을 iOS·안드로이드에 같이 썼다(`~/Desktop/maengo-store/2026-12-07/store/raw/`). 로그인 화면은 스토어 사진으로 쓰지 않는다(App Store 2.3.3: 로그인 화면만 보여 주는 스크린샷 금지)
- iOS 1.4.2가 판매 중이라 스크린샷·설명·이름을 바꾸려면 1.4.3 새 빌드가 필요하다(홍보 문구만은 버전 없이 바뀐다)
- 올리기: Play는 `upload.mjs <결과폴더> apps/mobile/STORE.md <icon-512> play`(빌드 없이). iOS는 pbxproj·`apps/mobile/package.json` 1.4.3/20 → `npx cap sync ios` → archive·exportArchive(ExportOptions: app-store-connect, upload, teamID QYS79FM739, 샌드박스 밖) → `asc-version.mjs 1.4.3 "<새 기능>"` → `upload.mjs … asc` → 심사 메모 1.4.3판(STORE.md, `appStoreReviewDetails` PATCH) → `asc-build-state.mjs 20`이 VALID면 `asc-submit.mjs 1.4.3 20`

### 2027-01-02 이미지 8장 새로(앱 버전 그대로)
- 사용자 '앱 소개 글이랑 이미지도 최신 내용으로 넣자'. 차례: 앵커(hero) → 출근길(비율·밤사이 미국 증시·움직일 포인트) → 퇴근길(마감과 그 이유) → 앵커 원고 → 증시 → 일정 → 이슈 근거 → 받은 알림. 결과는 `~/Desktop/maengo-store/2027-01-02/store/`(원본은 그 안 `raw/`)
- 원본은 `raw7.mjs <원본폴더> <ios|android> <시각> <이름,…>`(개발 서버 `~/.maengo/shots/dev.sh`, AI·음성 열쇠 꺼짐, `FAKE_NOW`·`DEV_BRIEFING_SLOT`을 찍는 시각과 같게). 출근길 2026-12-30T07:40 today·player·issue, 퇴근길 18:00 market·alerts·report·top·player. player는 출근길 것을 `anchor`, 퇴근길 것을 `script`로, top은 `evening`으로 이름을 바꿔 둔다
- 자료: 운영의 12-30 공통 브리핑(briefing_insights·briefing_anchors·clusters·items·summaries·sources)·market_notes·report_outlooks를 읽기만 해 로컬 DB 데모(Free, 이름 '지민')에 넣고, 일정은 그날까지 나온 결과만 남긴다. 알림은 실제로 나간 제목. 찍기 전 pg_dump로 받아 두고 끝나면 되돌린다
- 언론사 사진은 쓰지 않는다(출근길은 사진 칸을 지나 '국내 증시 예상'부터, 이슈 화면은 작은 기사 사진을 감춤)
- 소개 페이지 사진(`components/landing/app-today·report·alerts·anchor·market.webp`)과 회사 사이트(`apps/company/img/maengo-today·report·market.webp`)도 같은 iOS 원본을 600×1301로 줄인 것
- iOS 1.4.6 빌드 23: pbxproj·`apps/mobile/package.json` → `npx cap sync ios` → archive(약 4분)·exportArchive(upload) → 빌드 목록에 뜨기까지 3분쯤 `[]`로 나온다 → 심사 메모(STORE.md) PATCH → `asc-submit.mjs 1.4.6 23`
