import 'server-only';
import { BOOST_HOURS, BOOST_LISTEN_TIMES, BOOST_PREMIUM_VISITS, BOOST_PRICE_KRW, type BoostReason, listenTimes } from '@maengo/core/plans';
import { isInternalAccount } from './admin';
import { db } from './db';
import type { Profile } from './profile';

// 핫부스터(2026-12-01 사용자: '원가에 50% 할인 핫부스터 기능 넣자 … 타이머도 보여 줘', 뒤에 2시간·67%로).
// 구독한 적 없는 Free에게 한 번. 띄우는 때: 브리핑을 3번 넘게 들었을 때(markRead), 결제 페이지에 두 번 왔을 때(/premium), 리포트에 들어왔을 때(/report).
// 처음 보여 줄 때 2시간 타이머(core/plans BOOST_HOURS)가 시작되고, 그 안에 핫부스터 상품(체험 없음, 계속 월 ₩1,900 = 정가 대비 67%)으로 결제할 수 있다. 표 boosters·booster_signals(마이그레이션 20261201210000).
// 팝업(components/premium/BoosterPopup.tsx)은 앱 안에서, 스토어가 핫부스터 상품을 팔 때만 뜬다(iOS는 애플 승인 전엔 상품을 안 준다, 심사 환경은 준다).
// 그래서 타이머는 읽을 때(GET) 걸지 않고, 팝업이 뜰 수 있다고 확인한 뒤 따로 건다(startBooster).

export type { BoostReason };

export interface ActiveBooster {
  /** 결제할 수 있는 마지막 때(ISO) */
  expiresAt: string;
  priceKrw: number;
  /** 띄운 까닭. 팝업 문장이 이것에 맞춰 바뀐다(components/premium/BoosterPopup.tsx) */
  reason: BoostReason;
}

/** 아직 타이머를 걸지 않은(처음 보여 주기 전) 핫부스터는 expiresAt이 null */
export type BoosterOffer = Omit<ActiveBooster, 'expiresAt'> & { expiresAt: string | null };

/**
 * 핫부스터 스위치(Vercel 환경 변수 BOOSTER_ENABLED, 2026-12-01 사용자 '내부 계정만 먼저'):
 * 1이면 모두, internal이면 내부 계정만(lib/server/admin.ts isInternalAccount, 스토어 상품을 시험 결제하는 동안), 그 밖은 끔.
 * 스토어에 핫부스터 상품이 없을 때 켜면 할인을 보여 주고 결제를 못 한다(BILLING.md '핫부스터')
 */
export function boosterOn(profile: Profile): boolean {
  const v = process.env.BOOSTER_ENABLED?.trim();
  if (v === '1') return true;
  if (v === 'internal') return isInternalAccount(profile);
  return false;
}

/** 구독한 적 없는 Free인지(체험·해지도 구독한 것으로 본다) */
async function neverSubscribed(profile: Profile): Promise<boolean> {
  if (profile.plan !== 'free') return false;
  const { data } = await db.from('subscriptions').select('user_id').eq('user_id', profile.id).maybeSingle();
  return !data;
}

/**
 * 핫부스터를 띄울 까닭이 생겼는지 본다(실패해도 화면을 막지 않는다). 이미 줄이 있으면(띄웠거나 지났거나) 아무것도 안 한다
 */
export async function noteBoosterSignal(profile: Profile, kind: BoostReason): Promise<void> {
  if (!boosterOn(profile) || profile.plan !== 'free') return;
  try {
    const { data: have } = await db.from('boosters').select('user_id').eq('user_id', profile.id).maybeSingle();
    if (have || !(await neverSubscribed(profile))) return;
    let due = kind === 'report';
    if (kind === 'premium_visit') {
      const { data } = await db.from('booster_signals').select('premium_visits').eq('user_id', profile.id).maybeSingle();
      const visits = ((data as { premium_visits: number } | null)?.premium_visits ?? 0) + 1;
      await db.from('booster_signals').upsert({ user_id: profile.id, premium_visits: visits, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      due = visits >= BOOST_PREMIUM_VISITS;
    }
    if (kind === 'listen') {
      const { data } = await db.from('reads').select('listened_at').eq('user_id', profile.id).not('listened_at', 'is', null).limit(500);
      due = listenTimes(((data ?? []) as { listened_at: string }[]).map((r) => r.listened_at)) >= BOOST_LISTEN_TIMES;
    }
    if (due) await db.from('boosters').upsert({ user_id: profile.id, reason: kind }, { onConflict: 'user_id', ignoreDuplicates: true });
  } catch (e) {
    console.error('[booster] 신호 실패', (e as Error).message);
  }
}

/** 이 사람의 핫부스터 줄(띄울 수 있는 상태일 때만). 구독한 적이 생겼거나(결제·체험) 할인으로 이미 샀으면 null */
async function boosterRow(profile: Profile): Promise<{ reason: BoostReason; expires_at: string | null } | null> {
  if (!boosterOn(profile) || profile.plan !== 'free') return null;
  const { data } = await db.from('boosters').select('reason,expires_at,purchased_at').eq('user_id', profile.id).maybeSingle();
  const row = data as { reason: BoostReason; expires_at: string | null; purchased_at: string | null } | null;
  if (!row || row.purchased_at) return null;
  if (!(await neverSubscribed(profile))) return null;
  return row;
}

/** 타이머가 걸려 있고 아직 시간이 남은 핫부스터(결제 페이지가 가격·버튼을 할인가로 바꿀 때). 타이머를 걸지 않는다 */
export async function activeBooster(profile: Profile): Promise<ActiveBooster | null> {
  const row = await boosterRow(profile);
  if (!row?.expires_at || Date.parse(row.expires_at) <= Date.now()) return null;
  return { expiresAt: row.expires_at, priceKrw: BOOST_PRICE_KRW, reason: row.reason };
}

/** 보여 줄 수 있는 핫부스터: 시간이 남았거나 아직 타이머를 걸지 않은 것(팝업이 먼저 물어본다) */
export async function boosterOffer(profile: Profile): Promise<BoosterOffer | null> {
  const row = await boosterRow(profile);
  if (!row) return null;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return null;
  return { expiresAt: row.expires_at, priceKrw: BOOST_PRICE_KRW, reason: row.reason };
}

/** 팝업을 처음 보여 줄 때 BOOST_HOURS(2시간) 타이머를 건다. 이미 걸려 있으면 그대로(두 화면이 동시에 불러도 먼저 건 것 하나만) */
export async function startBooster(profile: Profile): Promise<ActiveBooster | null> {
  const row = await boosterRow(profile);
  if (!row) return null;
  let expiresAt = row.expires_at;
  if (!expiresAt) {
    expiresAt = new Date(Date.now() + BOOST_HOURS * 3600_000).toISOString();
    await db.from('boosters').update({ expires_at: expiresAt }).eq('user_id', profile.id).is('expires_at', null);
    const { data: again } = await db.from('boosters').select('expires_at').eq('user_id', profile.id).maybeSingle();
    expiresAt = (again as { expires_at: string | null } | null)?.expires_at ?? expiresAt;
  }
  return Date.parse(expiresAt) > Date.now() ? { expiresAt, priceKrw: BOOST_PRICE_KRW, reason: row.reason } : null;
}

/** 핫부스터 상품으로 결제했다(결제 반영 때 부른다) */
export async function markBoosterPurchased(userId: string): Promise<void> {
  await db.from('boosters').update({ purchased_at: new Date().toISOString() }).eq('user_id', userId).is('purchased_at', null);
}
