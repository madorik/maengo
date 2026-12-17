import { NextResponse, type NextRequest } from "next/server";
import { withBase } from "@/lib/base-path";
import { finishSignIn } from "@/lib/server/sign-in";
import { supabaseAuth } from "@/lib/supabase/server";

// 앱 안 애플 로그인(iOS 기기 안 애플 로그인 창, 앱 1.4.5부터, apps/mobile/ios/App/App/NativeAuth.swift AppleSignInPlugin).
// 2026-12-17 개선 점검: 웹 로그인(Supabase OAuth)을 ASWebAuthenticationSession으로 열면 "'App'이(가) 'supabase.co'을(를) 사용하여 로그인하려고 합니다"
// 확인 창이 먼저 떴다(iPhone 가입 15명 중 애플 10명). 앱이 애플에서 받은 ID 토큰과 원래 nonce를 보내면 Supabase 세션을 만들고 갈 곳을 JSON으로 돌려준다.
// Supabase 애플 로그인의 클라이언트 ID에 앱 번들 ID(kr.maengo.app)가 들어 있어야 한다(2026-12-17 확인: kr.maengo.web,kr.maengo.app).
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { idToken?: unknown; nonce?: unknown } | null;
  const token = body?.idToken;
  const nonce = body?.nonce;
  if (typeof token !== "string" || typeof nonce !== "string" || token.length < 20 || token.length > 8192 || nonce.length < 16 || nonce.length > 200) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token, nonce });
  if (error || !data.user) {
    console.error("[auth] 앱 애플 로그인 실패", error?.message);
    return NextResponse.json({ error: "oauth" }, { status: 401 });
  }
  const path = await finishSignIn(data.user.id, "apple");
  return NextResponse.json({ next: withBase(path) }, { headers: { "cache-control": "no-store" } });
}
