import 'server-only';
import { db } from './db';

// 받은 알림 목록(2026-12-02 사용자 '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게해줘').
// 표는 notifications(마이그레이션 20261202120000). 파이프라인이 앱 푸시를 보낼 때 한 줄씩 남기고(pipeline/src/lib/push.ts), 14일 지난 줄은 지운다(2026-12-04 30일 → 14일).
// 표가 아직 없거나 읽지 못하면 빈 목록·0으로 둔다(종과 화면이 깨지지 않게).

export interface NotificationRow {
  id: number;
  title: string;
  body: string;
  path: string | null;
  createdAt: string;
  read: boolean;
}

/** 화면에 보여 주는 개수 */
const LIST_MAX = 50;

/** 출퇴근 브리핑 알림 경로의 앞부분(@maengo/core/sections briefingPushPath '/today?from=push&slot=am&d=…') */
const BRIEFING_PATH = '/today?from=push&';

/**
 * 최근 받은 알림(새것부터). 이미 열었거나 들은 출퇴근 브리핑은 뺀다(2026-12-25 사용자 '작은 거 둘 다 고치고': 14일 동안 2,213줄 중 90%가
 * 브리핑이라 리포트·결과·긴급 알림이 묻혔다. opened_at, 마이그레이션 20261225200000). 칸이 아직 없는 DB면 예전처럼 모두
 */
export async function listNotifications(userId: string): Promise<NotificationRow[]> {
  const recent = () =>
    db
      .from('notifications')
      .select('id,title,body,path,created_at,read_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(LIST_MAX);
  let { data, error } = await recent().or(`opened_at.is.null,path.not.like."${BRIEFING_PATH}*"`);
  if (error) ({ data, error } = await recent());
  if (error) {
    console.warn('[notifications] 목록 실패', error.message);
    return [];
  }
  return ((data ?? []) as { id: number; title: string; body: string; path: string | null; created_at: string; read_at: string | null }[]).map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    path: r.path,
    createdAt: r.created_at,
    read: !!r.read_at,
  }));
}

/** 안 읽은 알림 수(종의 점) */
export async function unreadNotifications(userId: string): Promise<number> {
  const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null);
  if (error) return 0;
  return count ?? 0;
}

/** 읽은 것으로: ids가 있으면 그것만(알림 하나를 눌렀을 때, 연 것으로도), 없으면 모두('모두 읽기', 연 것으로는 하지 않는다) */
export async function markNotificationsRead(userId: string, ids?: number[]): Promise<void> {
  let q = db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  if (ids?.length) q = q.in('id', ids);
  const [{ error }] = await Promise.all([q, ids?.length ? markOpened(userId, { ids }) : null]);
  if (error) console.warn('[notifications] 읽음 실패', error.message);
}

/**
 * 그 알림을 실제로 열었다(opened_at): 열었거나 들은 브리핑은 받은 알림 목록에서 뺀다(listNotifications, 2026-12-25).
 * 읽음과 따로 둔다: 목록을 열거나 '모두 읽기'만 해도 읽음이 되어, 그것만으로 목록에서 빠지면 무엇이 왔었는지 볼 수 없다(2026-12-08 사용자).
 * 칸이 아직 없는 DB여도 읽음은 그대로 남게 실패는 넘긴다
 */
async function markOpened(userId: string, match: { ids?: number[]; path?: string; prefix?: string }): Promise<void> {
  let q = db.from('notifications').update({ opened_at: new Date().toISOString() }).eq('user_id', userId).is('opened_at', null);
  if (match.ids) q = q.in('id', match.ids);
  if (match.path) q = q.eq('path', match.path);
  if (match.prefix) q = q.like('path', `${match.prefix}%`);
  const { error } = await q;
  if (error) console.warn('[notifications] 연 알림 남기기 실패', error.message);
}

/**
 * 그 화면을 봤으면 그 화면 알림을 읽음으로(2026-12-08: 브리핑마다 종에 새 알림이 쌓이게 되어, 브리핑을 앱에서 바로 열어 봐도 종에 빨간 점이 남았다).
 * prefix: 알림 경로의 앞부분(@maengo/core/sections briefingPushPath·reportPath). 바꾼 뒤 남은 안 읽은 수
 */
export async function markNotificationsSeen(userId: string, prefix: string): Promise<number> {
  const [{ error }] = await Promise.all([
    db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null).like('path', `${prefix}%`),
    markOpened(userId, { prefix }),
  ]);
  if (error) console.warn('[notifications] 본 화면 읽음 실패', error.message);
  return unreadNotifications(userId);
}

/** 푸시를 눌러 들어왔으면 같은 알림의 목록 줄도 읽음·연 것으로(경로가 똑같은 줄) */
export async function markNotificationPathRead(userId: string, path: string): Promise<void> {
  const [{ error }] = await Promise.all([
    db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null).eq('path', path),
    markOpened(userId, { path }),
  ]);
  if (error) console.warn('[notifications] 누른 알림 읽음 실패', error.message);
}
