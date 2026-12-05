import { NextResponse } from "next/server";
import { noteAttendance } from "@/lib/server/abilities";
import { currentProfile } from "@/lib/server/session";

// 앱을 열었을 때 출퇴근 도장(2026-12-05 사용자 '앱에 로그인돼 있을 때도 도장이 안 찍혀, 토요일하고 일요일도'). 화면(TodayProvider)이 그날 그때 한 번 부른다.
// POST → { stamp } (이미 찍었으면 null). 같은 날 같은 때 두 번 불러도 한 번만 찍힌다(ability_log 열쇠)
export async function POST() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ stamp: await noteAttendance(profile) }, { headers: { "cache-control": "private, no-store" } });
}
