import { kstDate } from "@maengo/core/kst";
import { NextResponse, type NextRequest } from "next/server";
import { appInfoOf } from "@/lib/app-client";
import { pushOpenKind, pushOpenSlot, pushOpenTarget } from "@/lib/push-open";
import { db } from "@/lib/server/db";
import { markNotificationPathRead } from "@/lib/server/notifications";
import { currentProfile } from "@/lib/server/session";

// 알림을 눌러 들어온 것(2026-12-03 사용자: 관리자 통계 갈아엎기 3번). 앱·웹이 알림 경로({ path })를 보내면 사람·한국 날짜·종류마다
// push_opens에 한 줄(같은 날 같은 종류는 한 줄, 한 번 열 때 두 번 불려도 그대로). 종류는 lib/push-open.ts, 표는 마이그레이션 20261203160000.
// 내부 계정도 남기고 집계할 때 internal_users로 뺀다. 답은 늘 204(세기 실패가 화면을 막지 않게).
const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return done();
  const body = (await request.json().catch(() => null)) as { path?: unknown } | null;
  const target = typeof body?.path === "string" ? pushOpenTarget(body.path) : null;
  if (!target) return done();

  const date = kstDate();
  // 알림 주소에 브리핑 때가 적혀 있으면 그것(2026-12-04: 아침 알림을 저녁에 누르면 pm으로 잘못 세었다), 없으면 그날 마지막으로 보낸 알림
  let slot: string | null = target === "briefing" ? pushOpenSlot(body!.path as string) : null;
  if (target === "briefing" && !slot) {
    // 출퇴근 브리핑: 오늘 이 사람에게 마지막으로 보낸 브리핑 알림의 slot
    const { data, error } = await db
      .from("delivery_jobs")
      .select("slot")
      .eq("user_id", profile.id)
      .eq("date", date)
      .eq("status", "sent")
      .order("sent_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (error) console.error("push_opens delivery_jobs", error.message);
    slot = (data as { slot: string | null } | null)?.slot ?? null;
  }

  const { error } = await db.from("push_opens").upsert(
    { user_id: profile.id, date, kind: pushOpenKind(target, slot), platform: appInfoOf(request.headers.get("user-agent"))?.platform ?? "web" },
    { onConflict: "user_id,date,kind", ignoreDuplicates: true },
  );
  if (error) console.error("push_opens", error.message);
  // 눌러 들어온 알림은 받은 알림 목록(종)에서도 읽음으로
  await markNotificationPathRead(profile.id, body!.path as string);
  return done();
}
