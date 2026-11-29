import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";

// 오늘의 이슈 분석에서 한 일 남기기(2026-11-28 사용자: 정리한 할 일 다 해).
// - open: 흐름 상세를 열었다(상세를 여는지 몰랐다. 무엇을 더하든 효과를 보려면 먼저 필요)
// - follow·unfollow: 확인거리의 '결과 알림'을 눌렀다·껐다(다음 브리핑에서 결과를 먼저 찾는다, lib/server/briefing-insight.ts pendingChecks)
// 그날 그 브리핑 인사이트 줄(briefing_insights.data.marks)에 DB 함수 insight_mark로 남긴다(줄을 잠그고 고쳐 동시에 눌러도 잃지 않는다)

const KINDS = ["open", "follow", "unfollow"] as const;
type Kind = (typeof KINDS)[number];

/** POST { date: 'YYYY-MM-DD', slot: 'am'|'pm', kind, flow: 0~2, text?: 확인거리 글(follow·unfollow) } → { marks } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { date?: unknown; slot?: unknown; kind?: unknown; flow?: unknown; text?: unknown } | null;
  const date = typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const slot = body?.slot === "am" || body?.slot === "pm" ? body.slot : null;
  const kind = KINDS.includes(body?.kind as Kind) ? (body!.kind as Kind) : null;
  const flow = Number(body?.flow);
  const text = typeof body?.text === "string" ? body.text.slice(0, 120) : null;
  if (!date || !slot || !kind || !Number.isInteger(flow) || flow < 0 || flow > 2 || (kind !== "open" && !text)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const { data, error } = await db.rpc("insight_mark", { p_user: profile.id, p_date: date, p_slot: slot, p_kind: kind, p_flow: flow, p_text: kind === "open" ? null : text });
  if (error) {
    console.error("[insight] 표시 남기기 실패", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ marks: data });
}
