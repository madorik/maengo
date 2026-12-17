import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { APP_AUTH_CALLBACK } from "@/lib/app-client";
import { withBase } from "@/lib/base-path";

// 앱 로그인(APP_PLAN.md 2단계, 시스템 브라우저 + 딥링크). 로그인 화면이 앱 안에서만 불러온다(app/login/LoginButtons.tsx).
// 1) /api/auth/app이 로그인 주소를 주고 PKCE 쿠키를 웹뷰에 남긴다
// 2) 그 주소를 시스템 브라우저로 연다: iOS는 ASWebAuthenticationSession(NativeAuth.swift), 안드로이드는 Custom Tabs
// 3) kr.maengo.app://auth/callback?code=…(Supabase) 또는 ?gcode=…(구글 직접 로그인)로 돌아오면 웹뷰에서 /auth/callback에 그대로 넘겨 세션을 만든다

interface AuthSessionPlugin {
  start(options: { url: string; scheme: string }): Promise<{ url: string }>;
}
const AuthSession = registerPlugin<AuthSessionPlugin>("AuthSession");

// iOS 애플 로그인은 기기 안 애플 로그인 창으로(앱 1.4.5부터, NativeAuth.swift AppleSignInPlugin, 2026-12-17 개선 점검).
// 웹 로그인으로 열면 "'App'이(가) 'supabase.co'을(를) 사용하여 로그인하려고 합니다" 확인 창이 먼저 떴다. 앱이 옛 버전이거나 실패하면 웹 로그인으로 넘어간다
interface AppleSignInPlugin {
  start(options: { nonce: string }): Promise<{ idToken: string }>;
}
const AppleSignIn = registerPlugin<AppleSignInPlugin>("AppleSignIn");
const SCHEME = APP_AUTH_CALLBACK.slice(0, APP_AUTH_CALLBACK.indexOf(":"));

export type AppSignInResult = "ok" | "cancel" | "error";

export async function appSignIn(provider: "google" | "apple"): Promise<AppSignInResult> {
  if (provider === "apple" && Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("AppleSignIn")) {
    const native = await appleInApp();
    if (native !== "fallback") return native;
  }
  let url: string;
  try {
    const res = await fetch(withBase("/api/auth/app"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider }) });
    if (!res.ok) return "error";
    url = ((await res.json()) as { url: string }).url;
  } catch {
    return "error";
  }
  const back = Capacitor.getPlatform() === "ios" ? await viaAuthSession(url) : await viaBrowser(url);
  if (back === null) return "cancel";
  if (back === "error") return "error";
  const q = new URL(back).searchParams;
  const param = q.get("gcode") ? "gcode" : q.get("code") ? "code" : null;
  if (!param) return "error";
  // 서버가 쿠키를 쓰고 넘겨주는 라우트라 화면 전체를 넘긴다(클라이언트 라우팅이 아니라)
  window.location.assign(new URL(withBase(`/auth/callback?${param}=${encodeURIComponent(q.get(param)!)}`), window.location.origin).href);
  return "ok";
}

/** iOS 기기 안 애플 로그인. 앱이 만든 nonce의 sha256을 애플에 주고, 받은 ID 토큰과 원래 nonce를 서버(/api/auth/apple)가 Supabase에 넘긴다 */
async function appleInApp(): Promise<AppSignInResult | "fallback"> {
  let raw: string;
  let hashed: string;
  try {
    raw = hex(crypto.getRandomValues(new Uint8Array(32)));
    hashed = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))));
  } catch {
    return "fallback";
  }
  let idToken: string;
  try {
    idToken = (await AppleSignIn.start({ nonce: hashed })).idToken;
  } catch (e) {
    return (e as { code?: string }).code === "canceled" ? "cancel" : "fallback";
  }
  try {
    const res = await fetch(withBase("/api/auth/apple"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken, nonce: raw }) });
    // 서버가 토큰을 못 받으면(Supabase 설정 등) 웹 로그인으로 한 번 더 해 본다
    if (!res.ok) return "fallback";
    const { next } = (await res.json()) as { next: string };
    window.location.assign(new URL(next, window.location.origin).href);
    return "ok";
  } catch {
    return "error";
  }
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** iOS: 사용자가 닫으면 null */
async function viaAuthSession(url: string): Promise<string | null | "error"> {
  try {
    return (await AuthSession.start({ url, scheme: SCHEME })).url;
  } catch (e) {
    return (e as { code?: string }).code === "canceled" ? null : "error";
  }
}

/** 안드로이드: Custom Tabs로 열고 딥링크(appUrlOpen)를 기다린다. 사용자가 닫으면 null */
function viaBrowser(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const handles: Promise<PluginListenerHandle>[] = [];
    const done = (value: string | null) => {
      if (settled) return;
      settled = true;
      for (const h of handles) void h.then((x) => x.remove());
      if (value) void Browser.close().catch(() => {});
      resolve(value);
    };
    handles.push(
      App.addListener("appUrlOpen", ({ url: back }) => {
        if (back.startsWith(APP_AUTH_CALLBACK)) done(back);
      }),
    );
    // 브라우저가 닫혔다. 딥링크로 돌아오며 닫힌 것일 수도 있어 잠깐 기다린다
    handles.push(Browser.addListener("browserFinished", () => setTimeout(() => done(null), 1500)));
    Browser.open({ url }).catch(() => done(null));
  });
}
