import { after, NextResponse, type NextRequest } from "next/server";
import { noteBoosterSignal } from "@/lib/server/booster";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";

// 앵커 브리핑을 들었다(2026-12-06 사용자 '이상한 점 2도 수정해'). '들음'은 플레이어로 소식을 하나씩 들을 때만 reads.listened_at에 남아,
// 앵커 브리핑만 들은 사람은 관리자 '가입 다음 날 다시 들은 사람'·날마다 들은 사람에 빠졌다(알림을 누르면 앵커 쪽이 먼저 열린다, 12-06).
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

/** POST { date: 'YYYY-MM-DD', slot: 'am'|'pm' } → { ok } (같은 날 같은 때는 처음 들은 시각 그대로) */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { date?: unknown; slot?: unknown } | null;
  const date = typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const slot = body?.slot === "am" || body?.slot === "pm" ? body.slot : null;
  if (!date || !slot) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { error } = await db
    .from("anchor_listens")
    .upsert({ user_id: profile.id, date, slot }, { onConflict: "user_id,date,slot", ignoreDuplicates: true });
  if (error) {
    console.error("[anchor] 들음 남기기 실패", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  const { error: pruneError } = await db.from("anchor_listens").delete().lt("heard_at", new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  if (pruneError) console.warn("[anchor] 지난 들음 지우기 실패", pruneError.message);
  // 핫부스터 '브리핑 여러 번 들음'에 앵커 브리핑도 센다(lib/server/booster.ts, 2026-12-12). 팝업은 이어 듣는 오늘 소식을 끝까지 들었을 때·화면을 옮길 때 묻는다
  after(() => noteBoosterSignal(profile, "listen"));
  return NextResponse.json({ ok: true });
}
