import { NextResponse } from "next/server";
import { normalizePromoCode } from "@/lib/coupon";
import { redeemPromoCode } from "@/lib/server/coupon";
import { currentProfile } from "@/lib/server/session";

// 결제 페이지의 할인 코드 입력(2026-12-03, 2026-12-19 살림, lib/server/coupon.ts). POST { code } → { ok: true, title, benefit, result } | { ok: false, message }.
// Free면 결제 페이지가 쿠폰 첫 달 가격으로 바뀌고(result.kind first), 스토어 구독 중이면 그 자리에서 다음 결제일을 미룬다(extended·pending·failed)

const noStore = { headers: { "cache-control": "no-store" } };

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ ok: false, message: "로그인이 필요해요." }, { status: 401, ...noStore });
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? normalizePromoCode(body.code) : null;
  if (!code) return NextResponse.json({ ok: false, message: "코드를 다시 확인해 주세요. 영문·숫자 4자 이상이에요." }, noStore);
  try {
    return NextResponse.json(await redeemPromoCode(profile.id, code, profile.plan), noStore);
  } catch (e) {
    console.error("[coupon] 코드 입력 실패", (e as Error).message);
    return NextResponse.json({ ok: false, message: "지금은 코드를 확인하지 못했어요. 잠시 뒤 다시 해 주세요." }, { status: 500, ...noStore });
  }
}
