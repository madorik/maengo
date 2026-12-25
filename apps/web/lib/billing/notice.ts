import { josa } from '@maengo/core/josa';

// 결제 안내 띠(오늘 화면 맨 위·설정 > 플랜, components/premium/BillingBanner.tsx)를 띄울지 정한다(순수 함수, 서버·테스트 공용).
// - trial_ending: 무료 체험이 이틀 안에 끝난다. 자동 결제되면 결제 전 고지, 해지 예약했으면(canceled) 계속 받을지 묻는다
//   (2026-12-25 사용자 '함께손볼곳도 해': 체험 5명 중 결제 0명, 셋은 일찍 해지 예약해 끝나기 전에 아무것도 못 봤다. 체험 동안 받은 것을 한 줄로).
//   푸시 알림은 따로(pipeline trial-reminder, 자동 결제되는 사람만)
// - past_due: 갱신 결제가 실패해 스토어가 다시 시도하는 중(유예 기간). 결제 수단을 확인하게 한다

/** 체험이 끝나기 이만큼 전부터 알린다(1~2일 전) */
export const TRIAL_NOTICE_MS = 2 * 86_400_000;

export interface SubscriptionLike {
  status: 'trial' | 'active' | 'past_due' | 'canceled';
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
  store?: string;
}

export type BillingNotice = { kind: 'trial_ending'; endsAt: string; canceled: boolean; store?: string } | { kind: 'past_due'; store?: string };

export function billingNoticeOf(sub: SubscriptionLike | null, now: Date = new Date()): BillingNotice | null {
  if (!sub) return null;
  if (sub.status === 'past_due') return { kind: 'past_due', store: sub.store };
  if (sub.status !== 'trial') return null;
  const left = Date.parse(sub.periodEnd) - now.getTime();
  return left > 0 && left <= TRIAL_NOTICE_MS ? { kind: 'trial_ending', endsAt: sub.periodEnd, canceled: sub.cancelAtPeriodEnd, store: sub.store } : null;
}

/**
 * 체험 동안 받은 것 한 줄(안내 띠, lib/server/premium-usage.ts 숫자). 하나도 없으면 null.
 * '체험 동안 결과 알림 3개, 1분 긴급 브리핑 1번을 받고, 앵커 브리핑을 4번 들었어요'
 */
export type TrialUsage = { anchors: number; alerts: number; urgent: number };

export function trialUsedLine(u: TrialUsage | null | undefined): string | null {
  if (!u) return null;
  const got = [u.alerts > 0 && `결과 알림 ${u.alerts}개`, u.urgent > 0 && `1분 긴급 브리핑 ${u.urgent}번`].filter(Boolean) as string[];
  const heard = u.anchors > 0 ? `앵커 브리핑을 ${u.anchors}번 들었어요` : null;
  if (!got.length) return heard && `체험 동안 ${heard}`;
  const recv = josa(got.join(', '), '을', '를');
  return heard ? `체험 동안 ${recv} 받고, ${heard}` : `체험 동안 ${recv} 받았어요`;
}
