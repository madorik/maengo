import 'server-only';
import { parseFxClose, type FxClose } from '@maengo/core/markets';
import { isMarketClosedDate } from '@maengo/core/kst';
import { db } from './db';

// 그날 원/달러 공식 마감 값(오후 3시 30분 기준가). 한국은행 ECOS의 '종가 15:30'은 다음 날에야 올라와 퇴근길(17:10)에는 어제까지라,
// 날마다 3시 31~47분에 들어오는 연합뉴스 외환 속보 제목('[외환] 원/달러 환율 3.5원 내린 1,335.4원(15:30 기준가)')에서 읽는다.
// 2026-12-27 확인: 12-14~24 아홉 거래일 모두 있었고 ECOS 종가와 소수 첫째 자리까지 같았다. 못 찾으면 null(부르는 쪽은 예전 값으로 간다)

const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<FxClose | null> }>();

export function fxCloseOf(date: string): Promise<FxClose | null> {
  if (isMarketClosedDate(date)) return Promise.resolve(null);
  const hit = cache.get(date);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = read(date);
  cache.set(date, { at: Date.now(), value });
  // 아직 안 들어왔으면 다음에 다시 찾는다
  void value.then((v) => {
    if (!v) cache.delete(date);
  });
  return value;
}

async function read(date: string): Promise<FxClose | null> {
  const { data, error } = await db
    .from('items')
    .select('title')
    .gte('published_at', `${date}T15:30:00+09:00`)
    .lt('published_at', `${date}T18:00:00+09:00`)
    .ilike('title', '%환율%15:30 기준가%')
    .limit(5);
  if (error) {
    console.warn('[fx-close] 외환 마감 속보 읽기 실패', error.message);
    return null;
  }
  for (const r of (data ?? []) as { title: string }[]) {
    const got = parseFxClose(r.title);
    if (got) return got;
  }
  return null;
}
