import { NextResponse, type NextRequest } from "next/server";
import { previewOf } from "@maengo/core/briefing-script";
import { anchorBriefing } from "@/lib/server/anchor";
import { currentProfile } from "@/lib/server/session";

// 미리 못 만든 원고는 이 요청에서 쓴다(루나 두 번, 십몇 초)
export const maxDuration = 120;

/**
 * GET ?d=YYYY-MM-DD&slot=am|pm → 플레이어 '앵커 브리핑' 탭의 원고(2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게').
 * Premium은 원고 전부, Free는 미리 듣기로 들려주는 첫머리만(previewOf, 나머지는 문단 수만 알려 화면이 흐리게 가린다).
 * topics는 원고에 넣은 이슈 이름 앞 둘(탭 제목 '…부터 …까지'). Free는 공통 원고(2026-12-08)라 그 원고의 이슈로, 회원 이슈 분석과 다를 수 있다
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const date = request.nextUrl.searchParams.get("d") ?? "";
  const slot = request.nextUrl.searchParams.get("slot");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const { paragraphs: script, topics } = await anchorBriefing(profile, date, slot);
    if (!script) return NextResponse.json({ paragraphs: null, topics, preview: !profile.limits.audio, hidden: 0 });
    if (profile.limits.audio) return NextResponse.json({ paragraphs: script, topics, preview: false, hidden: 0 });
    const head = previewOf(script);
    return NextResponse.json({ paragraphs: head, topics, preview: true, hidden: Math.max(1, script.length - head.length) });
  } catch (e) {
    console.error("[anchor-script] 실패", String((e as Error)?.message ?? e).slice(0, 200));
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
