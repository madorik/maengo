import { NextResponse, type NextRequest } from "next/server";
import { previewOf } from "@maengo/core/briefing-script";
import { urgentWhy } from "@maengo/core/urgent";
import { entitlements } from "@/lib/server/profile";
import { currentProfile } from "@/lib/server/session";
import { readUrgent, urgentDateNow } from "@/lib/server/urgent";

// 1분 긴급 브리핑 원고(2026-12-09, lib/server/urgent.ts). 오늘 화면에 뜨는 토스트(components/app/UrgentToast.tsx)가 읽는다.
// Premium은 원고 전부, Free는 첫머리만(나머지 문단 수 hidden). 음성은 api/urgent/audio
// why: 원인을 말하는 문장(원고 시트의 형광펜, 2026-12-11). 원고에 저장된 것(그날부터), 없으면 어림(core/urgent.ts urgentWhy). 보이는 원고에 없으면 null

const noStore = { headers: { "cache-control": "no-store" } };

/** GET ?d=YYYY-MM-DD|now → { date, title, outlet, time, paragraphs, hidden, preview, why } | 404. now: 오늘 것이 있고 퇴근길 브리핑(17:10) 전일 때만 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const asked = request.nextUrl.searchParams.get("d") ?? "";
  if (asked !== "now" && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) return new NextResponse(null, { status: 400 });
  const date = asked === "now" ? urgentDateNow() : asked;
  if (!date) return new NextResponse(null, { status: 404 });
  const alert = await readUrgent(date);
  if (!alert) return new NextResponse(null, { status: 404 });
  const preview = !entitlements(profile).audio;
  const all = alert.anchor.paragraphs;
  const paragraphs = preview ? previewOf(all) : all;
  const saved = alert.anchor.why;
  const why = (saved && paragraphs.some((p) => p.includes(saved)) ? saved : urgentWhy(paragraphs)) ?? null;
  return NextResponse.json(
    { date: alert.date, title: alert.title, outlet: alert.outlet, time: alert.anchor.time, paragraphs, hidden: Math.max(0, all.length - paragraphs.length), preview, why },
    noStore,
  );
}
