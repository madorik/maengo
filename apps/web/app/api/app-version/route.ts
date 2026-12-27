import { NextResponse, type NextRequest } from "next/server";
import { ANDROID_LATEST_VERSION, APP_STORE_ID } from "@/lib/site";

// 앱 최신 버전(설정 > 앱 정보 '최신으로 업데이트하기', 2026-12-03 사용자 '설정에 앱 버전이랑 최신으로 업데이트하기').
// iOS는 App Store 조회(한국)로 지금 내놓은 버전을 읽고(한 시간 묵힌다), 안드로이드는 Play에 공개 조회가 없어 lib/site.ts ANDROID_LATEST_VERSION.
// 조회에는 회원 정보를 싣지 않는다

async function iosLatest(): Promise<string | null> {
  try {
    const r = await fetch(`https://itunes.apple.com/lookup?id=${APP_STORE_ID}&country=kr`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(5_000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { results?: { version?: string }[] };
    return j.results?.[0]?.version ?? null;
  } catch {
    return null;
  }
}

/** GET ?platform=ios|android → { latest: "1.4.1" | null } */
export async function GET(request: NextRequest) {
  const platform = request.nextUrl.searchParams.get("platform");
  const latest = platform === "ios" ? await iosLatest() : platform === "android" ? ANDROID_LATEST_VERSION : null;
  return NextResponse.json({ latest }, { headers: { "cache-control": "public, max-age=600" } });
}
