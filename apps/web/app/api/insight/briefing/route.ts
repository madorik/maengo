import { NextResponse, type NextRequest } from "next/server";
import { personalOn } from "@/lib/context";
import { storedBriefingInsight } from "@/lib/server/briefing-insight";
import { pastBriefingItems } from "@/lib/server/feed";
import { currentProfile } from "@/lib/server/session";
import { getUserContext } from "@/lib/server/user-context";

// 보관함 브리핑을 누르면 뜨는 이슈 시트(2026-12-05 사용자 '브리핑 누르면 이렇게 상세 페이지 뜨잖아, 똑같이 해', components/library/BriefingArchive.tsx).
// 그날 그 브리핑의 소식(오늘 화면과 같은 FeedItem)과 저장된 이슈 분석을 준다. 분석을 새로 만들지 않는다(없으면 insight null → 화면은 소식 목록을 펼친다)

/** GET ?d=YYYY-MM-DD&slot=am|pm → { items, insight, personalOff } */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const date = request.nextUrl.searchParams.get("d") ?? "";
  const slot = request.nextUrl.searchParams.get("slot");
  if (slot !== "am" && slot !== "pm") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const [items, ctx] = await Promise.all([pastBriefingItems(profile, date, slot), getUserContext(profile.id).catch(() => ({}))]);
  if (!items) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const insight = await storedBriefingInsight(profile.id, date, slot, items);
  return NextResponse.json({ items, insight, personalOff: !personalOn(ctx) }, { headers: { "cache-control": "private, no-store" } });
}
