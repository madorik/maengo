import { briefingSlot } from "@maengo/core/sections";
import { kstDate } from "@maengo/core/kst";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";

// 해지 화면 '지금 받고 있는 혜택' 위 한 줄의 숫자(2026-12-05 분석 뒤 사용자 '남은 것도 해': 효용을 숫자로 보여 해지를 막는다, components/premium/StoreParts.tsx KeepSheet).
// 최근 2주(알림 목록이 14일만 남는다): 들은 소식 수, 들은 앵커 브리핑 수(같은 브리핑을 여러 번 틀면 한 번), 받은 결과 알림 수
const DAYS = 14;

/** GET → { listened, anchors, alerts } */
export async function GET() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const [listened, plays, alerts] = await Promise.all([
    db.from("reads").select("cluster_id", { count: "exact", head: true }).eq("user_id", profile.id).gte("listened_at", since),
    db.from("usage_log").select("at").eq("user_id", profile.id).eq("kind", "anchor_play").gte("at", since),
    db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).like("path", "%from=result%").gte("created_at", since),
  ]);
  // 같은 브리핑(날짜·출근길/퇴근길)을 여러 번 틀어도 한 번
  const anchors = new Set(((plays.data ?? []) as { at: string }[]).map((r) => `${kstDate(new Date(r.at))}|${briefingSlot(new Date(r.at))}`)).size;
  return NextResponse.json({ listened: listened.count ?? 0, anchors, alerts: alerts.count ?? 0 }, { headers: { "cache-control": "private, no-store" } });
}
