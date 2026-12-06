import { NextResponse, type NextRequest } from "next/server";
import { insightDetails, type BriefingInsight } from "@/lib/server/briefing-insight";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";

// 두 번째를 기다리거나 직접 받는다(AI 한 번, 10초 안팎)
export const maxDuration = 60;

/** 화면을 보낸 뒤 도는 두 번째가 보통 이 안에 끝난다. 그동안은 직접 부르지 않고 저장되길 기다린다(같은 일을 두 번 하지 않게) */
const WAIT_MS = 20_000;

/**
 * GET ?d=YYYY-MM-DD&slot=am|pm → 그 브리핑 이슈 분석의 시트 안 항목이 다 됐는지(2026-12-06 두 번에 나눠 받기, lib/server/briefing-insight.ts insightDetails).
 * 아직이면 화면 뒤에서 도는 두 번째를 잠시 기다리고, 그래도 안 되면(끊겼으면) 여기서 받는다. 답은 { done } — 화면은 done이면 새로 그린다
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const date = request.nextUrl.searchParams.get("d") ?? "";
  const slot = request.nextUrl.searchParams.get("slot");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const pending = async () => {
    const { data } = await db.from("briefing_insights").select("data->detail").eq("user_id", profile.id).eq("date", date).eq("slot", slot).maybeSingle();
    return (data as { detail?: BriefingInsight["detail"] } | null)?.detail === "pending";
  };
  const started = Date.now();
  while (await pending()) {
    if (Date.now() - started > WAIT_MS) {
      const made = await insightDetails(profile, date, slot).catch(() => null);
      return NextResponse.json({ done: !!made && made.detail !== "pending" });
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return NextResponse.json({ done: true });
}
