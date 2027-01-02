import 'server-only';
import { randomInt } from 'node:crypto';
import { normalizePromoCode, randomPromoCode } from '../coupon';
import { COUPON_BENEFITS, type CouponBenefit, isCouponBenefit } from '@maengo/core/plans';
import { applyCoupon, grantCoupon, type GrantStatus } from './coupon';
import { db, must, readAll } from './db';
import type { Profile } from './profile';

// 관리자 > 쿠폰 탭(2026-12-03, components/admin/CouponsTab.tsx). 프로모션 만들기·켜고 끄기, 할인 코드 만들기(같이 쓰는 코드·한 장짜리 묶음),
// 최근 붙은 쿠폰과 거두기, 회원 번호로 직접 주기, App Store 오퍼 코드 남은 수.
// 개인을 알아볼 수 있는 값(이메일·이름)은 보여 주지 않는다(회원 번호 앞 8자리만).

export interface PromoStat {
  id: string;
  title: string;
  benefit: string;
  couponDays: number;
  startsAt: string;
  endsAt: string | null;
  maxCoupons: number | null;
  active: boolean;
  issued: number;
  used: number;
  codes: { code: string; maxUses: number | null; uses: number }[];
}

export async function adminPromos(): Promise<PromoStat[]> {
  const [promos, cs, ks] = await Promise.all([
    db.from('promos').select('id,title,benefit,coupon_days,starts_at,ends_at,max_coupons,active').order('created_at', { ascending: false }),
    readAll<{ promo_id: string; used_at: string | null }>((f, t) => db.from('coupons').select('promo_id,used_at').order('id').range(f, t), 'coupons'),
    readAll<{ code: string; promo_id: string; max_uses: number | null; uses: number }>(
      (f, t) => db.from('promo_codes').select('code,promo_id,max_uses,uses').order('created_at', { ascending: false }).order('code').range(f, t),
      'promo_codes',
    ),
  ]);
  return (must(promos, 'promos') as Record<string, unknown>[]).map((p) => {
    const id = p.id as string;
    const mine = cs.filter((c) => c.promo_id === id);
    return {
      id,
      title: p.title as string,
      benefit: p.benefit as string,
      couponDays: p.coupon_days as number,
      startsAt: p.starts_at as string,
      endsAt: (p.ends_at as string | null) ?? null,
      maxCoupons: (p.max_coupons as number | null) ?? null,
      active: p.active as boolean,
      issued: mine.length,
      used: mine.filter((c) => c.used_at).length,
      codes: ks.filter((k) => k.promo_id === id).map((k) => ({ code: k.code, maxUses: k.max_uses, uses: k.uses })),
    };
  });
}

export async function createPromo(input: { id: string; title: string; benefit: string; couponDays: number; endsAt: string | null; maxCoupons: number | null }): Promise<string | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(input.id)) return '이름은 영문 소문자·숫자·-로 2~40자예요.';
  if (!isCouponBenefit(input.benefit)) return '혜택을 골라 주세요.';
  if (!input.title.trim()) return '쿠폰 이름을 넣어 주세요.';
  const { error } = await db.from('promos').insert({
    id: input.id,
    title: input.title.trim().slice(0, 40),
    benefit: input.benefit,
    coupon_days: Math.min(365, Math.max(1, input.couponDays || 7)),
    ends_at: input.endsAt,
    max_coupons: input.maxCoupons && input.maxCoupons > 0 ? input.maxCoupons : null,
  });
  if (error) return error.code === '23505' ? '같은 이름의 프로모션이 있어요.' : error.message;
  return null;
}

export async function setPromoActive(id: string, active: boolean): Promise<void> {
  must(await db.from('promos').update({ active }).eq('id', id), 'promos active');
}

/**
 * 코드 만들기. shared(예: THREADS50)면 그 코드 하나를 여러 사람이(한 사람 한 번), 아니면 한 장짜리 count개(앞말-무작위 8자).
 * 만든 코드 목록, 실패면 문장
 */
export async function createCodes(promoId: string, input: { shared: string } | { count: number; prefix: string }, note: string | null): Promise<{ codes: string[] } | { error: string }> {
  if ('shared' in input) {
    const code = normalizePromoCode(input.shared);
    if (!code) return { error: '코드는 영문·숫자·-로 4~32자예요.' };
    const { error } = await db.from('promo_codes').insert({ code, promo_id: promoId, max_uses: null, note });
    if (error) return { error: error.code === '23505' ? '이미 있는 코드예요.' : error.message };
    return { codes: [code] };
  }
  const count = Math.min(500, Math.max(1, Math.floor(input.count)));
  const codes = new Set<string>();
  while (codes.size < count) codes.add(randomPromoCode(input.prefix, () => randomInt(0, 1_000_000) / 1_000_000));
  const rows = [...codes].map((code) => ({ code, promo_id: promoId, max_uses: 1, note }));
  const { error } = await db.from('promo_codes').insert(rows);
  if (error) return { error: error.code === '23505' ? '겹치는 코드가 생겼어요. 다시 눌러 주세요.' : error.message };
  return { codes: [...codes] };
}

export interface CouponRow {
  id: string;
  issuedAt: string;
  member: string;
  promoId: string;
  source: 'code' | 'admin';
  code: string | null;
  state: '쓸 수 있음' | '사용함' | '기간 끝남' | '거둠' | '결제일 미룸' | '첫 결제 뒤 미룸' | '못 미룸';
}

/** 최근 붙은 쿠폰(새것부터). 회원은 번호 앞 8자리만 */
export async function recentCoupons(limit = 60): Promise<CouponRow[]> {
  const { data, error } = await db
    .from('coupons')
    .select('id,issued_at,user_id,promo_id,source,code,expires_at,used_at,revoked_at,use_for,extend_days,extend_error')
    .order('issued_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`coupons ${error.message}`);
  const now = Date.now();
  type Row = {
    id: string;
    issued_at: string;
    user_id: string;
    promo_id: string;
    source: 'code' | 'admin';
    code: string | null;
    expires_at: string;
    used_at: string | null;
    revoked_at: string | null;
    use_for: 'first' | 'extend';
    extend_days: number | null;
    extend_error: string | null;
  };
  // 결제일 미루기 쿠폰(2026-12-19): 미룸 / 체험 중이라 첫 결제 뒤 / 못 미룸(문의)
  const extendState = (r: Row): CouponRow['state'] => (r.used_at ? '결제일 미룸' : r.extend_error === 'trial' || r.extend_error?.startsWith('retry:') ? '첫 결제 뒤 미룸' : '못 미룸');
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    issuedAt: r.issued_at,
    member: r.user_id.slice(0, 8),
    promoId: r.promo_id,
    source: r.source,
    code: r.code,
    state: r.revoked_at ? '거둠' : r.use_for === 'extend' ? extendState(r) : r.used_at ? '사용함' : Date.parse(r.expires_at) > now ? '쓸 수 있음' : '기간 끝남',
  }));
}

/** 쿠폰 거두기(아직 안 쓴 것만. 쓴 쿠폰은 스토어 결제라 되돌리지 않는다) */
export async function revokeCoupon(couponId: string): Promise<void> {
  must(await db.from('coupons').update({ revoked_at: new Date().toISOString() }).eq('id', couponId).is('used_at', null), 'coupons revoke');
}

const GRANT_TEXT: Record<GrantStatus, string> = { ok: '쿠폰을 줬어요.', already: '이미 받은 회원이에요.', ended: '꺼졌거나 기간이 끝난 프로모션이에요.', sold_out: '발급 수를 다 채웠어요.' };

/** 회원 번호(전체 UUID)로 직접 주기 */
export async function grantToMember(memberId: string, promoId: string): Promise<string> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(memberId)) return '회원 번호 전체(UUID)를 넣어 주세요.';
  const { data } = await db.from('profiles').select('id,plan').eq('id', memberId.toLowerCase()).maybeSingle();
  if (!data) return '없는 회원이에요.';
  const plan = (data as { plan: Profile['plan'] }).plan;
  const id = memberId.toLowerCase();
  const g = await grantCoupon(id, promoId, 'admin');
  if (g.status !== 'ok' || !g.couponId) return GRANT_TEXT[g.status];
  // 그 회원이 스토어 구독 중이면 바로 결제일을 미룬다(2026-12-19, 코드 입력과 같다)
  const { data: promo } = await db.from('promos').select('benefit').eq('id', promoId).maybeSingle();
  const benefit = ((promo as { benefit: CouponBenefit } | null)?.benefit ?? 'first_month_half') as CouponBenefit;
  const r = await applyCoupon(id, g.couponId, benefit, plan);
  if (r.kind === 'extended') return `쿠폰을 줬고 구독 중이라 다음 결제일을 ${r.days}일 미뤘어요.`;
  if (r.kind === 'pending') return `쿠폰을 줬어요. 체험 중이라 첫 결제 뒤에 ${COUPON_BENEFITS[benefit].label} 만큼 결제일을 미뤄요.`;
  if (r.kind === 'failed') return '쿠폰을 줬지만 결제일을 미루지 못했어요(서버 기록 확인).';
  return GRANT_TEXT.ok;
}

/** App Store 오퍼 코드 남은 수와 가장 이른 만료일(혜택마다) */
export async function appleCodeStock(): Promise<{ benefit: string; free: number; assigned: number; firstExpiry: string | null }[]> {
  const rows = await readAll<{ benefit: string; expires_on: string; coupon_id: string | null }>(
    (f, t) => db.from('apple_offer_codes').select('benefit,expires_on,coupon_id').order('code').range(f, t),
    'apple_offer_codes',
  ).catch(() => []);
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const by = new Map<string, { benefit: string; free: number; assigned: number; firstExpiry: string | null }>();
  for (const r of rows) {
    const b = by.get(r.benefit) ?? { benefit: r.benefit, free: 0, assigned: 0, firstExpiry: null };
    if (r.coupon_id) b.assigned++;
    else if (r.expires_on > today) {
      b.free++;
      if (!b.firstExpiry || r.expires_on < b.firstExpiry) b.firstExpiry = r.expires_on;
    }
    by.set(r.benefit, b);
  }
  return [...by.values()];
}
