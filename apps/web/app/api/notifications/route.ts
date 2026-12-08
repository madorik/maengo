import { NextResponse, type NextRequest } from "next/server";
import { briefingPushPath } from "@maengo/core/sections";
import { listNotifications, markNotificationsRead, markNotificationsSeen, unreadNotifications } from "@/lib/server/notifications";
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

/**
 * POST { ids?: number[] } → 그 알림만, 없으면 모두 읽음('모두 읽기').
 * POST { briefing: { date, slot } } → 오늘 화면에서 그 브리핑을 봤다: 그 브리핑 알림만 읽음으로 하고 { unread }(2026-12-08: 브리핑마다 종에
 * 새 알림이 쌓여, 앱에서 바로 열어 봐도 빨간 점이 남았다. components/today/TodayList.tsx)
 */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ids?: unknown; briefing?: { date?: unknown; slot?: unknown } } | null;
  if (body?.briefing) {
    const { date, slot } = body.briefing;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    return NextResponse.json({ unread: await markNotificationsSeen(profile.id, briefingPushPath(date, slot)) });
  }
  const ids = Array.isArray(body?.ids) ? body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100) : undefined;
  await markNotificationsRead(profile.id, ids);
  return NextResponse.json({ ok: true });
}
