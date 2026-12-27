import { periodsFromNotes, type IndexPeriod } from '@maengo/core/index-period';
import { kstDate } from '@maengo/core/kst';
import { db } from './db';

// 지수의 한 주 등락을 셀 종가(2026-12-27, @maengo/core/index-period): 증시 화면이 하루 두 번 적어 두는 표 market_notes(14일)를 읽는다.
// 요약마다 부르니 10분 동안 같은 줄을 다시 쓴다(지수 여섯 × 14일, 작다). 못 읽으면 빈 배열(검사 없이 요약은 그대로 간다)

type Row = { day: string; key: string; value: number };
const CACHE_MS = 10 * 60_000;
let cache: { at: number; rows: Promise<Row[]> } | null = null;

async function readRows(): Promise<Row[]> {
  try {
    const { data, error } = await db.from('market_notes').select('day,key,value').in('key', ['kospi', 'kosdaq', 'nasdaq', 'sp500', 'dow', 'sox']);
    if (error) throw new Error(error.message);
    return (data ?? []) as Row[];
  } catch (e) {
    console.warn('[index-periods] 종가 읽기 실패', String((e as Error)?.message ?? e).slice(0, 120));
    cache = null;
    return [];
  }
}

/** 그 글이 나온 날(한국 날짜)까지의 지수 기간 등락 */
export async function indexPeriodsAt(publishedAt: string | null | undefined): Promise<IndexPeriod[]> {
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), rows: readRows() };
  const rows = await cache.rows;
  return rows.length ? periodsFromNotes(rows, kstDate(publishedAt ? new Date(publishedAt) : new Date())) : [];
}
