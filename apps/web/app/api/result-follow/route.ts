import { NextResponse, type NextRequest } from "next/server";
import { watchResultOf } from "@/lib/server/result-follows";
import { currentProfile } from "@/lib/server/session";

// 확인거리 결과 알림을 눌러 연 결과(오늘 화면 FollowResultSheet, 2026-12-01). 내 것만

/** GET ?id=<result_follows.id> → { text, result } */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const found = await watchResultOf(profile.id, id);
  if (!found) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(found, { headers: { "cache-control": "no-store" } });
}
