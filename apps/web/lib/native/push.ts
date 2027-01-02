import { App } from "@capacitor/app";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { FirebaseMessaging, Importance } from "@capacitor-firebase/messaging";
import { APP_PUSH_TOKEN_KEY } from "@/lib/app-client";
import { withBase } from "@/lib/base-path";
import type { RegisterResult } from "@/lib/web-push";

// 앱 알림(안드로이드·iOS 네이티브 FCM, APP_PLAN.md 3단계). 웹 푸시(lib/web-push.ts)와 같은 /api/devices에 platform android·ios로 등록하고,
// 보내기는 같은 서버 스케줄러(pipeline/src/deliveries.ts)가 한다. 앱 안에서만 부른다.
// 플러그인의 네이티브 쪽은 apps/mobile에 같은 버전으로 설치돼 있어야 하고, iOS는 Firebase에 APNs 인증 키가 있어야 한다.

/** 이 기기가 등록한 토큰. 있으면 '알림을 켠 기기'로 보고 앱을 열 때마다 다시 등록한다 */
const TOKEN_KEY = APP_PUSH_TOKEN_KEY;
/** 계정은 알림을 켰는데 이 앱 기기는 아직 등록 전일 때, 권한을 한 번만 묻는다(거절하면 설정에서 직접 켠다) */
const ASKED_KEY = "maengo_app_push_asked";

const platform = () => (Capacitor.getPlatform() === "ios" ? "ios" : "android");
/**
 * 기기에 남길 앱 버전: 설치된 앱의 실제 버전(App.getInfo). 못 읽으면 앱 이름표(UA)의 버전.
 * 2026-12-12 점검: UA 버전은 빌드 때 apps/mobile/package.json에서 오는데, 11-11~12-03 iOS 1.3.4~1.4.0 빌드가 1.3.2 그대로 나가 기기 버전 숫자가 틀렸다
 */
async function appVersion(): Promise<string | undefined> {
  const ua = navigator.userAgent.match(/MaengoApp\/([\d.]+)/)?.[1];
  try {
    return (await App.getInfo()).version || ua;
  } catch {
    return ua;
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function remember(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

/** 안드로이드 알림 채널(설정 > 알림에 '오늘의 맹고'로 보인다). AndroidManifest의 default_notification_channel_id와 같은 id */
async function ensureChannel() {
  if (Capacitor.getPlatform() !== "android") return;
  await FirebaseMessaging.createChannel({ id: "daily", name: "오늘의 소식", description: "알림 시각에 오늘의 소식이 준비되면 알려요", importance: Importance.High }).catch(() => {});
}

async function save(token: string): Promise<boolean> {
  const res = await fetch(withBase("/api/devices"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, platform: platform(), appVersion: await appVersion() }),
  });
  if (res.ok) remember(token);
  return res.ok;
}

/** 알림 플러그인이 든 앱 빌드인지(예전 빌드는 같은 웹을 띄워도 플러그인이 없다) */
const available = () => Capacitor.isPluginAvailable("FirebaseMessaging");

/**
 * 휴대폰의 맹고 알림 설정 화면(앱 1.4.4부터, apps/mobile MaengoSettings 플러그인). 2026-12-07 점검: 알림 권한을 거절한 휴대폰은
 * 앱이 다시 물을 수 없어(안드로이드는 두 번 거절, iOS는 한 번) 계정 알림은 켜짐인데 한 건도 못 받았다(7일 동안 안드로이드 셋)
 */
const settings = registerPlugin<{ openNotifications(): Promise<void> }>("MaengoSettings");
const canOpenSettings = () => Capacitor.isPluginAvailable("MaengoSettings");
/** 설정 화면을 연 뒤 이만큼 지나도 앱이 뒤로 가지 않으면 열리지 않은 것으로 본다 */
const SETTINGS_LEAVE_MS = 3000;

/** 맹고 알림 설정 화면을 열고 앱으로 돌아올 때까지 기다린다. 열지 못했으면 false */
function settingsRoundTrip(): Promise<boolean> {
  return new Promise((resolve) => {
    let left = false;
    let timer = 0;
    const finish = (back: boolean) => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(timer);
      resolve(back);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        left = true;
        window.clearTimeout(timer);
      } else if (left) finish(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    timer = window.setTimeout(() => !left && finish(false), SETTINGS_LEAVE_MS);
    settings.openNotifications().catch(() => finish(false));
  });
}

/**
 * 알림을 켤 때: 알림 권한 → FCM 토큰 → 서버 등록.
 * viaSettings: 사람이 '켜기'를 누른 때(registerThisBrowser). 전에 거절해 다시 물을 수 없는 휴대폰이면 맹고 알림 설정 화면을 열고,
 * 허용하고 돌아오면 이어서 등록한다(앱을 열 때 저절로 하는 registerAppOnce는 설정 화면을 열지 않는다)
 */
export async function registerApp({ viaSettings = false }: { viaSettings?: boolean } = {}): Promise<RegisterResult> {
  if (!available()) return { ok: false, reason: "update" };
  try {
    // 1.3.1 안드로이드(R8이 권한 선언을 지운 빌드)는 권한 확인이 빈 값이다 → 앱 업데이트 안내
    let perm = (await FirebaseMessaging.checkPermissions()) as { receive?: string } | undefined;
    if (!perm?.receive) return { ok: false, reason: "update" };
    const blocked = perm.receive === "denied" && viaSettings && canOpenSettings();
    if (blocked) {
      if (!(await settingsRoundTrip())) return { ok: false, reason: "denied" };
      perm = await FirebaseMessaging.checkPermissions();
    } else if (perm.receive !== "granted") perm = await FirebaseMessaging.requestPermissions();
    if (perm?.receive !== "granted") return { ok: false, reason: "denied" };
    await ensureChannel();
    const { token } = await FirebaseMessaging.getToken();
    return (await save(token)) ? { ok: true, ...(blocked ? { settings: true } : {}) } : { ok: false, reason: "failed" };
  } catch (e) {
    console.error("[push] 앱 등록 실패", e);
    return { ok: false, reason: "failed" };
  }
}

/**
 * 다른 기기(웹 등)에서 알림을 켜 둔 계정으로 앱에 들어왔는데 이 앱 기기는 등록 전이면 등록한다.
 * 설정 > 알림 스위치는 계정 기준이라 이미 켜져 보여서, 이게 없으면 앱 기기는 영영 등록되지 않았다(2026-10-15).
 * 권한을 이미 받았으면 묻지 않고 앱을 열 때마다 등록을 다시 해 본다(전에 등록이 실패했거나 서버가 토큰을 지운 뒤에도 되살아나게, 2026-10-20).
 * 권한을 아직 안 받았으면 한 번만 묻는다(거절하면 설정 > 알림의 '이 기기에서도 받기'로 직접 켠다)
 */
export async function registerAppOnce(): Promise<void> {
  if (!available() || stored()) return;
  try {
    const perm = (await FirebaseMessaging.checkPermissions()) as { receive?: string } | undefined;
    // 1.3.1 안드로이드는 빈 값(권한을 물을 수 없다). 업데이트 뒤에 다시 본다(묻는 기록을 남기지 않는다)
    if (!perm?.receive) return;
    if (perm.receive === "granted") {
      await ensureChannel();
      await save((await FirebaseMessaging.getToken()).token);
      return;
    }
    if (localStorage.getItem(ASKED_KEY)) return;
    localStorage.setItem(ASKED_KEY, "1");
  } catch (e) {
    console.error("[push] 앱 등록 확인 실패", e);
    return;
  }
  await registerApp();
}

/**
 * 알림 권한을 물을 수 있는지(오늘 화면의 '알림 받기' 권유, components/app/AppPushOffer.tsx).
 * 1.3.1 안드로이드는 R8이 권한 선언을 지워 권한 확인이 빈 값이라 물을 수 없다(1.3.2에서 고침) → false.
 * 이미 거절했으면 맹고 알림 설정 화면을 열 수 있는 앱(1.4.4부터)만 true(누르면 그 화면을 연다, registerApp)
 */
export async function canAskPush(): Promise<boolean> {
  if (!available()) return false;
  try {
    const perm = (await FirebaseMessaging.checkPermissions()) as { receive?: unknown } | undefined;
    return typeof perm?.receive === "string" && (perm.receive !== "denied" || canOpenSettings());
  } catch {
    return false;
  }
}

/**
 * 이 기기가 알림 받을 기기로 등록돼 있는지(이 기기에 남긴 토큰). 계정은 알림을 켰는데 이 휴대폰은 등록이 안 된 사람에게
 * 오늘 화면 띠로 다시 묻는다(components/app/AppPushOffer.tsx, 2026-12-04 점검: 19일째 '기기 없음'인데 설정 화면은 켜짐으로 보였다)
 */
export function thisDeviceRegistered(): boolean {
  return !!stored();
}

/** 알림을 끄면(서버는 그 사람의 토큰을 모두 지운다) 이 기기도 다시 등록하지 않게 잊는다 */
export function forgetApp() {
  remember(null);
}

/** 로그아웃할 때: 서버에서 이 기기 토큰을 지우고 기기 토큰도 버린다(다음 사람이 이 기기로 로그인해도 앞사람 알림이 오지 않게) */
export async function unregisterApp(): Promise<void> {
  if (!available()) return;
  const token = stored();
  if (token) {
    await fetch(withBase("/api/devices"), { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => {});
  }
  await FirebaseMessaging.deleteToken().catch(() => {});
  remember(null);
}

/**
 * 앱을 열 때 켠다: 알림을 누르면 그 경로(data.path, 예: /today?from=push)로 가고, 토큰이 바뀌면 다시 등록한다.
 * 전에 알림을 켠 기기면 지금 토큰을 다시 등록해 last_seen_at을 갱신한다(권한을 새로 묻지는 않는다).
 */
export function startAppPush(navigate: (path: string) => void): () => void {
  if (!available()) return () => {};
  const handles = [
    FirebaseMessaging.addListener("notificationActionPerformed", (e) => {
      const path = (e.notification.data as { path?: unknown } | undefined)?.path;
      if (typeof path === "string" && path.startsWith("/")) navigate(path);
    }),
    FirebaseMessaging.addListener("tokenReceived", (e) => {
      if (stored()) void save(e.token).catch(() => {});
    }),
  ];
  void ensureChannel();
  void syncPermission(true);
  // 앱이 다시 앞으로 올 때도 본다(2026-12-12 점검): iOS는 화면이 뒤에 살아 있다가 돌아오는 일이 많아, 처음 불러올 때만 보면
  // 휴대폰 설정에서 알림을 끈 뒤에도 몇 날이고 '보냄'으로 셀 수 있었다(12-03~12-11 iOS 보냄 182건 중 눌러 들어옴 4건, 끈 사람이 섞였을 수 있다)
  const onShow = () => {
    if (document.visibilityState === "visible") void syncPermission(false);
  };
  document.addEventListener("visibilitychange", onShow);
  return () => {
    document.removeEventListener("visibilitychange", onShow);
    for (const h of handles) void h.then((x) => x.remove());
  };
}

/**
 * 이 기기의 알림 권한을 서버와 맞춘다(전에 알림을 켠 기기만). 휴대폰 설정에서 알림을 껐으면 서버의 이 기기 토큰을 지운다
 * (보내도 안 보이는데 '보냄'으로 셌다, 2026-12-04 점검). full이면(앱을 처음 불러올 때) 권한이 있을 때 지금 토큰을 다시 등록해 last_seen_at을 갱신한다.
 * 다시 앞으로 올 때는 끈 것만 본다(돌아올 때마다 등록 요청을 보내지 않게).
 * 안드로이드는 허용했다가 휴대폰 설정에서 끄면 'denied'가 아니라 'prompt'(아직 안 물음)로 온다(Capacitor가 허용할 때 거절 기록을 지운다). 전에는 'denied'만 봐서
 * 끈 줄 모르고 계속 '보냄'으로 셌고, 등록된 기기로 남아 다시 켜자고 묻지도 않았다(2027-01-02). 빈 값은 권한을 읽지 못하는 옛 앱이라 그대로 둔다
 */
async function syncPermission(full: boolean): Promise<void> {
  if (!stored()) return;
  try {
    const p = await FirebaseMessaging.checkPermissions();
    if (p.receive === "granted") {
      if (full) await save((await FirebaseMessaging.getToken()).token);
    } else if (p.receive) {
      // 스스로 끈 사람에게 앱을 열자마자 권한 창을 다시 띄우지 않는다(registerAppOnce). 오늘 화면의 묻는 띠로만 권한다
      localStorage.setItem(ASKED_KEY, "1");
      const token = stored();
      // 서버에서 지워졌을 때만 이 기기 기억도 지운다(로그인이 풀려 401이면 다음에 앱을 열 때 다시 한다, 2026-12-04 리뷰)
      const res = token ? await fetch(withBase("/api/devices"), { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null) : null;
      if (!token || res?.ok) remember(null);
    }
  } catch {}
}
