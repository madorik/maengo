import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { noteInsightOpen } from "@/lib/server/abilities";
import { addWatchFollow, removeWatchFollow, watchFollowCheck, type WatchPush } from "@/lib/server/result-follows";
import { currentProfile } from "@/lib/server/session";

// 오늘의 이슈 분석에서 한 일 남기기(2026-11-28 사용자: 정리한 할 일 다 해).
// - open: 흐름 상세를 열었다(상세를 여는지 몰랐다. 무엇을 더하든 효과를 보려면 먼저 필요)
// - follow·unfollow: 확인거리의 '결과 알림'을 눌렀다·껐다(다음 브리핑에서 결과를 먼저 찾는다, lib/server/briefing-insight.ts pendingChecks)
// 그날 그 브리핑 인사이트 줄(briefing_insights.data.marks)에 DB 함수 insight_mark로 남긴다(줄을 잠그고 고쳐 동시에 눌러도 잃지 않는다)
// 2026-12-01 사용자 '실제로 그 뉴스 기사가 수집되면 알림 보내야 해': follow면 결과 알림 신청(result_follows)도 넣어 결과 기사가 나오면 바로 알린다(Premium만).
// 응답 push: on(바로 알림) · limit(한꺼번에 5개까지) · off. 2026-12-03부터 follow는 Premium만(Free는 403 premium)

const KINDS = ["open", "follow", "unfollow"] as const;
type Kind = (typeof KINDS)[number];

/** POST { date: 'YYYY-MM-DD', slot: 'am'|'pm', kind, flow: 0~3(형식 21부터 이슈가 넷까지), text?: 확인거리 글(follow·unfollow) } → { marks, push? } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { date?: unknown; slot?: unknown; kind?: unknown; flow?: unknown; text?: unknown } | null;
  const date = typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const slot = body?.slot === "am" || body?.slot === "pm" ? body.slot : null;
  const kind = KINDS.includes(body?.kind as Kind) ? (body!.kind as Kind) : null;
  const flow = Number(body?.flow);
  const text = typeof body?.text === "string" ? body.text.slice(0, 120) : null;
  if (!date || !slot || !kind || !Number.isInteger(flow) || flow < 0 || flow > 3 || (kind !== "open" && !text)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // 결과 알림 켜기는 Premium만(2026-12-03 사용자 '프리미엄 마크 달아줘', 화면은 Free에게 왕관 버튼). 끄기는 누구나
  if (kind === "follow" && profile.plan !== "plus") return NextResponse.json({ error: "premium" }, { status: 403 });
  // 결과 알림은 날짜가 정해진 일정만(2026-12-25 사용자 '결과 알림 받아야 되는 항목들도 이벤트 중심으로해'). 화면은 그런 확인거리에만 종을 보인다
  const check = kind === "follow" ? await watchFollowCheck(profile.id, { date, slot: slot as "am" | "pm", flow, text: text! }) : null;
  if (check && !check.ok) return NextResponse.json({ error: "not_event" }, { status: 400 });
  const { data, error } = await db.rpc("insight_mark", { p_user: profile.id, p_date: date, p_slot: slot, p_kind: kind, p_flow: flow, p_text: kind === "open" ? null : text });
  if (error) {
    console.error("[insight] 표시 남기기 실패", error.message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (kind === "open") {
    // 경제 능력치: Premium은 분석력, Free는 독해력(2026-12-02)
    const gains = await noteInsightOpen(profile, { date, slot, flow });
    return NextResponse.json({ marks: data, ...(gains.length ? { gains } : {}) });
  }
  // 결과 알림 신청은 표시를 남긴 뒤에(실패해도 표시는 남는다: 다음 브리핑에서 먼저 찾는 것은 그대로)
  let push: WatchPush = "off";
  try {
    const w = { date, slot: slot as "am" | "pm", flow, text: text! };
    if (kind === "follow") push = await addWatchFollow(profile, w, new Date(), check ?? undefined);
    else await removeWatchFollow(profile.id, w);
  } catch (e) {
    console.error("[insight] 결과 알림 신청 실패", (e as Error).message);
  }
  return NextResponse.json({ marks: data, push });
}
