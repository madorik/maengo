import { NextResponse } from "next/server";
import { premiumUsage } from "@/lib/server/premium-usage";
import { currentProfile } from "@/lib/server/session";

// 해지 화면 '지금 받고 있는 혜택' 위 한 줄의 숫자(2026-12-05 분석 뒤 사용자 '남은 것도 해': 효용을 숫자로 보여 해지를 막는다, components/premium/StoreParts.tsx KeepSheet).
// 최근 2주(알림 목록이 14일만 남는다): 들은 소식 수, 들은 앵커 브리핑 수(같은 브리핑을 여러 번 틀면 한 번), 받은 결과 알림 수, 받은 1분 긴급 브리핑 수(2026-12-25). 세기는 lib/server/premium-usage.ts
const DAYS = 14;

/** GET → { listened, anchors, alerts, urgent } */
export async function GET() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const usage = await premiumUsage(profile.id, new Date(Date.now() - DAYS * 86_400_000).toISOString());
  return NextResponse.json(usage, { headers: { "cache-control": "private, no-store" } });
}
