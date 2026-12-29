import { NextResponse } from "next/server";
import { latestBriefingKey } from "@/lib/server/feed";
import { currentProfile } from "@/lib/server/session";

/**
 * GET → { key: '2026-12-29|am' | null }: 이 회원이 오늘 받은 가장 새 브리핑(2026-12-29 1안). 앱을 다시 열 때 오늘 화면이 보고 있는 것이
 * 최신인지 묻는다(components/providers/useFreshness.ts). 화면을 통째로 새로 받지 않고 줄 하나만 읽는다: 앱을 여닫을 때마다 오늘 화면을 다시 그리면
 * DB 읽기가 늘고, 막 깨어난 기기가 아직 끊겨 있으면 새로 받기가 실패해 화면을 통째로 다시 연다
 */
export async function GET() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ key: await latestBriefingKey(profile) }, { headers: { "cache-control": "no-store" } });
}
