# 맹고 사용 패턴 분석(GTM + GA4)

> 2026-10-11. 코드는 끝났고(이벤트가 `window.dataLayer`에 쌓인다), GTM 컨테이너 ID를 넣으면 GA4로 가기 시작한다.
> 2026-10-17 연결: GA4 측정 ID `G-5FYPYJMVQ1`(웹 스트림 https://watalabs.com), GTM 컨테이너 `GTM-MQ7KSJJK`(Vercel `NEXT_PUBLIC_GTM_ID`). `gtm-import.json`에 측정 ID를 넣어 둠(가져온 뒤 변수를 안 고쳐도 됨).
> 코드: `lib/analytics.ts`(track), `components/Analytics.tsx`(GTM 싣기, 운영 + `NEXT_PUBLIC_GTM_ID`일 때만), `components/AnalyticsSession.tsx`(사용자 ID·플랜·플랫폼).
> 2026-11-07: GTM 버전 3 게시(둘러보기 try_* 이벤트·값 items·heard·where·signed_in, 이 파일 병합 가져오기). GA4 맞춤 정의 16개 등록(이벤트 14: mode·category·kind·action·reason·topic·voice·provider·product·charged·items·heard·where·signed_in, 사용자 2: plan·platform). GA4 속성은 계정 '정민균'(352006364)의 '맹고(Maengo)'(559406417), GTM은 계정 '와타랩스'(6383117467) 컨테이너 267447389. 같은 GA 계정에 다른 속성(또닥 AI 등)이 있어 기본으로 그쪽이 열린다.
> 2026-11-07 밤: GTM 버전 4 '북마크 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `bookmark`, 값 `on`·`category`·`where`는 기존 변수·태그 매개변수). GA4 맞춤 정의 `on`(이벤트 범위, 켰는지: 북마크·알림 켜고 끄기) 등록 → 17개. 둘 다 전용 크롬 창(`~/.maengo/chrome-youtube`, 포트 9333)에 원격으로 붙어서 함.
> 2026-11-11: GTM 버전 5 '앱 받기·주간 리포트 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `app_install_click`·`report_open`·`report_make`. 리포트 이벤트는 11-10 코드에 넣고 GTM엔 빠져 있었다). 값 `where`·`kind`는 기존 태그 매개변수·맞춤 정의. 전용 크롬 창(포트 9333)으로 함.
> 2026-11-23: 코드에 `try_signup_prompt`(둘러보기 중간 가입 제안)를 넣고 이 파일·`gtm-import.json` 정규식에 더했다. **GTM에 다시 게시해야 GA4에 들어온다**(아직 안 함). 값 `action`·`provider`·`heard`·`items`는 기존 변수·태그 매개변수·맞춤 정의.
> 2026-11-22: GTM 버전 6 '별점 요청 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `review_ask`. 값 `count`는 기존 태그 매개변수). 작업공간 변경이 이 트리거 1건뿐인 걸 보고 게시했고, 공개 `gtm.js`의 정규식에서 확인. 전용 크롬 창(포트 9333)으로 함. GA4 맞춤 정의는 `count`를 등록하지 않았다(이벤트 횟수·플랫폼별은 그대로 보이고, `count`로 나눠 보려면 이벤트 범위로 등록).
> 2026-12-08 점검(GTM 버전 7 '이벤트 정리: 가입 완료·앵커 듣기·결제 진입' 게시, GA4 맞춤 정의 22개): ① 코드가 보내던 `tour_step`·`tour_end`·`premium_welcome`·`premium_tour`·`breaking_toggle`·`today_fill`·`today_more`가 GTM 트리거에 없어 GA4에 한 건도 안 갔고, 값 `place`·`how`·`from`·`trial`·`remaining`·`via`·`open`도 태그가 안 넘겼다 → 트리거·태그를 코드에 맞추고, 값 이름은 이미 받는 이름(`where`·`action`·`kind`·`count`)으로 바꿨다. `lib/__tests__/analytics.test.ts`가 코드와 `gtm-import.json`이 같은지 본다. ② GTM 데이터 영역 변수(버전 2)가 앞 이벤트 값을 기억해 값을 안 붙인 이벤트에 앞 값이 묻어 갔다(listen_start의 mode가 뒤 ask에 붙는 식, 실제 gtm.js로 확인) → `track()`이 이벤트마다 이벤트 값을 비운다(user_id·plan·platform은 그대로). ③ 11-29 온보딩을 없앤 뒤 가입 완료(`onboarding_complete`)가 안 잡혔다(네이버 가입 전환도) → `sign_up`·`login`. ④ 주 기능인 앵커 브리핑 듣기가 안 잡혔다 → `listen_start`·`listen_complete` mode `anchor`·`anchor_preview`, 딥리서치 `deep`. ⑤ 새로 센다: `player_tab`·`issue_open`·`stamp`·`push_time`·`booster`·`upsell_click`(결제 페이지로 간 자리, 링크마다 `?from=`). 없어진 `onboarding_complete`·`more_receive`·`try_*`는 뺐다. GA4 맞춤 정의에 `count`·`step`·`via`·`slot`·`time`을 더하고 `where`·`mode` 설명을 지금 뜻으로 고쳤다. **남은 일**: 배포 뒤 `sign_up`이 들어오면 GA4 관리 > 이벤트에서 별표(주요 이벤트). GA4는 받은 적 없는 이벤트를 주요 이벤트로 미리 못 만든다.
> 2026-12-12: GTM 버전 8 '앱을 열 때 듣기 권유 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `listen_offer`, 병합 가져오기 미리보기 '트리거 1 수정됨'만 확인하고 게시, 공개 `gtm.js` 정규식에서 확인). 값 `action`·`kind`·`slot`·`where`는 기존 태그 매개변수·맞춤 정의라 GA4는 바꾸지 않았다. 전용 크롬 창(포트 9333)으로 함.
> 2026-12-12: GTM 버전 9 '오늘 소식 목록 노출 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `news_view`, 병합 가져오기 미리보기 '트리거 1 수정됨'만 확인하고 게시). 값 `slot`·`count`는 기존 태그 매개변수라 GA4는 바꾸지 않았다. 같은 날 `item_open`의 `where`(듣기에서 넘어온 글)·`listen_start` mode `item_next`도 기존 매개변수로 간다. 전용 크롬 창(포트 9333)으로 함.
> 2026-12-17: GTM 버전 10 '앱 알림 권유 띠 이벤트' 게시(트리거 '맹고 이벤트' 정규식에 `push_offer`, 병합 가져오기 미리보기 '트리거 1 수정됨'만 확인하고 게시). 값 `action`·`kind`·`reason`·`via`는 기존 태그 매개변수·맞춤 정의라 GA4는 바꾸지 않았다. 같은 날 `tour_step`의 알림 묻기 `push_fail`에 `reason`, 첫 카드 '지금 들어 보기'는 `action` `listen`. 전용 크롬 창(포트 9333)으로 함.
> 2026-12-26: GTM 버전 12 게시(버전 이름은 비어 있음, 트리거 '맹고 이벤트' 정규식에 `update_news`만 더함, 공개 `gtm.js`에서 확인). 앞선 버전 11은 같은 날 `report_day`·`report_paths`·`report_news`·`coupon_redeem`. GA4 '주요 이벤트'에 `sign_up`을 켰다(그전엔 11-29에 없앤 `onboarding_complete`·`try_start`와 `purchase_complete`뿐이라 채널별 성과가 0이었다). 옛 둘은 끄면 연결된 데이터가 사라진다는 경고가 떠서 그대로 둠(더 들어오지 않는다). 12-09~12-25 `sign_up` 21건 = 운영 DB 가입 21명.
> 개인정보: 이름·이메일·직접 적은 관심사는 보내지 않는다. 사용자 ID는 회원 id의 SHA-256 앞 24자리. 처리방침에 Google 애널리틱스를 넣었다(2026-10-11).

## 처음 설정(2026-10~11 끝남)

1. **GA4 속성**: 계정 '정민균'(352006364)의 '맹고(Maengo)'(559406417), 웹 스트림 `https://watalabs.com`, 측정 ID `G-5FYPYJMVQ1`. 데이터 보관 14개월(처리방침과 같게)
2. **GTM 컨테이너**: 계정 '와타랩스'(6383117467) 컨테이너 `GTM-MQ7KSJJK`(267447389), Vercel 환경 변수 `NEXT_PUBLIC_GTM_ID`
3. **GTM 안 설정**: [`gtm-import.json`](gtm-import.json)을 관리 → 컨테이너 가져오기로 넣는다. **반드시 '병합' + '충돌하는 태그, 트리거 및 변수를 덮어씁니다'**(기본값 '덮어쓰기'는 기본 제공 변수 Page Path 등을 지운다). 미리보기에 '삭제됨'이 없는지 보고 작업공간에 추가 → 제출 → 게시. 게시되면 공개 `https://www.googletagmanager.com/gtm.js?id=GTM-MQ7KSJJK`의 정규식에서 확인한다
4. **GA4 맞춤 정의**(관리 → 맞춤 정의, 22개): 이벤트 범위 `mode`·`category`·`kind`·`action`·`reason`·`topic`·`voice`·`provider`·`product`·`where`·`on`·`count`·`step`·`via`·`slot`·`time`(+ 예전 둘러보기 `charged`·`items`·`heard`·`signed_in`, 지금은 안 옴), 사용자 범위 `plan`·`platform`

콘솔 작업은 전용 크롬 창(`~/.maengo/chrome-youtube`, 포트 9333)에서 DevTools 프로토콜로 한다(playwright connectOverCDP는 안 붙는다).

## 태그 설정(GTM, `gtm-import.json`에 든 것)

- **변수**: 상수 `GA4 측정 ID`(`G-…`), 데이터 영역 변수(버전 2) `dlv - 이름`: `user_id`·`plan`·`platform`과 이벤트 값 `provider`·`mode`·`count`·`category`·`kind`·`today`·`reason`·`action`·`group`·`picks`·`topic`·`on`·`voice`·`product`·`where`·`step`·`via`·`slot`·`time`
- **Google 태그**: 태그 ID `{{GA4 측정 ID}}`, 트리거 'Initialization - All Pages'. 페이지 이동은 GA4 향상된 측정의 '브라우저 기록 이벤트 기반 페이지 변경'(기본 켜짐)이 잡는다
- **GA4 이벤트 태그 하나**: 측정 ID `{{GA4 측정 ID}}`, 이벤트 이름 `{{Event}}`
  - 이벤트 매개변수: `user_id`와 위 이벤트 값 모두 ← 같은 이름의 변수
  - 사용자 속성: `plan` ← `{{dlv - plan}}`, `platform` ← `{{dlv - platform}}`
  - 트리거 '맹고 이벤트': 맞춤 이벤트, 이벤트 이름 정규식 일치
    `^(identify|login_start|sign_up|login|today_build|today_fill|today_more|item_open|source_open|listen_start|listen_complete|player_tab|script_tab_open|feedback|topic_edit|link_edit|notify_toggle|breaking_toggle|push_time|push_open|widget_open|review_ask|voice_change|share|bookmark|ask|issue_open|stamp|booster|upsell_click|purchase_start|purchase_complete|premium_welcome|premium_tour|tour_step|tour_end|report_open|report_make|report_day|report_paths|report_news|app_install_click|listen_offer|news_view|push_offer|coupon_redeem|update_news)$`
- **이벤트·값을 새로 넣으면**: `lib/analytics.ts`의 `ANALYTICS_EVENTS`·`EVENT_PARAMS`, 이 문서, `gtm-import.json`(정규식·변수·태그 매개변수)을 같이 고치고(`pnpm test`의 analytics 테스트가 코드와 `gtm-import.json`이 같은지 본다) GTM에 병합 가져오기 → 게시, 새 값은 GA4 맞춤 정의에도 넣는다. `EVENT_PARAMS`에 없는 값 이름은 타입 오류가 난다(GA4로 안 가는 값을 못 보내게)
- `track()`은 이벤트마다 이벤트 값을 모두 비우고(`undefined`) 이번 값만 넣는다. GTM 데이터 영역 변수가 앞 값을 기억해서다. `user_id`·`plan`·`platform`은 비우지 않아 뒤 이벤트에도 실린다

## 이벤트

| 이벤트 | 언제 | 값 |
| --- | --- | --- |
| `identify` | 로그인한 화면을 열 때 | `user_id`(해시), `plan`(free·plus), `platform`(web·ios·android) |
| `login_start` | 구글·애플 로그인 버튼 | `provider`, `kind`(로그인 화면에 나온 앵커 사진 `female`·`male`, 열 때마다 둘 중 무작위, 2026-12-06) |
| `sign_up` | 처음 가입한 로그인이 끝남(2026-12-08). 서버(`lib/server/sign-in.ts`)가 쿠키 `maengo_auth_event`를 남기고 다음에 연 화면(`components/SignInEvent.tsx`)이 읽어 보낸다. PC 첫 가입은 앱 받기 화면에서. 네이버 검색광고 가입 전환(`sign_up`)도 이것 | `provider`(google·apple) |
| `login` | 가입했던 사람의 로그인이 끝남(같은 방식) | `provider` |
| `today_build` | '오늘 맹고 받기' | `reason`(first·waiting·exhausted·none) |
| `today_fill` · `today_more` | '남은 소식 n개 받기'(2026-12-12 버튼을 없애 더는 안 보낸다)·'소식 더 보기' | `count`(남은 소식 수) |
| `item_open` | 글 상세를 열 때 | `category`, `kind`(article·video), `today`(오늘 피드인지), `where`(2026-12-12부터 듣기에서 넘어온 글만: `anchor_script` 앵커 원고 문단 아래 기사·`script` 소식 원고 끝 '전체 기사 읽기'·`just_heard` 다 들은 자리의 '방금 들은 소식'·`head` 퇴근길 남색 머리 안 기사 두 줄, 나머지는 비어 있음) |
| `source_open` | 원문 링크 | `category`, `kind` |
| `listen_start` | 듣기 시작(쉬다가 다시 누른 것은 빼고, 처음이나 다 들은 뒤만) | `mode`: `anchor`(앵커 브리핑, Premium)·`anchor_preview`(Free 앵커 앞부분)·`today`(오늘 소식)·`today_from`(고른 소식부터)·`today_one`·`playlist`(`count` 소식 수)·`item`(글 화면 듣기)·`item_next`(글 화면 듣기를 다 듣고 다음 글로 저절로 이어 들음, 2026-12-12)·`deep`(리포트 딥리서치)·`urgent`(1분 긴급 브리핑, Premium)·`urgent_preview`(Free 앞부분, 2026-12-09)·`sample`(로그인 화면 앵커 샘플, `where` login·`voice` f·m, 2026-12-12), 앵커는 `slot`(am·pm)·`where`(어디서 눌렀나: `open_offer` 앱을 열 때 듣기 권유·`bar` 아래 고정 막대의 앵커 재생 버튼(2026-12-19 시안 A2, 같은 날 이슈 분석 옆 `issue_button`은 없앰)·`feature_tour` 기능 안내 '지금 들어 보기', 2026-12-12) |
| `listen_complete` | 끝까지 들음 | `mode`(anchor·anchor_preview·today·playlist·item·deep·urgent·urgent_preview), 앵커는 `slot` |
| `player_tab` | 플레이어 창 맨 위 탭을 바꿈(누르거나 밀어서, 2026-12-08) | `kind`(anchor·today) |
| `script_tab_open` | 듣기 창 '대본' 탭, 1분 긴급 브리핑 원고 시트(2026-12-11, 토스트 글자 누름) | `mode`(today·playlist·urgent·urgent_preview) |
| `feedback` | 좋아요·싫어요 | `kind`(more·skip·clear) |
| `topic_edit` | 관심사 고치기 | `action`(group·add·remove·text·rename), `group`, `picks`, `topic`(직접 적은 건 custom) |
| `link_edit` | 내 관심 링크 넣기·빼기(2026-12-08부터 화면에서 뺌) | `action`(add·remove·fail), `reason` |
| `notify_toggle` | 알림 켜고 끄기 | `on`, `where`(settings·feature_tour·after_listen·today_offer·today_offer_device·today_offer_again), `via`(settings: 휴대폰 설정 화면에서 켜고 돌아옴) |
| `breaking_toggle` | 장중 급변 알림 켜고 끄기(Premium). 2026-12-12 설정과 오늘 화면 권유를 없애 더 보내지 않음(1분 긴급 브리핑은 앱 알림을 켠 모두에게) | `on`, `where`(settings·today_offer) |
| `push_time` | 알림 시각을 바꿔 저장(2026-12-08) | `slot`(am·pm), `time`(HH:MM) |
| `push_open` | 알림을 눌러 들어옴(`?from=push`) | — |
| `widget_open` | 홈 화면 위젯을 눌러 들어옴(`?from=widget`, 앱 1.3부터) | — |
| `review_ask` | 앱이 스토어 별점 창을 부탁한 순간(앱 1.3부터, `lib/native/review.ts`). 서로 다른 2일 이상 오늘 소식을 다 본 사람에게 120일에 한 번. 창이 실제로 떴는지·별점은 모른다 | `count`(오늘 소식을 다 본 날 수) |
| `voice_change` | 목소리 바꾸기 | `voice`(f·m) |
| `share` | 공유 | `category`, `action`(shared·copy_link: 글, app·app_copy: 설정 '앱 공유하기'), `where`(header·body·settings) |
| `bookmark` | 북마크 켜고 끄기 | `on`, `category`, `where`(today·library·header·body) |
| `ask` | 맹고 AI | `category`(이슈 분석 창은 insight), `action`(open·voice·answered·limit·error) |
| `issue_open` | 이슈 분석 창을 열 때마다(2026-12-08) | `kind`(core·next 탭), `count`(몇 번째 이슈), `where`(tour: 기능 안내·혜택 보기가 연 것) |
| `stamp` | 출퇴근 도장이 뜸(2026-12-08) | `slot`, `count`(도장 찍은 날 수), `kind`(등급), `action`(stamp·tier_up) |
| `booster` | 핫부스터 팝업(앱, 2026-12-08) | `action`(show·click·close·skip), `reason`(listen·premium_visit·report·trial_ended·revisit·urgent 1분 긴급 브리핑 앞부분을 다 들음·market 증시에서 가려진 지난 날 분석을 두 번째 엶·anchor 퇴근길 앵커 미리 듣기 끝에 두 번째 옴, 2026-12-26), skip일 때 `kind`(store_error 스토어를 못 불러옴·no_product 핫부스터 상품 없음, 앱 실행마다 한 번, 2026-12-09) |
| `upsell_click` | 회원 화면에서 결제 페이지(/premium)로 가는 링크를 누름(2026-12-08, `components/AnalyticsSession.tsx`가 모든 링크를 본다) | `where`: 링크의 `?from=`(anchor·urgent·booster·listen_limit·plus_lock·player_locked·issue_listen·issue_briefing·report_tab·report_end·report_teaser·report_free·report_deep·deep_listen·watch_follow·result_follow·result_locked(흐린 결과, 2026-12-09)·archive·library_pick·playlist·article_listen·ask_limit·empty_replay·keyword_add·keyword_restore·breaking·settings·account_menu·signup_gift), 없으면 화면 이름(today·report…). 결제 페이지 조회(page_view)의 주소에도 같은 `from`이 남는다 |
| `purchase_start` | 결제 시작(앱) | `product`(스토어 상품 ID) |
| `purchase_complete` | 결제 끝남 | `product` |
| `premium_welcome` | Premium 고마워요 화면이 뜸 | `kind`(trial·paid) |
| `premium_tour` | Premium 혜택 보기 단계에 들어섬 | `step`(1 리포트·2 이슈 분석·3 브리핑 듣기·done), `where`(welcome·settings) |
| `tour_step` | 가입 직후 기능 안내 단계를 보임(2026-12-06). 같은 이벤트에 `action`이 붙으면 그 단계에서 누른 것: 알림 묻기 `push_on`·`push_later`·`push_fail`(2026-12-10), 첫 카드 '지금 들어 보기' `listen`(2026-12-17, 다 듣거나 멈추면 다음 단계부터 잇는다). 알림 묻기는 들은 사람은 2단계, 안 들은 사람은 맨 끝 4단계(2026-12-26) | `step`, `action`, `reason`(push_fail일 때 denied·failed·update·unsupported·save, 2026-12-17), `via`(`listen`: '지금 들어 보기'로 듣고 나서 알림 묻기에 답함, 2026-12-19). 같은 때 DB `tour_logs`에도 회원마다 한 줄(시작·기기·카드 수·가장 멀리 본 카드·들어 보기·알림 답·끝낸 방법, 처음 본 안내만, 14일 보관, app/api/tour) |
| `tour_end` | 기능 안내가 끝남 | `step`, `action`(done·skip·push_on·push_later·push_fail) |
| `report_open` | 리포트를 열 때(리포트마다 한 번) | `kind`(week·month) |
| `report_make` | 리포트 '지금 만들기' | `kind` |
| `report_day` | 이번 주 리포트에서 날짜를 바꿨을 때(`components/report/ahead/AheadDays.tsx`, 2026-12-26). GTM 다시 게시해야 GA4로 간다 | `kind`(tap·swipe), `step`(몇째 날) |
| `report_paths` | '결과에 따라' 칸이 반 넘게 1초 넘게 보였을 때, 일정마다 한 번(2026-12-26) | `kind`(full Premium·locked Free), `step`(몇째 일정) |
| `report_news` | 일정의 관련 기사를 눌렀을 때(2026-12-26) | `kind`(result 결과 기사 원문·news 맹고 소식) |
| `listen_offer` | 앱을 열 때 오늘 화면 플레이어 줄이 "…앵커가 읽어 드릴까요?"를 묻는 것(`components/listen/ListenOffer.tsx`, 2026-12-12). 그 브리핑에 한 번, 3초 넘게 보였을 때 show | `action`(show·accept '네, 들을게요'·dismiss '괜찮아요'·idle 15초 손대지 않아 닫힘), `kind`(new 처음 듣기·resume 이어 듣기), `slot`(am·pm) |
| `push_offer` | 앱 알림 권유 띠(오늘 화면 위, `components/app/AppPushOffer.tsx`, 2026-12-17 개선 점검: 켰을 때만 `notify_toggle`이 남아 iPhone 알림 켬이 어디서 새는지 몰랐다). 기능 안내의 알림 묻기는 `tour_step`(action push_on·push_later·push_fail, push_fail에 `reason`) | `action`(show 가려지지 않고 3초 보임·dismiss ✕·accept '네, 받을게요'·on 켜짐·denied 휴대폰이 거절·fail 그 밖), `kind`(first 처음·again 다시 묻기·listen 들은 직후·device 계정은 켰는데 이 휴대폰만 빠짐), `reason`(fail일 때 failed·update·unsupported, 서버 저장 실패는 save) 2026-12-26부터 듣고 난 뒤 권유(kind listen)는 소식 둘을 읽고 오늘 화면에 돌아온 때도 포함하고, 7일마다 네 번까지 다시 묻는다 |
| `update_news` | 기존 회원에게 한 번 뜨는 '업데이트 소식' 팝업(2026-12-26, `components/app/UpdateNews.tsx`). 본 사람 수는 DB `update_notices` | `action`(show 뜸·open 증시로 가는 버튼·close 확인·바깥·Esc) |
| `news_view` | 오늘 화면 '오늘 소식' 목록 첫 줄이 반 넘게 화면에 들어왔을 때(`components/today/TodayList.tsx`, 2026-12-12 듣기·읽기 점검: 목록이 첫 화면에서 두 화면쯤 아래라 본 사람 중 몇이 글을 여는지 몰랐다). 그 브리핑에 한 번(화면을 열 때마다). 목록을 본 사람 대비 `item_open` | `slot`(am·pm), `count`(그 목록 소식 수) |
| `app_install_click` | 웹에서 앱 받기·앱으로 보기를 누를 때(`lib/app-install.ts`). PC QR·소개 첫 화면 스토어 버튼·커뮤니티 글에 바로 건 앱 받기는 GA4를 거치지 않아 운영 DB `app_link_clicks`(2026-12-09, 출처·자리·기기, iPhone 포함)와 Play 획득 보고서로 센다 | `where`(banner_*·push_settings·listen_stopped·return_next_day·after_listen·report_end 등), `kind`(휴대폰에서: app 앱을 엶·store 스토어로) |
| `coupon_redeem` | 결제 페이지에서 할인 코드를 적용했을 때(2026-12-03 만들고 보류, 2026-12-19 살림, `components/coupon/PromoCodeForm.tsx`) | `via`(code), `kind`(first_month_half·first_month_free), `action`(first 첫 결제에 씀·extend 구독 중이라 다음 결제일을 미룸) |

없어진 이벤트(예전 데이터에만): `onboarding_complete`(2026-11-29 온보딩 없앰), `more_receive`(11-12 맹고 재화 없앰), 둘러보기 `try_start`·`try_complete`·`try_trial_click`·`try_ask`·`try_signup_prompt`(11-29 없앰).

## 볼 것(GA4 탐색, 단계별 숫자는 한국만: 미국은 앱 심사·점검 기기)

- 가입: `login_start` → `sign_up`(provider별) → 첫 `listen_start`
- 출퇴근 듣기: `listen_start`·`listen_complete`의 `mode`(anchor·anchor_preview·today) × `slot`, `push_open` → `listen_start`, `player_tab`(Free가 앵커 탭을 여는지)
- 결제 길: `upsell_click`의 `where` → 결제 페이지 page_view → `purchase_start` → `purchase_complete`, 핫부스터는 `booster` show → click → `purchase_complete`
- 습관: `stamp`의 `count`·`action`(tier_up), 코호트(가입 주별 1·7일 재방문)
- 기능 안내: `tour_step` 단계별 이탈, `tour_end`의 `action`
- 알림: `notify_toggle`(`where`·`via`), `push_time`의 `slot`·`time`
- 이슈 분석·리포트: `issue_open`(`where` tour 빼고), `ask`, `report_open`, `listen_start` mode=deep
- 플랫폼별(web·ios·android)·플랜별(free·plus) 차이는 사용자 속성으로
