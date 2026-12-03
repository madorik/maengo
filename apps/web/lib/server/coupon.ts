import 'server-only';
import { COUPON_BENEFITS, type CouponBenefit, couponFirstPriceKrw } from '@maengo/core/plans';
import { APP_STORE_ID } from '../site';
import { db } from './db';
import type { Profile } from './profile';

// 할인 코드(2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자, 할인 쿠폰도 발행하고…', 같은 날 '이벤트 페이지를 만드는건 아니야,
// 그냥 프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야').
// 표 promos(쿠폰 종류)·promo_codes·coupons·apple_offer_codes(마이그레이션 20261203185500_coupons.sql).
// 결제 페이지에서 할인 코드를 넣으면(redeemPromoCode) 그 사람에게 쿠폰이 붙고, 결제 페이지가 바로 할인 가격과 쿠폰 결제 버튼으로 바뀐다.
// 혜택은 첫 달만 지금 가격의 50%(core/plans COUPON_BENEFITS, 사용자 '첫결제만'). 관리자가 회원에게 직접 줄 수도 있다(coupon-admin.ts).
// 결제: 안드로이드는 Play 혜택으로 바로, 아이폰은 App Store 오퍼 코드 화면(appleRedeemUrl, 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 한다).
// 지금 Premium인 사람은 쓸 수 없다(구독이 끝나면 쓸 수 있다). Premium 구독이 결제되면(체험 말고) 남은 쿠폰은 쓴 것으로 본다(markCouponsUsed).

export type CouponSource = 'code' | 'admin';
/** 결제 페이지가 쓰는 쿠폰 한 장 */
export interface UsableCoupon {
  id: string;
  title: string;
  benefit: CouponBenefit;
  expiresAt: string;
  /** 첫 달 가격(원, plans 표 Premium 가격 기준) */
  firstPriceKrw: number;
  /** 그다음 달부터(원) */
  priceKrw: number;
  /** Play 혜택 태그(안드로이드 결제가 이 태그의 선택지를 고른다) */
  playOfferTag: string;
}

/** 지금 쓸 수 있는 쿠폰(곧 끝나는 것부터 한 장). Premium이면 없다. priceKrw는 plans 표 Premium 가격 */
export async function usableCoupon(profile: Profile, priceKrw: number): Promise<UsableCoupon | null> {
  if (profile.plan !== 'free') return null;
  const { data } = await db
    .from('coupons')
    .select('id,expires_at,promos(title,benefit)')
    .eq('user_id', profile.id)
    .is('used_at', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  const row = data as unknown as { id: string; expires_at: string; promos: { title: string; benefit: CouponBenefit } | null } | null;
  if (!row?.promos) return null;
  const benefit = row.promos.benefit;
  return {
    id: row.id,
    title: row.promos.title,
    benefit,
    expiresAt: row.expires_at,
    firstPriceKrw: couponFirstPriceKrw(benefit, priceKrw),
    priceKrw,
    playOfferTag: COUPON_BENEFITS[benefit].playOfferTag,
  };
}

export type GrantStatus = 'ok' | 'already' | 'ended' | 'sold_out';

/** 쿠폰 한 장 주기(프로모션마다 한 사람 한 장, 기간·수량은 DB 함수 grant_coupon이 본다) */
export async function grantCoupon(userId: string, promoId: string, source: CouponSource): Promise<{ status: GrantStatus; couponId: string | null }> {
  const { data, error } = await db.rpc('grant_coupon', { p_user: userId, p_promo: promoId, p_source: source });
  if (error) throw new Error(`grant_coupon ${error.message}`);
  const row = (data as { status: GrantStatus; coupon_id: string | null }[] | null)?.[0];
  return { status: row?.status ?? 'ended', couponId: row?.coupon_id ?? null };
}

const REDEEM_TEXT: Record<string, string> = {
  not_found: '없는 코드예요. 다시 확인해 주세요.',
  used_up: '이미 사용된 코드예요.',
  already: '이미 적용한 코드예요.',
  ended: '기간이 끝난 코드예요.',
  sold_out: '준비한 쿠폰이 모두 나갔어요.',
};

/** 할인 코드 입력 → 쿠폰. 실패하면 보여 줄 문장 */
export async function redeemPromoCode(userId: string, code: string): Promise<{ ok: true; title: string } | { ok: false; message: string }> {
  const { data, error } = await db.rpc('redeem_promo_code', { p_user: userId, p_code: code });
  if (error) throw new Error(`redeem_promo_code ${error.message}`);
  const row = (data as { status: string; coupon_id: string | null; promo_id: string | null }[] | null)?.[0];
  if (row?.status !== 'ok' || !row.promo_id) return { ok: false, message: REDEEM_TEXT[row?.status ?? 'not_found'] ?? REDEEM_TEXT.not_found! };
  const { data: promo } = await db.from('promos').select('title').eq('id', row.promo_id).maybeSingle();
  return { ok: true, title: (promo as { title: string } | null)?.title ?? '쿠폰' };
}

/**
 * Premium 구독이 결제됐다(결제 반영 syncBilling, 체험은 빼고): 남은 쿠폰은 쓴 것으로.
 * 어느 가격으로 샀는지는 RevenueCat이 알려 주지 않아서 구독이 시작되면 쿠폰이 끝난 것으로 본다(쿠폰은 구독하지 않은 사람의 첫 결제용)
 */
export async function markCouponsUsed(userId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await db.from('coupons').update({ used_at: now }).eq('user_id', userId).is('used_at', null).is('revoked_at', null).gt('expires_at', now);
  if (error) console.error('[coupon] 쓴 것으로 표시 실패', error.message);
}

/**
 * 아이폰: 이 쿠폰에 App Store 오퍼 코드를 하나 붙이고(이미 붙었으면 그것) 코드가 채워진 App Store 쿠폰 화면 주소.
 * 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 해서 오퍼 코드로 받는다. 남은 코드가 없으면 null
 */
export async function appleRedeemUrl(coupon: Pick<UsableCoupon, 'id' | 'benefit'>): Promise<string | null> {
  const { data, error } = await db.rpc('take_apple_offer_code', { p_coupon: coupon.id, p_benefit: coupon.benefit });
  if (error) {
    console.error('[coupon] 오퍼 코드 붙이기 실패', error.message);
    return null;
  }
  const code = data as string | null;
  return code ? `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_STORE_ID}&code=${encodeURIComponent(code)}` : null;
}
