import 'server-only';
import { kstDate } from '@maengo/core/kst';
import { db, must } from './db';
import { briefingFreeFor, freeBriefingKey } from '../listen-free';
import { findFeedItem, markRead, todayBriefingGroups } from './feed';
import { entitlements, type Profile } from './profile';

// 소식 하나짜리 음성을 들을 수 있는지.
// - Premium(음성 듣기 플랜)은 늘 된다.
// - Free는 브리핑을 하루 한 번(그날 먼저 듣기 시작한 출근길이나 퇴근길 하나) 끝까지 듣는다(2026-12-05 사용자, lib/listen-free.ts).
//   같은 날 오전엔 '브리핑 듣기는 Premium만'으로 막았다가, Free가 들은 날 23일 중 22일이 하루 한 번이라 습관을 지키려고 하루 한 번으로 바꿨다.
// - 그 밖의 소식(그날 다른 브리핑·보관함)은 글 화면 '이 글 듣기'로 plans.daily_listens만큼, 오늘(KST) 처음 듣는 것을 센다(무료 브리핑 소식은 세지 않는다).
// 전에 들은 소식(reads.listened_at이 있음)을 다시 듣는 건 세지 않는다. 음성 파일이 이미 있어서 비용이 없다.
// 세는 기록은 음성 파일을 요청할 때 남긴다(화면이 '들음'을 보내기 전에 다른 소식을 또 열어도 서버가 막게).

export type ListenAccess = 'plan' | 'free' | null;

async function listenedRows(userId: string) {
  return must(await db.from('reads').select('cluster_id,listened_at').eq('user_id', userId).not('listened_at', 'is', null), 'reads listened') as {
    cluster_id: number;
    listened_at: string;
  }[];
}

/** 이 소식을 들을 수 있는지: 'plan'(Premium), 'free'(오늘 무료 브리핑이거나 하루 몫), null(안 됨) */
export async function itemListenAccess(profile: Profile, clusterId: number): Promise<ListenAccess> {
  const { audio, dailyListens } = entitlements(profile);
  if (audio) return 'plan';
  const [groups, rows] = await Promise.all([todayBriefingGroups(profile), listenedRows(profile.id)]);
  const today = kstDate();
  const todayRows = rows.filter((r) => kstDate(new Date(r.listened_at)) === today);
  const free = freeBriefingKey(groups, todayRows.map((r) => ({ id: r.cluster_id, at: r.listened_at })));
  if (briefingFreeFor(groups, free, clusterId)) return 'free';
  if (dailyListens <= 0) return null;
  if (rows.some((r) => r.cluster_id === clusterId)) return 'free';
  const freeIds = new Set(groups.find((g) => g.key === free)?.ids ?? []);
  const usedToday = todayRows.filter((r) => !freeIds.has(r.cluster_id)).length;
  return usedToday < dailyListens ? 'free' : null;
}

/** 음성 파일을 열기 전에: 들을 수 있으면 true. Free는 받은 소식일 때만 들음으로 남긴다(없는 번호로 몫을 쓰지 않게) */
export async function claimItemListen(profile: Profile, clusterId: number): Promise<boolean> {
  const access = await itemListenAccess(profile, clusterId);
  if (access !== 'free') return access === 'plan';
  if (!(await findFeedItem(profile, clusterId))) return false;
  await markRead(profile, clusterId, { listened: true });
  return true;
}
