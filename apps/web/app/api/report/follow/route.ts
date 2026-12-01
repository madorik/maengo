import { NextResponse, type NextRequest } from "next/server";
import { addDays, kstDate } from "@maengo/core/kst";
import { followable } from "@maengo/core/result";
import { outlookOf } from "@/lib/server/report";
import { setEventFollow } from "@/lib/server/result-follows";
import { currentProfile } from "@/lib/server/session";

// 이번 주 리포트 일정의 결과 알림 켜기·끄기(2026-12-01 사용자 '이번 주 일정 리서치에서도 결과 알림 받기', lib/server/result-follows.ts).
// 바로 알림은 Premium만이라 Free는 403(화면은 Premium 안내로 보낸다). 결과가 나왔거나 지난 일정은 걸 수 없다.

/** POST { start: 'YYYY-MM-DD'(그 주 월요일), k: 일정 차례 번호, on } → { on } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (profile.plan !== "plus") return NextResponse.json({ error: "premium" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { start?: unknown; k?: unknown; on?: unknown } | null;
  const start = typeof body?.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.start) ? body.start : null;
  const k = Number(body?.k);
  if (!start || !Number.isInteger(k) || k < 0 || k > 9 || typeof body?.on !== "boolean") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const outlook = await outlookOf(start);
  const event = outlook?.events[k];
  const now = new Date();
  const today = kstDate(now);
  if (!event || !followable(event, !!outlook?.results?.[String(k)], today, (now.getUTCHours() + 9) % 24, addDays(today, -1))) {
    return NextResponse.json({ error: "closed" }, { status: 409 });
  }
  try {
    await setEventFollow(profile.id, start, k, body.on);
  } catch (e) {
    console.error("[report] 결과 알림 저장 실패", (e as Error).message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ on: body.on });
}
