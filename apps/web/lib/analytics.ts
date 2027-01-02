// 사용 패턴 분석(TODO.md 2번). 이벤트는 window.dataLayer에 쌓고, GTM(NEXT_PUBLIC_GTM_ID)이 GA4로 보낸다.
// GTM이 없으면(로컬·ID를 넣기 전) 쌓이기만 하고 아무 데도 가지 않는다. 이름·이메일·직접 적은 관심사 같은 개인정보는 넣지 않는다.
// 이벤트와 값의 뜻은 ANALYTICS.md에 있다(GTM에서 같은 이름으로 받는다).

// 이벤트를 새로 넣거나 이름을 바꾸면 이 목록, ANALYTICS.md, 저장소 맨 위 gtm-import.json의 트리거 정규식을 같이 고치고 GTM에 다시 게시한다(lib/__tests__/analytics.test.ts가 맞는지 본다).
// GTM 트리거 정규식에 없는 이벤트는 dataLayer에만 쌓이고 GA4로 가지 않는다(2026-12-08 점검: tour_step·tour_end·premium_*·breaking_toggle·today_fill이 그랬다)
export const ANALYTICS_EVENTS = [
  "identify",
  "login_start",
  // 로그인이 끝났을 때(서버가 남긴 쿠키를 처음 연 화면이 읽는다, components/SignInEvent.tsx). 2026-11-29 온보딩을 없앤 뒤 가입 완료(onboarding_complete)가 안 잡혀 2026-12-08 더함
  "sign_up",
  "login",
  "today_build",
  "today_fill",
  "today_more",
  "item_open",
  "source_open",
  "listen_start",
  "listen_complete",
  "player_tab",
  "script_tab_open",
  "feedback",
  "topic_edit",
  "link_edit",
  "notify_toggle",
  // 2026-12-12 장중 급변 알림 설정을 없애 더 보내지 않는다(GTM 트리거·gtm-import.json엔 남아 있어 같이 둔다)
  "breaking_toggle",
  "push_time",
  "push_open",
  "widget_open",
  "review_ask",
  "voice_change",
  "share",
  "bookmark",
  "ask",
  "issue_open",
  // 2026-12-25 출석 도장을 없애 더 보내지 않는다(GTM 트리거·gtm-import.json엔 남아 있어 같이 둔다)
  "stamp",
  "booster",
  "upsell_click",
  "purchase_start",
  "purchase_complete",
  "premium_welcome",
  "premium_tour",
  // 처음 온 회원 기능 안내(components/today/FeatureTour.tsx, 2026-12-06): 단계를 보였을 때(step), 끝났을 때(step·action: done·skip).
  // 2026-12-10 알림 묻기가 2단계로 당겨져 끝이 아니게 됐다: 그 답은 tour_step(step·action: push_on·push_later·push_fail), skip은 '바로 써 보기'. 12-09까지 tour_end의 push_*는 끝(6단계)에서 답한 것
  "tour_step",
  "tour_end",
  "report_open",
  "report_make",
  // 이번 주 리포트 안(components/report/ahead/AheadDays.tsx, 2026-12-26 리포트 점검: 어디까지 읽는지 몰랐다).
  // report_day 날짜를 바꿈(kind tap·swipe, step 몇째 날), report_paths '결과에 따라'가 1초 넘게 보임(일정마다 한 번, kind premium·free(2027-01-02부터 Free도 전부 보인다), step 몇째 일정), report_news 관련 기사를 누름(kind result·news)
  "report_day",
  "report_paths",
  "report_news",
  "app_install_click",
  // 앱을 열 때 플레이어 줄의 듣기 권유(components/listen/ListenOffer.tsx, 2026-12-12): action show·accept·dismiss·idle, kind new·resume, slot
  "listen_offer",
  // 오늘 화면 '오늘 소식' 목록이 화면에 들어왔을 때(components/today/TodayList.tsx, 2026-12-12 듣기·읽기 점검: 목록이 두 화면쯤 아래라 본 사람 중 몇이 여는지 몰랐다).
  // 그 브리핑에 한 번(화면을 열 때마다), count 그 목록 소식 수, slot
  "news_view",
  // 앱 알림 권유 띠(components/app/AppPushOffer.tsx, 2026-12-17 개선 점검: 켰을 때만 notify_toggle이 남아 iPhone 알림 켬 1/14가 '못 봄·넘김·휴대폰 거절' 중 어디서 새는지 몰랐다).
  // action show(가려지지 않고 3초 보임)·dismiss(✕)·accept('네, 알려주세요')·on(켜짐)·denied(휴대폰이 거절)·fail(그 밖, reason), kind first·again·listen(들은 직후)·device(이 휴대폰만 빠짐)
  "push_offer",
  // 결제 페이지 할인 코드 적용(components/coupon/PromoCodeForm.tsx, 2026-12-03 만들고 보류, 2026-12-19 살림): via code, kind 혜택, action first·extend
  "coupon_redeem",
  // 기존 회원에게 한 번 뜨는 '업데이트 소식' 팝업(components/app/UpdateNews.tsx, 2026-12-26): action show·open(증시로 가는 버튼)·close(확인·바깥·Esc). 본 사람 수는 DB update_notices
  "update_news",
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/**
 * 이벤트에 붙이는 값 이름. GTM이 같은 이름의 데이터 영역 변수(dlv - 이름)로 받아 GA4 이벤트 매개변수로 넘기는 것만 쓴다.
 * 여기 없는 이름은 GA4로 가지 않아서(2026-12-08 점검: place·how·from·trial·remaining·via·open이 그랬다) 타입으로 막는다.
 * 새 이름은 gtm-import.json(변수·태그 매개변수)과 GA4 맞춤 정의에도 넣는다
 */
export const EVENT_PARAMS = [
  "provider",
  "mode",
  "count",
  "category",
  "kind",
  "today",
  "reason",
  "action",
  "group",
  "picks",
  "topic",
  "on",
  "voice",
  "product",
  "where",
  "step",
  "via",
  "slot",
  "time",
] as const;
/** 사용자에 붙는 값(identify가 한 번 넣고, 그 뒤 이벤트에도 그대로 실린다) */
type SessionParam = "user_id" | "plan" | "platform";
type Params = Partial<Record<(typeof EVENT_PARAMS)[number] | SessionParam, string | number | boolean | null | undefined>>;

/**
 * GTM 데이터 영역 변수(버전 2)는 앞서 넣은 값을 기억해서, 값을 안 붙인 이벤트에도 앞 이벤트 값이 실린다(listen_start의 mode가 뒤의 ask에 붙는 식).
 * 그래서 이벤트마다 이벤트 값을 모두 비운 뒤 이번 값만 넣는다. 사용자 값(user_id·plan·platform)은 비우지 않는다
 */
const CLEARED: Record<string, undefined> = Object.fromEntries(EVENT_PARAMS.map((k) => [k, undefined]));

/** GA4 맹고 속성의 측정 ID(GTM 안에 있는 것과 같다). window['ga-disable-<ID>']로 이 기기에서 보내기를 멈출 때 쓴다 */
export const GA4_MEASUREMENT_ID = "G-5FYPYJMVQ1";
/** 운영 주소. 이 밖(로컬·Vercel 미리보기)에서는 GTM을 싣지 않는다(components/Analytics.tsx) */
export const LIVE_HOSTS = ["watalabs.com", "www.watalabs.com"];
/** 내부 기기 표시(localStorage). 내부 계정으로 로그인하거나 ?internal=1로 열면 '1' */
export const INTERNAL_DEVICE_KEY = "maengo_internal";

/** 이 기기를 내부 기기로 표시하고 지금부터 GA4로 보내지 않는다(내부 계정으로 로그인했을 때, components/AnalyticsSession.tsx) */
export function markInternalDevice(): void {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, unknown>)[`ga-disable-${GA4_MEASUREMENT_ID}`] = true;
  try {
    localStorage.setItem(INTERNAL_DEVICE_KEY, "1");
  } catch {}
}

/**
 * 글을 어디서 열었는지(item_open의 where). 글 화면이 열리며 한 번 읽고 지운다(components/article/ArticleView.tsx).
 * 2026-12-12 듣기·읽기 점검 '듣기에서 기사로 가는 다리': 앵커 원고(anchor_script)·소식 원고(script)·다 들은 자리(just_heard)에서 연 글을 센다. 퇴근길 머리 안 기사 두 줄(head, 9안)도
 */
const OPEN_FROM_KEY = "maengo_open_from";
export function noteOpenFrom(where: string): void {
  try {
    sessionStorage.setItem(OPEN_FROM_KEY, where);
  } catch {}
}
export function takeOpenFrom(): string | undefined {
  try {
    const v = sessionStorage.getItem(OPEN_FROM_KEY);
    if (v) sessionStorage.removeItem(OPEN_FROM_KEY);
    return v ?? undefined;
  } catch {
    return undefined;
  }
}

/** 네이버 검색광고 전환으로도 보내는 이벤트(components/NaverAnalytics.tsx가 공통 스크립트를 실었을 때만 간다). 가입 완료는 2026-12-08부터 sign_up(그전 onboarding_complete) */
const NAVER_CONVERSIONS: Partial<Record<AnalyticsEvent, string>> = { sign_up: "sign_up" };

type NaverWcs = { trans?: (conv: { type: string }) => void };

export function track(event: AnalyticsEvent, params: Params = {}): void {
  if (typeof window === "undefined") return;
  const w = window as Window & { dataLayer?: unknown[] };
  (w.dataLayer ??= []).push({ ...CLEARED, event, ...params });
  const naver = NAVER_CONVERSIONS[event];
  if (naver) sendNaverConversion(naver);
}

/** 네이버 전환을 보낸다. 가입 완료는 화면을 열자마자 나서 공통 스크립트(afterInteractive)가 아직 없을 수 있어 잠시(10초까지) 기다린다 */
function sendNaverConversion(type: string, tries = 20): void {
  const wcs = (window as Window & { wcs?: NaverWcs }).wcs;
  if (wcs?.trans) {
    try {
      wcs.trans({ type });
    } catch {}
    return;
  }
  if (tries > 0) window.setTimeout(() => sendNaverConversion(type, tries - 1), 500);
}

/**
 * 로그인이 끝났음을 화면에 알리는 쿠키(lib/server/sign-in.ts afterSignIn이 넣고 components/SignInEvent.tsx가 읽고 지운다).
 * 값은 "sign_up:google"처럼 이벤트와 로그인 수단. 로그인은 서버에서 끝나 브라우저가 알 길이 이것뿐이다
 */
export const AUTH_EVENT_COOKIE = "maengo_auth_event";

/** 회원 화면 이름(주소 첫 마디: today·report·article·settings…, 첫 화면은 home). 결제 페이지로 간 자리를 셀 때 쓴다 */
export function screenOf(path: string): string {
  return path.split("/").find(Boolean) ?? "home";
}

/** web · ios · android(앱은 User-Agent 끝의 "MaengoApp/<버전> (ios|android)") */
export function platformOf(ua: string): "web" | "ios" | "android" {
  const m = /MaengoApp\/[^ ]+ \((ios|android)\)/.exec(ua);
  return (m?.[1] as "ios" | "android" | undefined) ?? "web";
}
