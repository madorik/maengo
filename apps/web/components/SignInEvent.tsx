"use client";

import { useEffect } from "react";
import { AUTH_EVENT_COOKIE, track } from "@/lib/analytics";

/**
 * 로그인이 끝난 뒤 처음 연 화면에서 sign_up(처음 가입)·login(다시 로그인)을 남긴다(2026-12-08).
 * 로그인은 서버(lib/server/sign-in.ts afterSignIn)에서 끝나 쿠키로 알려 준다. 읽으면 바로 지워 한 번만 센다.
 * 처음 가입한 PC 회원은 앱 받기(/get-app)로 가서 회원 화면 레이아웃 밖이라 맨 위 레이아웃(components/Analytics.tsx)에 둔다
 */
export function SignInEvent() {
  useEffect(() => {
    const m = new RegExp(`(?:^|; )${AUTH_EVENT_COOKIE}=([^;]*)`).exec(document.cookie);
    if (!m) return;
    document.cookie = `${AUTH_EVENT_COOKIE}=; Max-Age=0; path=/; SameSite=Lax`;
    const [event, provider] = decodeURIComponent(m[1] ?? "").split(":");
    if (event === "sign_up" || event === "login") track(event, { provider });
  }, []);
  return null;
}
