import { NextResponse, type NextRequest } from "next/server";
import { appInfoOf } from "@/lib/app-client";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";
import { noticesOf } from "@/lib/update-news";

// '업데이트 소식' 팝업이 떴다는 기록(2026-12-26, 표 update_notices). 처음 본 것만 남긴다. 어느 판이었는지는 ?kind=open(없으면 full). 답은 늘 204(남기기 실패가 화면을 막지 않게)
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (profile) {
    const kind = request.nextUrl.searchParams.get("kind") === "open" ? "open" : "full";
    const platform = appInfoOf(request.headers.get("user-agent"))?.platform ?? "web";
    const { error } = await db.from("update_notices").upsert(noticesOf(kind).map((notice) => ({ user_id: profile.id, notice, platform })), { onConflict: "user_id,notice", ignoreDuplicates: true });
    if (error) console.error("[update-news] 기록 실패", error.message);
  }
  return new NextResponse(null, { status: 204 });
}
