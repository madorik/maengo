import 'server-only';
import {
  BOOST_ANCHOR_ENDS,
  BOOST_HOURS,
  BOOST_LISTEN_TIMES,
  BOOST_MARKET_OPENS,
  BOOST_PREMIUM_VISITS,
  BOOST_PRICE_KRW,
  BOOST_REPORT_VISITS,
  type BoostAudience,
  type BoostReason,
  type BoostSignal,
  BOOST_OFF_REASONS,
  boostAgainDue,
  boostAudience,
  halfDayKey,
  listenTimes,
  offeredAfterTrial,
} from '@maengo/core/plans';
import { kstDate } from '@maengo/core/kst';
import { isInternalAccount } from './admin';
import { db } from './db';
import type { Profile } from './profile';

// 핫부스터(2026-12-01 사용자: '원가에 50% 할인 핫부스터 기능 넣자 … 타이머도 보여 줘', 뒤에 2시간·67%로, 2026-12-26 사용자 '3시간으로 늘려').
// 구독한 적 없는 Free에게. 띄우는 때: 브리핑을 3번 들었을 때(markRead), 결제 페이지에 두 번 왔을 때(/premium), 리포트에 두 번 들어왔을 때(/report, 2026-12-03 사용자 '처음 들어온 순간 뜨면 어리둥절').
// 무료 체험만 하고 결제 없이 끝난 사람도 받는다(2026-12-07 사용자 '결제 취소 예약 걸어둔 사람들한테 … 혜택줄테니까'): 앱에 다시 오면 바로 띄운다(까닭 trial_ended, core/plans boostAudience).
// 구독한 적 없는 Free가 가입한 날 뒤 다른 날 앱을 다시 열면 오늘 화면에서 한 번(2026-12-09 사용자 '재방문한 사람에게 부스터 띄우는건?', 까닭 revisit, noteRevisit).
// 1분 긴급 브리핑 미리 듣기(Free 앞부분)를 끝까지 들으면 그 자리에서(2026-12-09 사용자 '3번 띄워', 까닭 urgent, app/actions.ts noteUrgentPreviewDone).
// 증시에서 가려진 지난 날 분석을 두 번째 열었을 때(2026-12-26 사용자 '증시 메뉴에도 넣어', 까닭 market, app/actions.ts noteMarketLocked).
// Free 퇴근길 앵커 미리 듣기가 끊기는 자리에 두 번째 왔을 때(2026-12-26 사용자 '퇴근길 자리도 넣고', 까닭 anchor, app/api/anchor/heard).
// 12-09까지 구독한 적 없는 앱 사용자 49명 중 다른 날 다시 온 24명의 14명이 위 셋에 안 걸려 한 번도 못 받았다(열어서 훑어보는 사람). 다시 띄우는 건 아래 3일 규칙 그대로(쓸 때만).
// 그 시간 안에 결제하지 않고 계속 쓰면 3일(core/plans BOOST_AGAIN_DAYS, 처음 7일에서 같은 날 사용자가 3일로) 뒤 다시 쓸 때(위 셋 중 하나) 한 번 더 띄운다(2026-12-03 사용자 '결제 안 하고 계속 쓸 때도 가끔씩'). 몇 번째인지는 boosters.offers.
// 처음 보여 줄 때 3시간 타이머(core/plans BOOST_HOURS)가 시작되고, 그 안에 핫부스터 상품(체험 없음, 첫 달 ₩1,900 = 정가 대비 67%, 다음 달부터 기본 가격 — 2026-12-08부터)으로 결제할 수 있다. 표 boosters·booster_signals(마이그레이션 20261201210000).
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

type Row = { reason: BoostReason; created_at: string; expires_at: string | null; purchased_at: string | null; offers: number | null };
const COLS = 'reason,created_at,expires_at,purchased_at,offers';

const readRow = async (userId: string) => (await db.from('boosters').select(COLS).eq('user_id', userId).maybeSingle()).data as Row | null;

/** 핫부스터를 받을 수 있는 Free인지: 구독한 적 없거나, 무료 체험만 하고 결제 없이 끝났거나(core/plans boostAudience) */
async function audience(profile: Profile): Promise<BoostAudience | null> {
  if (profile.plan !== 'free') return null;
  const { data } = await db.from('subscriptions').select('status,store,current_period_end').eq('user_id', profile.id).maybeSingle();
  const sub = data as { status: string; store: string; current_period_end: string } | null;
  // 체험·구독 중이면 결제 기록까지 볼 것 없다
  if (sub && sub.status !== 'canceled') return null;
  const paid = sub ? ((await db.from('purchases').select('period_type').eq('user_id', profile.id).eq('kind', 'subscription')).data as { period_type: string | null }[] | null) : [];
  return boostAudience(sub, (paid ?? []).map((r) => r.period_type));
}

/**
 * 무료 체험만 하고 끝난 사람이 다시 왔는데 체험이 끝난 뒤의 권유가 없으면 넣는다(체험 전에 받았던 권유 줄은 이번 권유로 바꾸고 offers를 하나 올린다).
 * 두 화면이 동시에 불러도 한 번만(새 줄은 ignoreDuplicates, 바꿀 땐 그 줄의 created_at이 그대로일 때만). 그 밖은 줄 그대로
 */
async function settle(userId: string, row: Row | null, who: BoostAudience): Promise<Row | null> {
  if (who.kind !== 'trial_ended' || (row && offeredAfterTrial(row.created_at, who.endedAt))) return row;
  if (!row) await db.from('boosters').upsert({ user_id: userId, reason: 'trial_ended' }, { onConflict: 'user_id', ignoreDuplicates: true });
  else
    await db
      .from('boosters')
      .update({ reason: 'trial_ended', created_at: new Date().toISOString(), expires_at: null, offers: (row.offers ?? 1) + 1 })
      .eq('user_id', userId)
      .eq('created_at', row.created_at);
  return readRow(userId);
}

/**
 * 핫부스터를 띄울 까닭이 생겼는지 본다(실패해도 화면을 막지 않는다).
 * 이미 줄이 있으면: 아직 안 보여 줬거나 시간이 남았거나 산 사람은 그대로, 시간이 끝나고 3일이 지났으면 지금 까닭으로 다시 띄운다.
 * key: 무엇을 열었는지(증시, core/plans marketOpenKey). 마지막에 센 것과 같으면 세지 않는다
 */
export async function noteBoosterSignal(profile: Profile, kind: BoostSignal, key?: string): Promise<void> {
  // 끈 까닭(듣기)은 새로 넣지도, 끝난 권유를 다시 띄우지도 않는다(2026-12-19, core/plans BOOST_OFF_REASONS)
  if (!boosterOn(profile) || profile.plan !== 'free' || BOOST_OFF_REASONS.has(kind)) return;
  try {
    const [row, who] = await Promise.all([readRow(profile.id), audience(profile)]);
    if (!who) return;
    const have = await settle(profile.id, row, who);
    // 끈 까닭으로 들어 있고 아직 안 보인 줄은 없는 셈 치고 이번 까닭을 센다(그 줄에 막혀 리포트·결제 페이지 권유가 영영 안 뜨지 않게, 2026-12-19)
    const parked = !!have && !have.expires_at && !have.purchased_at && BOOST_OFF_REASONS.has(have.reason);
    if (have && !parked) {
      if (have.purchased_at || !boostAgainDue(have.expires_at, Date.now())) return;
      // 지난번 끝난 때(expires_at)가 그대로일 때만 바꾼다(두 화면이 동시에 불러도 한 번만)
      await db
        .from('boosters')
        .update({ reason: kind, created_at: new Date().toISOString(), expires_at: null, offers: (have.offers ?? 1) + 1 })
        .eq('user_id', profile.id)
        .eq('expires_at', have.expires_at!);
      return;
    }
    if (who.kind !== 'new') return;
    let due = false;
    if (kind === 'report') {
      const { data } = await db.from('booster_signals').select('report_visits,report_slot').eq('user_id', profile.id).maybeSingle();
      const row = data as { report_visits: number; report_slot: string | null } | null;
      const slot = halfDayKey(Date.now());
      if (row?.report_slot === slot) return; // 같은 오전/오후에 또 들어온 건 세지 않는다
      const visits = (row?.report_visits ?? 0) + 1;
      await db.from('booster_signals').upsert({ user_id: profile.id, report_visits: visits, report_slot: slot, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      due = visits >= BOOST_REPORT_VISITS;
    }
    if (kind === 'premium_visit') {
      const { data } = await db.from('booster_signals').select('premium_visits').eq('user_id', profile.id).maybeSingle();
      const visits = ((data as { premium_visits: number } | null)?.premium_visits ?? 0) + 1;
      await db.from('booster_signals').upsert({ user_id: profile.id, premium_visits: visits, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      due = visits >= BOOST_PREMIUM_VISITS;
    }
    if (kind === 'market' && key) {
      const { data } = await db.from('booster_signals').select('market_opens,market_key').eq('user_id', profile.id).maybeSingle();
      const row = data as { market_opens: number; market_key: string | null } | null;
      if (row?.market_key === key) return; // 같은 날 화면을 다시 연 건 세지 않는다
      const opens = (row?.market_opens ?? 0) + 1;
      await db.from('booster_signals').upsert({ user_id: profile.id, market_opens: opens, market_key: key, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      due = opens >= BOOST_MARKET_OPENS;
    }
    // 앵커 미리 듣기를 끝까지 들은 브리핑 수. 이번 것도 이미 남긴 뒤 부른다(app/api/anchor/heard)
    if (kind === 'anchor') {
      const { count } = await db.from('anchor_listens').select('user_id', { count: 'exact', head: true }).eq('user_id', profile.id).eq('preview', true).gte('pct', 100);
      due = (count ?? 0) >= BOOST_ANCHOR_ENDS;
    }
    // 1분 긴급 브리핑 미리 듣기를 끝까지 들음(2026-12-09): 그 순간 바로
    if (kind === 'urgent') due = true;
    if (kind === 'listen') {
      // 소식을 하나씩 들은 때(reads)와 앵커 브리핑을 들은 때(anchor_listens, 소리가 10초 넘게 남)를 같이 센다.
      // 알림을 누르면 앵커 쪽이 먼저 열려(12-06) 앵커만 듣는 사람이 많은데, 예전엔 reads만 세서 그 사람들에겐 뜨지 않았다(2026-12-12 그로스 점검)
      const [reads, anchors] = await Promise.all([
        db.from('reads').select('listened_at').eq('user_id', profile.id).not('listened_at', 'is', null).limit(500),
        db.from('anchor_listens').select('heard_at').eq('user_id', profile.id).limit(100),
      ]);
      const times = [...((reads.data ?? []) as { listened_at: string }[]).map((r) => r.listened_at), ...((anchors.data ?? []) as { heard_at: string }[]).map((r) => r.heard_at)];
      due = listenTimes(times) >= BOOST_LISTEN_TIMES;
    }
    if (due && parked) {
      await db.from('boosters').update({ reason: kind, created_at: new Date().toISOString() }).eq('user_id', profile.id).is('expires_at', null);
    } else if (due) await db.from('boosters').upsert({ user_id: profile.id, reason: kind }, { onConflict: 'user_id', ignoreDuplicates: true });
  } catch (e) {
    console.error('[booster] 신호 실패', (e as Error).message);
  }
}

/**
 * 앱을 다시 연 사람(2026-12-09): 오늘보다 앞선 날 앱을 연 적이 있으면 권유를 넣는다(지금 앱 안에서 묻고 있으니 오늘이 다른 날의 두 번째 방문이다).
 * 오늘 접속 기록은 화면을 그린 뒤에 쓰여서(app/(app)/layout.tsx recordVisit) 오늘을 세지 않고 앞선 날만 본다. 웹으로만 왔던 날은 세지 않는다
 */
async function noteRevisit(userId: string): Promise<Row | null> {
  const { data } = await db.from('visits').select('date').eq('user_id', userId).in('platform', ['ios', 'android']).lt('date', kstDate()).limit(1);
  if (!data?.length) return null;
  await db.from('boosters').upsert({ user_id: userId, reason: 'revisit' }, { onConflict: 'user_id', ignoreDuplicates: true });
  return readRow(userId);
}

/**
 * 이 사람의 핫부스터 줄(띄울 수 있는 상태일 때만). 체험·구독 중이거나 결제한 적이 생겼거나 할인으로 이미 샀으면 null.
 * 체험만 하고 끝난 사람은 여기서(앱 안 팝업이 화면을 옮길 때마다 묻는다) 바로 권유를 넣는다.
 * revisit: 앱 안 팝업이 물을 때. 줄이 없는 구독한 적 없는 Free가 다른 날 다시 왔으면 권유를 넣는다(noteRevisit)
 */
async function boosterRow(profile: Profile, opts: { revisit?: boolean } = {}): Promise<Row | null> {
  if (!boosterOn(profile) || profile.plan !== 'free') return null;
  const [found, who] = await Promise.all([readRow(profile.id), audience(profile)]);
  if (!who) return null;
  let row = await settle(profile.id, found, who);
  if (!row && who.kind === 'new' && opts.revisit && !BOOST_OFF_REASONS.has('revisit')) row = await noteRevisit(profile.id);
  // 끈 까닭(듣기·재방문)으로 들어 있지만 아직 보이지 않은(타이머 없는) 줄은 띄우지 않는다. 타이머가 흐르는 줄은 그대로(2026-12-19)
  if (row && !row.expires_at && BOOST_OFF_REASONS.has(row.reason)) return null;
  return row && !row.purchased_at ? row : null;
}

/** 타이머가 걸려 있고 아직 시간이 남은 핫부스터(결제 페이지가 가격·버튼을 할인가로 바꿀 때). 타이머를 걸지 않는다 */
export async function activeBooster(profile: Profile): Promise<ActiveBooster | null> {
  const row = await boosterRow(profile);
  if (!row?.expires_at || Date.parse(row.expires_at) <= Date.now()) return null;
  return { expiresAt: row.expires_at, priceKrw: BOOST_PRICE_KRW, reason: row.reason };
}

/** 보여 줄 수 있는 핫부스터: 시간이 남았거나 아직 타이머를 걸지 않은 것(팝업이 먼저 물어본다). inApp: 앱 안에서 물었다(다시 왔는지 본다) */
export async function boosterOffer(profile: Profile, opts: { inApp?: boolean } = {}): Promise<BoosterOffer | null> {
  const row = await boosterRow(profile, { revisit: opts.inApp });
  if (!row) return null;
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return null;
  return { expiresAt: row.expires_at, priceKrw: BOOST_PRICE_KRW, reason: row.reason };
}

/** 팝업을 처음 보여 줄 때 BOOST_HOURS(3시간) 타이머를 건다. 이미 걸려 있으면 그대로(두 화면이 동시에 불러도 먼저 건 것 하나만) */
export async function startBooster(profile: Profile): Promise<ActiveBooster | null> {
  const row = await boosterRow(profile);
  if (!row) return null;
  let expiresAt = row.expires_at;
  if (!expiresAt) {
    expiresAt = new Date(Date.now() + BOOST_HOURS * 3600_000).toISOString();
    await db.from('boosters').update({ expires_at: expiresAt }).eq('user_id', profile.id).is('expires_at', null);
    expiresAt = (await readRow(profile.id))?.expires_at ?? expiresAt;
  }
  return Date.parse(expiresAt) > Date.now() ? { expiresAt, priceKrw: BOOST_PRICE_KRW, reason: row.reason } : null;
}

/** 핫부스터 상품으로 결제했다(결제 반영 때 부른다) */
export async function markBoosterPurchased(userId: string): Promise<void> {
  await db.from('boosters').update({ purchased_at: new Date().toISOString() }).eq('user_id', userId).is('purchased_at', null);
}
