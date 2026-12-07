import { isAppUserAgent } from "@/lib/app-client";
import { withBase } from "@/lib/base-path";

// 이 브라우저를 푸시 받을 기기로 등록한다(설정 > 알림을 켤 때). 브라우저에서만 부른다.
// 알림 권한 → 서비스 워커(public/push-sw.js) → Firebase로 FCM 토큰 → /api/devices에 저장. 보내기는 서버 스케줄러(pipeline/src/deliveries.ts).
// Firebase SDK는 무거워서 켤 때만 불러온다.

// 서비스 워커 범위는 파일이 있는 경로(/maengo/)가 된다
const SW_PATH = withBase("/push-sw.js");
/** 이 브라우저가 등록한 토큰(서버 목록과 비교해 '이 브라우저도 받는지' 표시) */
const TOKEN_KEY = "maengo_push_token";

/** settings: 앱에서 거절된 권한을 맹고 알림 설정 화면을 열어 허용받고 켰다(lib/native/push.ts registerApp) */
export type RegisterResult = { ok: true; settings?: true } | { ok: false; reason: "unsupported" | "denied" | "update" | "failed" };

export function storedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * 로그아웃할 때: 이 브라우저의 웹 푸시 토큰을 서버에서 지우고 잊는다(다음 사람이 이 브라우저로 로그인해도 앞사람 알림이 오지 않게).
 * 앱은 lib/native/push.ts unregisterApp. 실패해도 로그아웃은 계속한다
 */
export async function unregisterThisBrowser(): Promise<void> {
  const token = storedToken();
  if (!token) return;
  await fetch(withBase("/api/devices"), { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => {});
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

/** 이 브라우저가 지금 알림을 받을 수 있게 등록돼 있는지(권한 + 서버에 같은 토큰) */
export function registeredHere(serverTokens: string[]): boolean {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  const t = storedToken();
  return !!t && serverTokens.includes(t);
}

export async function registerThisBrowser(): Promise<RegisterResult> {
  // 앱은 네이티브 푸시(@capacitor-firebase/messaging)로 등록한다(lib/native/push.ts). 플러그인 코드는 앱에서만 받는다
  // 누른 사람이니 전에 거절한 휴대폰이면 맹고 알림 설정 화면을 연다
  if (isAppUserAgent(navigator.userAgent)) return (await import("@/lib/native/push")).registerApp({ viaSettings: true });
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return { ok: false, reason: "unsupported" };
  if ((await Notification.requestPermission()) !== "granted") return { ok: false, reason: "denied" };
  try {
    await navigator.serviceWorker.register(SW_PATH);
    // 워커가 켜진 뒤에 토큰을 받아야 구독이 실패하지 않는다
    const registration = await navigator.serviceWorker.ready;
    const [{ getApps, initializeApp }, { getMessaging, getToken, isSupported }] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
    if (!(await isSupported())) return { ok: false, reason: "unsupported" };
    const app =
      getApps()[0] ??
      initializeApp({
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      });
    const token = await getToken(getMessaging(app), { vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY, serviceWorkerRegistration: registration });
    const res = await fetch(withBase("/api/devices"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, platform: "web" }),
    });
    if (!res.ok) return { ok: false, reason: "failed" };
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {}
    return { ok: true };
  } catch (e) {
    console.error("[push] 등록 실패", e);
    return { ok: false, reason: "failed" };
  }
}
