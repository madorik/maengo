import { NextResponse } from "next/server";
import { markNotificationsRead, unreadNotifications } from "@/lib/server/notifications";
import { currentProfile } from "@/lib/server/session";

// 받은 알림(lib/server/notifications.ts). GET → { unread }(위쪽 종의 점), POST → 모두 읽음(목록 화면을 열면)

export async function GET() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ unread: 0 }, { status: 401 });
  return NextResponse.json({ unread: await unreadNotifications(profile.id) }, { headers: { "cache-control": "no-store" } });
}

export async function POST() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await markNotificationsRead(profile.id);
  return NextResponse.json({ ok: true });
}
