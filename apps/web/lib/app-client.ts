// 맹고 앱(Capacitor 웹뷰)에서 온 요청인지. 앱은 User-Agent 끝에 "MaengoApp/<버전> (ios|android)"를 붙인다
// (apps/mobile/capacitor.config.ts). proxy.ts와 브라우저 코드가 같이 쓰므로 서버 전용 모듈을 import하지 않는다.
// 브라우저 코드에서 플러그인을 부를 때는 이것으로 거른 뒤 Capacitor.isNativePlatform()으로 한 번 더 본다.

export const APP_UA_MARK = "MaengoApp/";

export function isAppUserAgent(ua: string | null | undefined): boolean {
  return !!ua && ua.includes(APP_UA_MARK);
}

/** "… MaengoApp/1.2.0 (android)" → { version: "1.2.0", platform: "android" }. 앱이 아니면 null */
export function appInfoOf(ua: string | null | undefined): { version: string; platform: "ios" | "android" } | null {
  const m = ua?.match(/MaengoApp\/([\d.]+) \((ios|android)\)/);
  return m ? { version: m[1]!, platform: m[2] as "ios" | "android" } : null;
}

/** a가 b보다 새 버전인지("1.4.1" > "1.4.0", "1.10.0" > "1.9.9"). 숫자가 아니면 false */
export function isNewerVersion(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = a?.split(".").map(Number);
  const pb = b?.split(".").map(Number);
  if (!pa || !pb || pa.some(Number.isNaN) || pb.some(Number.isNaN)) return false;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

/** 문의 메일에 적을 기기(예: "Android 16 · Pixel 8", "iPhone · iOS 26.3"). 모르면 "알 수 없음" */
export function deviceOf(ua: string | null | undefined): string {
  if (!ua) return "알 수 없음";
  // "(Linux; Android 16; Pixel 8 Build/…; wv)": Android 다음 칸이 기종(줄인 UA는 "K"라 뺀다)
  const parts = (ua.match(/\(([^)]*)\)/)?.[1] ?? "").split(";").map((p) => p.trim());
  const at = parts.findIndex((p) => /^Android [\d.]+$/.test(p));
  if (at >= 0) {
    const model = parts[at + 1]?.replace(/ Build\/.*$/, "");
    return model && model !== "K" && model !== "wv" ? `${parts[at]} · ${model}` : parts[at]!;
  }
  const ios = ua.match(/(iPhone|iPad)[^)]*? OS ([\d_]+)/);
  if (ios) return `${ios[1]} · iOS ${ios[2]!.replace(/_/g, ".")}`;
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "알 수 없음";
}

/** 앱이 알림 받을 기기로 등록한 FCM 토큰(lib/native/push.ts). 있으면 이 앱 기기는 알림을 받는다 */
export const APP_PUSH_TOKEN_KEY = "maengo_app_push_token";

/** 이 앱 기기가 알림 받을 기기로 등록돼 있는지(앱 안에서만 의미가 있다) */
export function appPushRegisteredHere(): boolean {
  try {
    return !!localStorage.getItem(APP_PUSH_TOKEN_KEY);
  } catch {
    return false;
  }
}

/** 앱 로그인이 돌아오는 딥링크(apps/mobile: iOS NativeAuth.swift, 안드로이드 AndroidManifest의 intent-filter). Supabase 돌아올 주소 허용 목록에 kr.maengo.app://** 가 있어야 한다 */
export const APP_AUTH_CALLBACK = "kr.maengo.app://auth/callback";

/** 앱 딥링크 스킴(로그인 콜백 kr.maengo.app://auth/…, 위젯 kr.maengo.app://open/…). capacitor.config.ts의 appId와 같다 */
export const APP_SCHEME = "kr.maengo.app";

/**
 * 시스템 브라우저 로그인이 앱으로 돌아온 주소 → 웹뷰가 열 주소('/auth/callback?code=…' 또는 구글 직접 로그인의 '?gcode=…'). 로그인 주소가 아니면 null.
 * 로그인 화면(lib/native/auth.ts)이 기다리다 받고, 그사이 안드로이드가 앱을 껐으면 앱이 켜질 때 실행 주소로 받는다(lib/native/shell.ts)
 */
export function authReturnPath(url: string): string | null {
  if (!url.startsWith(APP_AUTH_CALLBACK)) return null;
  const q = new URL(url).searchParams;
  const param = q.get("gcode") ? "gcode" : q.get("code") ? "code" : null;
  return param && `/auth/callback?${param}=${encodeURIComponent(q.get(param)!)}`;
}

/** 위젯 등에서 앱 안 화면을 여는 딥링크로 열어도 되는 화면(아무 주소나 열지 않게) */
// 글은 위젯(앱 1.3, 소식 번호로 연다)의 숫자 주소와 토큰 주소(2026-11-08) 둘 다. 숫자 주소는 글 화면이 ?from=widget일 때만 받아 토큰 주소로 넘긴다
// 2026-12-01 휴대폰 웹의 '앱에서 열기'(lib/app-install.ts openAppOrInstall)가 보던 화면을 앱에서 열도록 리포트도
// 핫부스터 시트의 '50% 할인가로 시작하기'가 휴대폰 웹에서 앱의 결제 페이지를 연다(2026-12-01)
const OPENABLE = /^\/(today|library|playlist|report|premium|article\/(\d+|[\w-]{22}))$/;

/**
 * "kr.maengo.app://open/article/123?from=widget" → "/article/123?from=widget". 열 수 없는 주소면 null.
 * 위젯이 보내는 주소는 apps/mobile의 위젯 코드(MaengoWidget)가 만든다
 */
export function appLinkPath(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== `${APP_SCHEME}:` || u.hostname !== "open") return null;
  if (!OPENABLE.test(u.pathname)) return null;
  const from = u.searchParams.get("from");
  return from && /^\w{1,20}$/.test(from) ? `${u.pathname}?from=${from}` : u.pathname;
}
