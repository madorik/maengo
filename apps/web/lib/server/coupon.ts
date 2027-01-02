import 'server-only';
import { APPLE_COUPON_KRW, type AppleCouponKey, appleCouponOffer, COUPON_BENEFITS, type CouponBenefit, couponExtendDays, couponFirstPriceKrw } from '@maengo/core/plans';
import type { PremiumState } from '../billing/revenuecat';
import { canRetryExtend, EXTEND_LATER, extendClaim, extendWait } from '../coupon';
import { APP_STORE_ID } from '../site';
import { extendRenewal, premiumNow, RenewalError, syncBilling } from './billing';
import { db } from './db';
import type { Profile } from './profile';

// 할인 코드(2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자, 할인 쿠폰도 발행하고…', 같은 날 '이벤트 페이지를 만드는건 아니야,
// 그냥 프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야'). 2026-12-03 만들고 보류, 2026-12-19 사용자
// '내가 발급한 할인율 쿠폰 적용하면 할인된 금액으로 결제되게 하고싶어'로 살림.
// 표 promos(쿠폰 종류)·promo_codes·coupons·apple_offer_codes(마이그레이션 20261219120000_coupons.sql).
// 혜택은 첫 달 50%·한 달 무료(core/plans COUPON_BENEFITS, 같은 날 '한달 무료 쿠폰이라던가 50% 쿠폰'). 관리자가 회원에게 직접 줄 수도 있다(coupon-admin.ts).
// 어디에 쓰나(같은 날 '다음달 결제에 사용할수도있고 첫결제에 사용할수도있고' → 첫 결제는 '첫 결제만', 구독 중이면 '결제일 미루기'):
//   - Free(처음·다시 구독): 결제 페이지 가격과 버튼이 쿠폰 첫 달 가격으로 바뀐다. 안드로이드는 Play 혜택으로 바로,
//     아이폰은 App Store 오퍼 코드 화면(appleRedeemUrl, 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 한다). 구독이 시작되면 쓴 것(markCouponsUsed)
//   - 스토어 구독 중: 코드를 넣는 그 자리에서 다음 결제일을 미룬다(applyCoupon → 한 달 무료 = 한 달, 50% = 15일, RevenueCat).
//     체험 중·결제 재시도 중이면 애플이 못 미루게 해서 첫 결제가 된 뒤 결제 반영 때 미룬다(retryCouponExtends)

export type CouponSource = 'code' | 'admin';
/** 결제 페이지가 쓰는 쿠폰 한 장(Free, 첫 결제용) */
export interface UsableCoupon {
  id: string;
  title: string;
  benefit: CouponBenefit;
  expiresAt: string;
  /** 첫 달 가격(원, Play 혜택과 같은 지금 가격의 비율. 아이폰은 appleRedeemUrl이 그 코드의 가격을 따로 준다) */
  firstPriceKrw: number;
  /** 그다음 달부터(원) */
  priceKrw: number;
  /** Play 혜택 태그(안드로이드 결제가 이 태그의 선택지를 고른다) */
  playOfferTag: string;
}

/** 지금 쓸 수 있는 첫 결제용 쿠폰(곧 끝나는 것부터 한 장). Free만. priceKrw는 plans 표 Premium 가격 */
export async function usableCoupon(profile: Profile, priceKrw: number): Promise<UsableCoupon | null> {
  if (profile.plan !== 'free') return null;
  const { data } = await db
    .from('coupons')
    .select('id,expires_at,promos(title,benefit)')
    .eq('user_id', profile.id)
    .eq('use_for', 'first')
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

/** 구독 중인 사람의 결제일 미루기 쿠폰 가운데 아직 못 미룬 것(체험 중이라 기다림·실패). 결제 페이지 안내용 */
export interface PendingExtend {
  title: string;
  benefit: CouponBenefit;
  /** 체험 중이라 첫 결제 뒤에 미룸 / 잠깐 안 돼서 다음 결제 뒤에 다시 미룸 / 못 미룸(문의) */
  reason: 'trial' | 'retry' | 'failed';
}
export async function pendingExtend(userId: string): Promise<PendingExtend | null> {
  const { data } = await db
    .from('coupons')
    .select('extend_error,promos(title,benefit)')
    .eq('user_id', userId)
    .eq('use_for', 'extend')
    .is('used_at', null)
    .is('revoked_at', null)
    .order('issued_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as unknown as { extend_error: string | null; promos: { title: string; benefit: CouponBenefit } | null } | null;
  if (!row?.promos) return null;
  return { title: row.promos.title, benefit: row.promos.benefit, reason: extendWait(row.extend_error) };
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

/** 쿠폰을 붙인 결과. first: 결제 페이지가 쿠폰 가격으로 바뀐다 / extended: 다음 결제일을 미뤘다 / pending: 체험이 끝나고 첫 결제 뒤에 미룬다 / failed: 못 미뤘다 */
export type ApplyResult =
  | { kind: 'first' }
  | { kind: 'extended'; days: number; until: string }
  | { kind: 'pending' }
  | { kind: 'failed'; message: string };

/** 할인 코드 입력 → 쿠폰 → 지금 구독 상태에 맞게 쓴다(applyCoupon). 실패하면 보여 줄 문장 */
export async function redeemPromoCode(
  userId: string,
  code: string,
  plan: Profile['plan'],
): Promise<{ ok: true; title: string; benefit: CouponBenefit; result: ApplyResult } | { ok: false; message: string }> {
  const { data, error } = await db.rpc('redeem_promo_code', { p_user: userId, p_code: code });
  if (error) throw new Error(`redeem_promo_code ${error.message}`);
  const row = (data as { status: string; coupon_id: string | null; promo_id: string | null }[] | null)?.[0];
  if (row?.status !== 'ok' || !row.promo_id || !row.coupon_id) return { ok: false, message: REDEEM_TEXT[row?.status ?? 'not_found'] ?? REDEEM_TEXT.not_found! };
  const { data: promo } = await db.from('promos').select('title,benefit').eq('id', row.promo_id).maybeSingle();
  const p = promo as { title: string; benefit: CouponBenefit } | null;
  const benefit = p?.benefit ?? 'first_month_half';
  return { ok: true, title: p?.title ?? '쿠폰', benefit, result: await applyCoupon(userId, row.coupon_id, benefit, plan) };
}

/**
 * 붙은 쿠폰을 지금 구독 상태에 맞게 쓴다(코드 입력·관리자가 직접 줄 때).
 * 스토어 구독(앱스토어·Play) 중이 아니면 첫 결제용으로 둔다. 구독 중이면 결제일 미루기로 바꾸고 바로 미룬다(체험 중·결제 재시도 중이면 기다림).
 * Free면 RevenueCat을 읽지 않는다(Premium이 아니면 미룰 구독도 없다)
 */
export async function applyCoupon(userId: string, couponId: string, benefit: CouponBenefit, plan: Profile['plan']): Promise<ApplyResult> {
  if (plan === 'free') return { kind: 'first' };
  let p: PremiumState | null = null;
  try {
    p = await premiumNow(userId);
  } catch (e) {
    console.error('[coupon] 구독 상태 읽기 실패', (e as Error).message);
    // 못 읽은 것을 '구독 안 함'으로 치면 첫 결제용으로 남아, 다음 결제가 반영될 때 아무것도 못 받고 쓴 것이 된다(2027-01-02 점검).
    // 우리 기록에 스토어 구독이 있으면 결제일 미루기로 두고 다음 결제 반영 때 다시 미룬다(retryCouponExtends)
    const { data } = await db.from('subscriptions').select('store,status').eq('user_id', userId).maybeSingle();
    const sub = data as { store: string; status: string } | null;
    if (sub && sub.status !== 'canceled' && (sub.store === 'app_store' || sub.store === 'play')) {
      await db.from('coupons').update({ use_for: 'extend', extend_error: `retry:${(e as Error).message.slice(0, 300)}` }).eq('id', couponId);
      return { kind: 'failed', message: EXTEND_LATER };
    }
  }
  if (!p?.active || (p.store !== 'app_store' && p.store !== 'play')) return { kind: 'first' };
  await db.from('coupons').update({ use_for: 'extend', extend_error: extendClaim(Date.now()) }).eq('id', couponId);
  if (p.trial || p.billingIssue) {
    await db.from('coupons').update({ extend_error: 'trial' }).eq('id', couponId);
    return { kind: 'pending' };
  }
  return extendWith(userId, couponId, benefit, p);
}

/** 쿠폰 하나로 다음 결제일을 미룬다. 됐으면 쓴 것으로 하고 RevenueCat을 다시 읽어 우리 쪽 기한도 맞춘다 */
async function extendWith(userId: string, couponId: string, benefit: CouponBenefit, p: PremiumState): Promise<ApplyResult> {
  const days = couponExtendDays(benefit, p.until ?? new Date().toISOString());
  try {
    await extendRenewal(userId, p, days);
  } catch (e) {
    const err = e instanceof RenewalError ? e : null;
    const detail = (e as Error).message.slice(0, 300);
    console.error('[coupon] 결제일 미루기 실패', detail);
    // 다시 해도 같은 실패(애플 한 해 두 번 넘음 등)면 failed로 두고 문의로, 잠깐의 실패면 다음 결제 반영 때 다시
    await db.from('coupons').update({ extend_error: err?.permanent ? `failed:${detail}` : `retry:${detail}` }).eq('id', couponId);
    return { kind: 'failed', message: err?.permanent ? '다음 결제일을 미루지 못했어요. 문의하기로 알려 주시면 바로 도와 드릴게요.' : EXTEND_LATER };
  }
  const now = new Date().toISOString();
  await db.from('coupons').update({ used_at: now, extended_at: now, extend_days: days, extend_error: null }).eq('id', couponId);
  await syncBilling(userId, 'coupon_extend', { noCoupon: true }).catch(() => {});
  const until = p.until ? new Date(Date.parse(p.until) + days * 86_400_000).toISOString() : now;
  return { kind: 'extended', days, until };
}

/**
 * 결제 반영(syncBilling) 때: 체험 중이라 기다리던 결제일 미루기 쿠폰·잠깐 실패한 것을 다시 미룬다(첫 결제가 된 뒤, 결제 재시도 중이 아닐 때만 불린다).
 * 다시 해도 같은 실패(failed:)는 건드리지 않는다
 */
export async function retryCouponExtends(userId: string, p: PremiumState): Promise<void> {
  const { data } = await db
    .from('coupons')
    .select('id,extend_error,promos(benefit)')
    .eq('user_id', userId)
    .eq('use_for', 'extend')
    .is('used_at', null)
    .is('revoked_at', null);
  const rows = (data ?? []) as unknown as { id: string; extend_error: string | null; promos: { benefit: CouponBenefit } | null }[];
  for (const r of rows) {
    if (!r.promos || !canRetryExtend(r.extend_error, Date.now())) continue;
    // 먼저 맡은 쪽만 미룬다: 결제 알림 둘이 같이 오거나, 미루자마자 스토어의 '결제일 바뀜' 알림이 오면 두 번 미뤄질 수 있다(2027-01-02 점검)
    const claim = db.from('coupons').update({ extend_error: extendClaim(Date.now()) }).eq('id', r.id).is('used_at', null);
    const { data: mine } = await (r.extend_error === null ? claim.is('extend_error', null) : claim.eq('extend_error', r.extend_error)).select('id');
    if (!mine?.length) return;
    await extendWith(userId, r.id, r.promos.benefit, p);
    // 한 번에 하나만(두 장이면 다음 결제 반영 때 그다음 것): 미룬 뒤의 결제일을 다시 읽어야 정확하다
    return;
  }
}

/**
 * Premium 구독이 시작됐다(결제 반영 syncBilling, 쿠폰 한 달 무료의 체험 기간 포함): 첫 결제용으로 남은 쿠폰은 쓴 것으로.
 * 어느 가격으로 샀는지는 RevenueCat이 알려 주지 않아서 구독이 시작되면 끝난 것으로 본다(결제일 미루기 쿠폰은 건드리지 않는다)
 */
export async function markCouponsUsed(userId: string): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await db
    .from('coupons')
    .update({ used_at: now })
    .eq('user_id', userId)
    .eq('use_for', 'first')
    .is('used_at', null)
    .is('revoked_at', null)
    .gt('expires_at', now);
  if (error) console.error('[coupon] 쓴 것으로 표시 실패', error.message);
}

/**
 * 아이폰: 이 쿠폰에 App Store 오퍼 코드를 하나 붙이고(이미 붙었으면 그것) 코드가 채워진 App Store 쿠폰 화면 주소와 그 코드의 첫 달 가격.
 * 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 해서 오퍼 코드로 받는다. 묶음은 혜택과 지금 가격으로 고른다(core/plans appleCouponOffer).
 * 남은 코드가 없으면 null
 */
export async function appleRedeemUrl(coupon: Pick<UsableCoupon, 'id' | 'benefit'>): Promise<{ url: string; firstPriceKrw: number } | null> {
  const offer = appleCouponOffer(coupon.benefit);
  const { data, error } = await db.rpc('take_apple_offer_code', { p_coupon: coupon.id, p_benefit: offer.key });
  if (error) {
    console.error('[coupon] 오퍼 코드 붙이기 실패', error.message);
    return null;
  }
  const row = (data as { code: string; benefit: string }[] | null)?.[0];
  if (!row?.code) return null;
  // 12월에 붙은 ₩1,900 코드는 1월에 열어도 그 가격(코드마다 애플 가격이 정해져 있다)
  const firstPriceKrw = row.benefit in APPLE_COUPON_KRW ? APPLE_COUPON_KRW[row.benefit as AppleCouponKey] : offer.firstPriceKrw;
  return { url: `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_STORE_ID}&code=${encodeURIComponent(row.code)}`, firstPriceKrw };
}
