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

/** 최근 받은 알림(새것부터) */
export async function listNotifications(userId: string): Promise<NotificationRow[]> {
  const { data, error } = await db
    .from('notifications')
    .select('id,title,body,path,created_at,read_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(LIST_MAX);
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

/** 읽은 것으로: ids가 있으면 그것만(알림 하나를 눌렀을 때), 없으면 모두('모두 읽기') */
export async function markNotificationsRead(userId: string, ids?: number[]): Promise<void> {
  let q = db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  if (ids?.length) q = q.in('id', ids);
  const { error } = await q;
  if (error) console.warn('[notifications] 읽음 실패', error.message);
}

/**
 * 그 화면을 봤으면 그 화면 알림을 읽음으로(2026-12-08: 브리핑마다 종에 새 알림이 쌓이게 되어, 브리핑을 앱에서 바로 열어 봐도 종에 빨간 점이 남았다).
 * prefix: 알림 경로의 앞부분(@maengo/core/sections briefingPushPath·reportPath). 바꾼 뒤 남은 안 읽은 수
 */
export async function markNotificationsSeen(userId: string, prefix: string): Promise<number> {
  const { error } = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null).like('path', `${prefix}%`);
  if (error) console.warn('[notifications] 본 화면 읽음 실패', error.message);
  return unreadNotifications(userId);
}

/** 푸시를 눌러 들어왔으면 같은 알림의 목록 줄도 읽음으로(경로가 똑같은 줄) */
export async function markNotificationPathRead(userId: string, path: string): Promise<void> {
  const { error } = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null).eq('path', path);
  if (error) console.warn('[notifications] 누른 알림 읽음 실패', error.message);
}
