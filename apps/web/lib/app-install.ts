// 앱 설치 유도(2026-11-11). 웹으로 온 사람에게 앱이 확실히 나은 순간에만 앱을 권한다.
// - 휴대폰 웹의 로그인 전 화면 위 띠(components/app-install/AppBanner.tsx). iPhone 사파리는 애플 기본 배너(app/layout.tsx itunes)를 쓰고 띠는 숨긴다
// - PC 웹의 '휴대폰으로 받기' QR(소개 첫 화면, 로그인한 PC 왼쪽 메뉴). QR 그림은 public/qr/app-<자리>.svg(주소 /go/app?from=qr_<자리>)
// - 로그인한 휴대폰 웹: 알림을 켤 수 없을 때(설정 > 알림), 화면이 꺼져 브리핑 듣기가 멈췄을 때
// 누르면 /go/app?from=<자리>로 가고, 그 라우트가 기기를 보고 App Store·Play로 보낸다(app/go/app/route.ts).
// 2026-12-01 사용자 '모바일 웹에서 로그인한 경우 앱을 열어 주던가, 앱이 없으면 앱 다운로드 페이지로': 휴대폰에선 누르면 앱이 있으면 앱을 연다(openAppOrInstall).
// 휴대폰 웹에서 로그인하면 오늘 화면에서 '앱으로 보기'를 한 번 묻는다(lib/server/sign-in.ts landingPath → components/app-install/WebAppNudges.tsx)
// 서버·브라우저가 같이 쓴다(서버 전용 모듈을 import하지 않는다).
import { APP_SCHEME, appLinkPath, isAppUserAgent } from "./app-client";
import { withBase } from "./base-path";

export type MobileOs = "ios" | "android";

/** 휴대폰 운영체제(iPadOS는 맥으로 보여서 못 가른다). PC·모르면 null */
export function mobileOsOf(ua: string | null | undefined): MobileOs | null {
  if (!ua) return null;
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  return null;
}

/**
 * PC 브라우저인지(앱도 휴대폰도 아닌 것, iPad 사파리는 맥으로 보여서 여기 든다). proxy.ts·가입 마침이 같이 쓴다.
 * 2026-11-23 사용자: PC도 웹에서 가입(둘러보기·로그인·온보딩)하고, 가입을 마치면 앱 받기(/get-app)로 보낸다
 */
export function isPcBrowser(ua: string | null | undefined): boolean {
  return !isAppUserAgent(ua) && !mobileOsOf(ua);
}

/**
 * iPhone 사파리인지. 애플 기본 배너(apple-itunes-app)는 사파리에만 뜬다.
 * 카카오톡·네이버·인스타그램 안 브라우저와 iPhone의 Chrome·Firefox·Edge에는 안 떠서 직접 만든 띠를 보인다
 */
export function isIosSafari(ua: string): boolean {
  return mobileOsOf(ua) === "ios" && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|DaumApps|Whale/i.test(ua);
}

/**
 * 다른 앱 안에서 열린 브라우저인지(네이버·카카오톡·인스타그램·스레드(Barcelona)·페이스북·라인·다음, 안드로이드 웹뷰). 구글은 이런 곳의 로그인을 막을 수 있다
 * (disallowed_useragent) → 가입 페이지(/join)와 로그인 화면(/login)에서 안드로이드는 Chrome으로 열어 로그인하고, iPhone은 Apple 버튼을 먼저 둔다
 */
export function isInAppBrowser(ua: string | null | undefined): boolean {
  return !!ua && !isAppUserAgent(ua) && /NAVER\(inapp|KAKAOTALK|Instagram|Barcelona|FBAN|FBAV|\bLine\/|DaumApps|; wv\)/i.test(ua);
}

/** 안드로이드에서 이 주소를 Chrome으로 여는 intent 주소. Chrome이 없으면 그 자리에서 같은 주소를 연다. url은 https 전체 주소 */
export function chromeIntentHref(url: string): string {
  return `intent://${url.replace(/^https?:\/\//, "")}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

/** 앱을 권해도 되는 휴대폰 웹인지(앱 안·PC·홈 화면에 추가한 웹 앱은 아니다). 브라우저에서만 부른다 */
export function isMobileWeb(): boolean {
  const ua = navigator.userAgent;
  if (isAppUserAgent(ua) || !mobileOsOf(ua)) return false;
  return !window.matchMedia?.("(display-mode: standalone)").matches;
}

/** 휴대폰 웹 브라우저인지(서버에서 User-Agent로. 앱 안·PC는 아니다. 홈 화면에 추가한 웹 앱은 서버에선 못 가른다) */
export function isMobileWebUa(ua: string | null | undefined): boolean {
  return !isAppUserAgent(ua) && !!mobileOsOf(ua);
}

/** 휴대폰 웹에서 로그인한 뒤 오늘 화면에 붙이는 표시. 이게 있으면 '앱으로 보기'를 한 번 묻고 주소에서 지운다 */
export const LOGIN_APP_PROMPT = "app_prompt";

/** 안드로이드 앱 패키지(apps/mobile/android/app/build.gradle applicationId, 앱 딥링크 스킴과 같은 값) */
const ANDROID_PACKAGE = "kr.maengo.app";

/** 앱 딥링크로 열 수 있는 화면이면 그 주소, 아니면 오늘(kr.maengo.app://open/<화면>, app-client.ts appLinkPath) */
export function appScreenOf(pathname: string): string {
  return appLinkPath(`${APP_SCHEME}://open${pathname}`) ?? "/today";
}

/**
 * 안드로이드: 앱이 있으면 그 화면을 앱에서 열고, 없으면(또는 위젯 딥링크가 없는 1.3 전 앱이면) fallback(앱 받기 → Play)으로 가는 intent 주소.
 * Chrome·삼성 인터넷·카카오톡 안 브라우저가 알아듣는다. fallback은 http(s) 전체 주소여야 한다
 */
export function androidIntentHref(path: string, fallback: string): string {
  return `intent://open${path}#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/**
 * 휴대폰 웹의 '앱에서 열기'·'앱 받기' 버튼(브라우저에서만 부른다). 브라우저는 누르지 않으면 앱을 못 열게 막아서 늘 누를 때 부른다.
 * - 안드로이드: intent 주소 하나로, 앱이 있으면 그 화면을 앱에서, 없으면 Play
 * - iPhone: 앱을 연 적 있는 회원(installed)이면 앱 주소(kr.maengo.app://open/…)를 연다(사파리가 '맹고에서 열까요?'를 묻는다).
 *   아니면 App Store로(앱이 깔려 있으면 App Store가 '열기'를 보인다). 없는 앱 주소를 열면 사파리가 '주소가 유효하지 않음' 창을 띄우고,
 *   몇 초 뒤 스토어로 넘기는 방식은 '열까요?' 창이 떠 있는 동안에도 넘어가 버려서 쓰지 않는다
 * 앱으로 열면 true, 스토어로 보내면 false
 */
export function openAppOrInstall({ where, path, installed }: { where: string; path: string; installed: boolean }): boolean {
  const os = mobileOsOf(navigator.userAgent);
  const store = new URL(installHref(where), window.location.origin).href;
  if (os === "android") {
    window.location.href = androidIntentHref(path, store);
    return true;
  }
  if (os === "ios" && installed) {
    // 앱 주소(kr.maengo.app://…)라 앱 안 페이지 이동이 아니다
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `${APP_SCHEME}://open${path}`;
    return true;
  }
  // 앱 받기는 페이지가 아니라 스토어로 넘기는 라우트(app/go/app/route.ts)라 라우터 대신 주소로 간다
  window.location.href = store;
  return false;
}

/** 앱 받기 주소. where는 GA4 app_install_click의 where와 같은 값(어느 자리에서 눌렀는지) */
export function installHref(where: string): string {
  return withBase(`/go/app?from=${encodeURIComponent(where)}`);
}

/** 정한 스토어로 가는 앱 받기 주소(기기와 상관없이 그 스토어로, 자리는 <where>_<스토어>). 스토어로 바로 걸면 아무 데도 안 세어져서 이 주소를 쓴다(2026-12-09) */
export function storeHref(where: string, to: MobileOs): string {
  return withBase(`/go/app?from=${encodeURIComponent(`${where}_${to}`)}&to=${to}`);
}

/** 닫은 뒤 다시 안 보이는 기간 */
const HIDE_DAYS = 7;

/** 이 자리 안내를 닫았거나 보여 준 지 7일이 안 됐는지. 저장소가 막혀 있으면 늘 보인다 */
export function hiddenRecently(key: string): boolean {
  try {
    const at = Number(localStorage.getItem(key));
    return !!at && Date.now() - at < HIDE_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

export function hideFor7Days(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
}

// ---- 모든 앱 권유를 합친 횟수(2026-11-11 사용자: 자연스럽고 덜 귀찮게) ----
// 끼어드는 권유(로그인 전 띠, 듣기 멈춤, 다음 날 돌아왔을 때, 브리핑을 다 들었을 때)는 합쳐서 하루 한 번만 띄운다.
// 그중 두 번 닫으면 30일 동안 아무것도 띄우지 않는다. 늘 있는 자리(PC 왼쪽 QR, 설정의 한 줄, 리포트 맨 아래)는 세지 않는다.

const NUDGE_DAY_KEY = "maengo_app_nudge_day";
const NUDGE_CLOSED_KEY = "maengo_app_nudge_closed";
const REST_DAYS = 30;
const CLOSES_BEFORE_REST = 2;

const kstDay = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function closedRecord(): { n: number; at: number } {
  try {
    const [n, at] = (localStorage.getItem(NUDGE_CLOSED_KEY) ?? "").split("|").map(Number);
    return { n: n || 0, at: at || 0 };
  } catch {
    return { n: 0, at: 0 };
  }
}

/** 오늘 끼어드는 앱 권유를 띄워도 되는지(오늘 이미 띄웠거나, 두 번 닫고 30일이 안 지났으면 안 된다). 저장소가 막혀 있으면 된다 */
export function nudgeAllowed(): boolean {
  try {
    if (localStorage.getItem(NUDGE_DAY_KEY) === kstDay()) return false;
  } catch {
    return true;
  }
  const c = closedRecord();
  return !(c.n >= CLOSES_BEFORE_REST && Date.now() - c.at < REST_DAYS * 86_400_000);
}

/** 끼어드는 앱 권유를 띄웠다(오늘은 더 안 띄운다) */
export function markNudgeShown(): void {
  try {
    localStorage.setItem(NUDGE_DAY_KEY, kstDay());
  } catch {}
}

/** 앱 권유를 닫았다. 두 번째면 30일 쉰다(쉬고 나면 다시 0부터) */
export function markNudgeClosed(): void {
  const c = closedRecord();
  const rested = c.n >= CLOSES_BEFORE_REST && Date.now() - c.at >= REST_DAYS * 86_400_000;
  try {
    localStorage.setItem(NUDGE_CLOSED_KEY, `${rested ? 1 : c.n + 1}|${Date.now()}`);
  } catch {}
}

/** 앱으로 옮겨도 그대로라는 한 줄(옮길 때 다시 설정해야 한다는 걱정을 덜어 준다) */
export const SAME_ACCOUNT = "같은 구글·애플 계정으로 그대로 이어져요";
