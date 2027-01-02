import { briefingPushPath } from "@maengo/core/sections";
import { after, NextResponse, type NextRequest } from "next/server";
import { noteBoosterSignal } from "@/lib/server/booster";
import { db } from "@/lib/server/db";
import { markNotificationsSeen } from "@/lib/server/notifications";
import { currentProfile } from "@/lib/server/session";

// 앵커 브리핑을 들었다(2026-12-06 사용자 '이상한 점 2도 수정해'). '들음'은 플레이어로 소식을 하나씩 들을 때만 reads.listened_at에 남아,
// 앵커 브리핑만 들은 사람은 관리자 들은 사람 숫자·날마다 들은 사람에 빠졌다(알림을 누르면 앵커 쪽이 먼저 열린다, 12-06).
// 앵커 소리가 실제로 10초 넘게 나면(AnchorProvider) 그날 그때 한 번 anchor_listens에 남기고, 관리자 함수가 reads와 함께 센다.
// 소식 데이터처럼 14일만 둔다(maengo-retention-14d): 남길 때 14일 지난 줄을 같이 지운다

const KEEP_DAYS = 14;

/**
 * GET ?d=YYYY-MM-DD&slot=am|pm → { heard } 그 브리핑 앵커를 들었는지(다른 기기 포함).
 * 앱을 열었을 때 듣기 권유(components/listen/ListenOffer.tsx, 2026-12-12)가 이미 들은 사람에게 묻지 않게
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const date = request.nextUrl.searchParams.get("d");
  const slot = request.nextUrl.searchParams.get("slot");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { data, error } = await db.from("anchor_listens").select("user_id").eq("user_id", profile.id).eq("date", date).eq("slot", slot).limit(1);
  if (error) {
    console.error("[anchor] 들음 읽기 실패", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ heard: (data?.length ?? 0) > 0 }, { headers: { "cache-control": "private, no-store" } });
}

/** 어디까지 들었는지 남기는 자리(이 값을 넘을 때마다 AnchorProvider가 다시 부른다) */
const PCT_STEPS = [0, 25, 50, 75, 100] as const;

/**
 * POST { date: 'YYYY-MM-DD', slot: 'am'|'pm', pct?: 0|25|50|75|100, preview?: boolean } → { ok } (같은 날 같은 때는 처음 들은 시각 그대로).
 * pct는 그 브리핑에서 가장 멀리 간 자리만 남긴다(2026-12-12 듣기·읽기 점검: 3분 원고 중 어디서 끊기는지 몰랐다, 사용자 '모두 진행해' 2번)
 */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { date?: unknown; slot?: unknown; pct?: unknown; preview?: unknown } | null;
  const date = typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const slot = body?.slot === "am" || body?.slot === "pm" ? body.slot : null;
  if (!date || !slot) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const pct = PCT_STEPS.find((n) => n === body?.pct);
  // 이미 있는 줄은 건너뛰고(ignoreDuplicates) 새로 생긴 줄만 돌려받는다: 이 브리핑을 처음 들은 것인지
  const { data: added, error } = await db
    .from("anchor_listens")
    .upsert({ user_id: profile.id, date, slot }, { onConflict: "user_id,date,slot", ignoreDuplicates: true })
    .select("user_id");
  if (error) {
    console.error("[anchor] 들음 남기기 실패", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  // 어디까지 들었는지는 따로 고친다(칸이 아직 없는 DB여도 '들음'은 남게, supabase/migrations/20261212150000_anchor_listen_pct.sql)
  if (pct !== undefined) {
    const patch: { pct: number; preview?: boolean } = { pct };
    if (typeof body?.preview === "boolean") patch.preview = body.preview;
    const { error: pctError } = await db
      .from("anchor_listens")
      .update(patch)
      .eq("user_id", profile.id)
      .eq("date", date)
      .eq("slot", slot)
      .or(`pct.is.null,pct.lt.${pct}`);
    if (pctError) console.warn("[anchor] 들은 자리 남기기 실패", pctError.message);
  }
  // Free 미리 듣기가 끊기는 자리까지 왔다: 핫부스터 까닭 'anchor'(2026-12-26, lib/server/booster.ts). 화면이 이 답을 받고 팝업에게 다시 묻게 하니 기다린다
  if (pct === 100 && body?.preview === true) await noteBoosterSignal(profile, "anchor");
  // 처음 남길 때만 아래(지난 줄 지우기·핫부스터·종 읽음). 처음인지는 자리(pct)가 아니라 줄이 새로 생겼는지로 본다
  // (2027-01-02: 20~30초짜리 Free 미리 듣기는 첫 기록이 이미 25·50이라 들어도 종에 안 읽음으로 남았다)
  if (!added?.length) return NextResponse.json({ ok: true });
  const { error: pruneError } = await db.from("anchor_listens").delete().lt("heard_at", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  if (pruneError) console.warn("[anchor] 지난 들음 지우기 실패", pruneError.message);
  // 핫부스터 '브리핑 여러 번 들음'에 앵커 브리핑도 센다(lib/server/booster.ts, 2026-12-12). 팝업은 이어 듣는 오늘 소식을 끝까지 들었을 때·화면을 옮길 때 묻는다
  after(() => noteBoosterSignal(profile, "listen"));
  // 들은 브리핑은 받은 알림 목록(종)에서 읽음·연 것으로: 목록에서 빠진다(2026-12-25, lib/server/notifications.ts)
  after(() => markNotificationsSeen(profile.id, briefingPushPath(date, slot)));
  return NextResponse.json({ ok: true });
}
