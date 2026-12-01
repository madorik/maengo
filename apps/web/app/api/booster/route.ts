import { NextResponse } from "next/server";
import { boosterOffer, startBooster } from "@/lib/server/booster";
import { getPlans } from "@/lib/server/plans";
import { currentProfile } from "@/lib/server/session";

// 핫부스터(2026-12-01, lib/server/booster.ts). 아래 팝업(components/premium/BoosterPopup.tsx)이 먼저 GET으로 묻고,
// 앱 스토어가 핫부스터 상품을 판다고 확인한 뒤에만 POST로 2시간 타이머를 건다(못 보여 줄 때 타이머만 흘러가지 않게)

const noStore = { headers: { "cache-control": "no-store" } };

/** 정가(취소선)는 plans 표 Premium의 list_price_krw */
const listPrice = async () => (await getPlans()).get("plus")?.listPriceKrw ?? null;

/** GET → { booster: { expiresAt(아직 안 걸었으면 null), priceKrw, reason, listPriceKrw } | null }. 타이머를 걸지 않는다 */
export async function GET() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ booster: null }, noStore);
  const booster = await boosterOffer(profile).catch(() => null);
  return NextResponse.json({ booster: booster && { ...booster, listPriceKrw: await listPrice() } }, noStore);
}

/** POST → 타이머를 건다(이미 걸려 있으면 그대로). { booster: { expiresAt, priceKrw, reason, listPriceKrw } | null } */
export async function POST() {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ booster: null }, noStore);
  const booster = await startBooster(profile).catch(() => null);
  return NextResponse.json({ booster: booster && { ...booster, listPriceKrw: await listPrice() } }, noStore);
}
