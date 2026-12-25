import { briefingSlot } from '@maengo/core/sections';
import { kstDate } from '@maengo/core/kst';
import { db } from './db';

/**
 * 그 회원이 since(ISO) 뒤로 받은 Premium 혜택 숫자. 해지 화면 '지금 받고 있는 혜택' 위 한 줄(최근 2주, app/api/premium/usage)과
 * 체험이 끝나기 전 안내 띠의 '체험 동안 받은 것'(2026-12-25 사용자 '함께손볼곳도 해', components/premium/BillingBanner.tsx)이 같이 쓴다.
 * - listened: 들은 소식 수(reads.listened_at)
 * - anchors: 들은 앵커 브리핑 수(같은 브리핑을 여러 번 틀면 한 번, usage_log anchor_play)
 * - alerts: 받은 결과 알림 수(알림 목록 notifications, 경로 ?from=result)
 * - urgent: 받은 1분 긴급 브리핑 수(알림 목록, 경로 ?from=breaking)
 * 알림 목록은 30일만 남아 since가 그보다 앞이면 알림 숫자는 30일치다
 */
export interface PremiumUsage {
  listened: number;
  anchors: number;
  alerts: number;
  urgent: number;
}

export async function premiumUsage(userId: string, since: string): Promise<PremiumUsage> {
  const [listened, plays, alerts, urgent] = await Promise.all([
    db.from('reads').select('cluster_id', { count: 'exact', head: true }).eq('user_id', userId).gte('listened_at', since),
    db.from('usage_log').select('at').eq('user_id', userId).eq('kind', 'anchor_play').gte('at', since),
    db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).like('path', '%from=result%').gte('created_at', since),
    db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).like('path', '%from=breaking%').gte('created_at', since),
  ]);
  // 같은 브리핑(날짜·출근길/퇴근길)을 여러 번 틀어도 한 번
  const anchors = new Set(((plays.data ?? []) as { at: string }[]).map((r) => `${kstDate(new Date(r.at))}|${briefingSlot(new Date(r.at))}`)).size;
  return { listened: listened.count ?? 0, anchors, alerts: alerts.count ?? 0, urgent: urgent.count ?? 0 };
}
