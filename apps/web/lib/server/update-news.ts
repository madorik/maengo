import 'server-only';
import { UPDATE_NEWS_ID, updateNewsKinds, updateNewsPick, type UpdateNewsKind } from '@/lib/update-news';
import { db } from './db';

/**
 * 이 회원에게 띄울 '업데이트 소식' 판(lib/update-news.ts). 띄울 기간의 회원만 기록을 읽는다.
 * 읽지 못하면(표가 없거나 실패) 띄우지 않는다: 이미 본 사람에게 또 뜨는 것보다 한 번 늦는 게 낫다
 */
export async function updateNewsFor(profile: { id: string; createdAt: number; demo: boolean; plan: string }): Promise<UpdateNewsKind | null> {
  const kinds = updateNewsKinds({ createdAt: profile.createdAt, demo: profile.demo, premium: profile.plan === 'plus', now: Date.now() });
  if (!kinds.length) return null;
  const { data, error } = await db.from('update_notices').select('notice').eq('user_id', profile.id).in('notice', Object.values(UPDATE_NEWS_ID));
  if (error) {
    console.error('update_notices', error.message);
    return null;
  }
  return updateNewsPick(kinds, new Set(data.map((r) => r.notice as string)));
}
