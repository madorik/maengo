"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/server/admin";
import { createCodes, createPromo, grantToMember, revokeCoupon, setPromoActive } from "@/lib/server/coupon-admin";
import { requireProfile } from "@/lib/server/session";

// 관리자 > 쿠폰 탭(2026-12-03, lib/server/coupon-admin.ts). 관리자만(ADMIN_EMAILS)

async function adminOnly() {
  const profile = await requireProfile();
  if (!isAdmin(profile)) throw new Error("관리자만 할 수 있어요");
}

export type AdminResult = { ok: boolean; text: string; codes?: string[] } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function createPromoAction(_prev: AdminResult, f: FormData): Promise<AdminResult> {
  await adminOnly();
  const ends = str(f, "ends");
  const error = await createPromo({
    id: str(f, "id").toLowerCase(),
    title: str(f, "title"),
    benefit: str(f, "benefit"),
    couponDays: Number(str(f, "days")) || 7,
    endsAt: ends ? new Date(`${ends}T23:59:59+09:00`).toISOString() : null,
    maxCoupons: Number(str(f, "max")) || null,
  });
  if (error) return { ok: false, text: error };
  revalidatePath("/admin");
  return { ok: true, text: "프로모션을 만들었어요." };
}

export async function togglePromoAction(f: FormData) {
  await adminOnly();
  await setPromoActive(str(f, "id"), str(f, "active") === "1");
  revalidatePath("/admin");
}

export async function createCodesAction(_prev: AdminResult, f: FormData): Promise<AdminResult> {
  await adminOnly();
  const promoId = str(f, "promo");
  const shared = str(f, "shared");
  const note = str(f, "note") || null;
  const r = shared ? await createCodes(promoId, { shared }, note) : await createCodes(promoId, { count: Number(str(f, "count")) || 1, prefix: str(f, "prefix") }, note);
  if ("error" in r) return { ok: false, text: r.error };
  revalidatePath("/admin");
  return { ok: true, text: `코드 ${r.codes.length}개를 만들었어요.`, codes: r.codes };
}

export async function revokeCouponAction(f: FormData) {
  await adminOnly();
  await revokeCoupon(str(f, "coupon"));
  revalidatePath("/admin");
}

export async function grantCouponAction(_prev: AdminResult, f: FormData): Promise<AdminResult> {
  await adminOnly();
  const text = await grantToMember(str(f, "member"), str(f, "promo"));
  revalidatePath("/admin");
  return { ok: text === "쿠폰을 줬어요.", text };
}
