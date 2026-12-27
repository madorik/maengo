import { NextResponse, type NextRequest } from "next/server";
import { urgentFreePart, urgentWhy } from "@maengo/core/urgent";
import { entitlements } from "@/lib/server/profile";
import { currentProfile } from "@/lib/server/session";
import { readUrgent, urgentDateNow } from "@/lib/server/urgent";

// 1분 긴급 브리핑 원고(2026-12-09, lib/server/urgent.ts). 오늘 화면에 뜨는 토스트(components/app/UrgentToast.tsx)가 읽는다.
// Premium은 원고 전부, Free는 무슨 일까지(core/urgent.ts urgentFreePart: 원인 문장 앞, 2026-12-12 사용자 '이유는 프리미엄만 보게'). hidden은 다 못 본 문단 수. 음성은 api/urgent/audio
// why: 원인을 말하는 문장(원고 시트의 형광펜, 2026-12-11). 원고에 저장된 것(그날부터), 없으면 어림(core/urgent.ts urgentWhy). Free에겐 보내지 않는다(null)

const noStore = { headers: { "cache-control": "no-store" } };

/** GET ?d=YYYY-MM-DD|now → { date, level, title, outlet, time, paragraphs, hidden, preview, why } | 404(now는 204). level: 그날 보낸 가장 센 단계(번지면 올라감, 토스트가 단계마다 한 번 뜬다). now: 오늘 것이 있고 퇴근길 브리핑(17:10) 전일 때만 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const asked = request.nextUrl.searchParams.get("d") ?? "";
  if (asked !== "now" && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) return new NextResponse(null, { status: 400 });
  const date = asked === "now" ? urgentDateNow() : asked;
  // 지금 것이 없는 건 늘 있는 일이라 204(404면 오늘 화면을 열 때마다 콘솔에 오류가 남아 진짜 오류가 묻힌다, 2026-12-27 점검)
  const none = () => new NextResponse(null, { status: asked === "now" ? 204 : 404 });
  if (!date) return none();
  const alert = await readUrgent(date);
  if (!alert) return none();
  const preview = !entitlements(profile).audio;
  const all = alert.anchor.paragraphs;
  const saved = alert.anchor.why;
  const paragraphs = preview ? urgentFreePart(all, saved) : all;
  const why = preview ? null : ((saved && all.some((p) => p.includes(saved)) ? saved : urgentWhy(all)) ?? null);
  // 첫 문단을 원인 문장 앞에서 잘랐으면 그 문단도 다 못 본 것으로 센다(Free 권유가 늘 보이게)
  const hidden = all.length - paragraphs.filter((p, i) => p === all[i]).length;
  return NextResponse.json(
    { date: alert.date, level: alert.level, title: alert.title, outlet: alert.outlet, time: alert.anchor.time, paragraphs, hidden, preview, why },
    noStore,
  );
}
