import { NextResponse, type NextRequest } from "next/server";
import { listNotifications, markNotificationsRead, unreadNotifications } from "@/lib/server/notifications";
import { currentProfile } from "@/lib/server/session";

// 받은 알림(lib/server/notifications.ts). 위쪽 종(components/app/NotificationBell.tsx)이 점을 세고, 누르면 아래로 목록을 펼친다(2026-12-03 사용자)

/** GET → { unread }, ?list=1이면 { unread, items }(종 아래 목록을 열 때) */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ unread: 0 }, { status: 401 });
  const list = request.nextUrl.searchParams.get("list") === "1";
  const [unread, items] = await Promise.all([unreadNotifications(profile.id), list ? listNotifications(profile.id) : Promise.resolve(undefined)]);
  return NextResponse.json(items ? { unread, items } : { unread }, { headers: { "cache-control": "no-store" } });
}

/** POST { ids?: number[] } → 그 알림만, 없으면 모두 읽음('모두 읽기') */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100) : undefined;
  await markNotificationsRead(profile.id, ids);
  return NextResponse.json({ ok: true });
}
