import { NextResponse } from "next/server";
import { isAppUserAgent } from "@/lib/app-client";
import { boosterOffer, startBooster } from "@/lib/server/booster";
import { getPlans } from "@/lib/server/plans";
import { currentProfile } from "@/lib/server/session";

// 핫부스터(2026-12-01, lib/server/booster.ts). 아래 팝업(components/premium/BoosterPopup.tsx)이 먼저 GET으로 묻고,
// 앱 스토어가 핫부스터 상품을 판다고 확인한 뒤에만 POST로 2시간 타이머를 건다(못 보여 줄 때 타이머만 흘러가지 않게)

const noStore = { headers: { "cache-control": "no-store" } };

/**
 * 가격 계단(2026-12-03 사용자 '5,800원 → 3,800원 → 1,900원까지 할인되고 있다는 느낌'): 정가(plans 표 Premium의 list_price_krw)
 * → 지금 Premium 가격(price_krw) → 핫부스터 가격. 둘 다 실제 가격이다
 */
const prices = async () => {
  const plus = (await getPlans()).get("plus");
  return { listPriceKrw: plus?.listPriceKrw ?? null, nowPriceKrw: plus?.priceKrw ?? null };
};

/**
 * GET → { booster: { expiresAt(아직 안 걸었으면 null), priceKrw, reason, listPriceKrw, nowPriceKrw } | null }. 타이머를 걸지 않는다.
 * 앱 안에서 물으면 다른 날 다시 온 사람인지도 본다(까닭 revisit, 2026-12-09)
 */
export async function GET(req: Request) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ booster: null }, noStore);
  const booster = await boosterOffer(profile, { inApp: isAppUserAgent(req.headers.get("user-agent")) }).catch(() => null);
  return NextResponse.json({ booster: booster && { ...booster, ...(await prices()) } }, noStore);
}

/** POST → 타이머를 건다(이미 걸려 있으면 그대로). { booster: { expiresAt, priceKrw, reason, listPriceKrw, nowPriceKrw } | null } */
export async function POST() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ booster: null }, noStore);
  const booster = await startBooster(profile).catch(() => null);
  return NextResponse.json({ booster: booster && { ...booster, ...(await prices()) } }, noStore);
}
