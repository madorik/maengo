import 'server-only';
import { UPDATE_NEWS_ID, updateNewsDue } from '@/lib/update-news';
import { db } from './db';

/**
 * 이 회원에게 '업데이트 소식' 팝업을 띄울지(lib/update-news.ts). 띄울 기간의 기존 회원만 기록을 읽는다.
 * 읽지 못하면(표가 없거나 실패) 띄우지 않는다: 이미 본 사람에게 또 뜨는 것보다 한 번 늦는 게 낫다
 */
export async function updateNewsFor(profile: { id: string; createdAt: number; demo: boolean }): Promise<boolean> {
  if (!updateNewsDue({ createdAt: profile.createdAt, demo: profile.demo, now: Date.now() })) return false;
  const { data, error } = await db.from('update_notices').select('user_id').eq('user_id', profile.id).eq('notice', UPDATE_NEWS_ID).maybeSingle();
  if (error) {
    console.error('update_notices', error.message);
    return false;
  }
  return !data;
}
