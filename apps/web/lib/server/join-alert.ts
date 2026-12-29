import 'server-only';
import { alertDates, commonAlert, JOIN_FALLBACK, type JoinAlert } from '../join-alert';
import { savedAnchor } from './anchor';
import { db } from './db';

// 가입 페이지(/join)에 보이는 마지막 아침 알림과 그날 앵커 브리핑. 모두 이미 만들어 둔 것을 읽기만 한다:
// 로그인 전 방문 때문에 원고를 쓰거나 음성을 합성하지 않는다(누구나 여는 주소라 비용이 새지 않게).

/** 읽은 것을 다시 쓰는 시간. 짧게 둬 아침 알림이 나가면 곧 새것이 보인다 */
const TTL_MS = 60_000;
let memo: { at: number; job: Promise<JoinAlert> } | null = null;

async function sentOn(date: string): Promise<{ title: string; body: string } | null> {
  // 그날 출근길 브리핑 알림(pipeline briefingPushPath). 받은 알림 목록은 기기와 상관없이 모두에게 남는다
  const { data, error } = await db
    .from('notifications')
    .select('title,body')
    .gte('created_at', `${date}T00:00:00+09:00`)
    .lte('created_at', `${date}T23:59:59+09:00`)
    .like('path', `%slot=am&d=${date}%`)
    .limit(60);
  if (error) throw new Error(`notifications: ${error.message}`);
  return commonAlert((data ?? []) as { title: string; body: string | null }[]);
}

async function read(): Promise<JoinAlert> {
  for (const date of alertDates()) {
    const sent = await sentOn(date);
    if (!sent) continue;
    const anchor = await savedAnchor(date, 'am').catch(() => null);
    return { date, ...sent, paragraphs: anchor?.paragraphs ?? [], voice: anchor?.audio?.voice ?? null };
  }
  return JOIN_FALLBACK;
}

/** 마지막으로 나간 아침 알림. 못 읽으면 예(JOIN_FALLBACK) */
export function latestJoinAlert(): Promise<JoinAlert> {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.job;
  const job = read().catch((e) => {
    console.warn('[join] 알림 읽기 실패', String((e as Error)?.message ?? e).slice(0, 160));
    memo = null;
    return JOIN_FALLBACK;
  });
  memo = { at: Date.now(), job };
  return job;
}

/** 가입 페이지에서 들을 음성 파일 키. 알림이 나간 최근 아침 것만, 이미 만들어 둔 것만(없으면 null) */
export async function joinAudioKey(date: string): Promise<string | null> {
  if (!alertDates().includes(date)) return null;
  return (await savedAnchor(date, 'am'))?.audio?.key ?? null;
}
