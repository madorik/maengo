import 'server-only';
import { carryNoteOf, type CarryNote } from '@maengo/core/feed';
import { db } from './db';

/**
 * 공통 브리핑 목록에서 표시가 붙은 소식(앞서 전한 것이 바뀐 소식·출근길이 놓친 큰 소식, core/feed develop.ts)의 표시를 읽는다. 적는 쪽은 배송(pipeline/src/lib/common-feed.ts).
 * 없거나 못 읽으면 빈 것(표시 없이 예전처럼 쓴다)
 */
export async function carryNotes(date: string, slot: 'am' | 'pm'): Promise<Map<number, CarryNote>> {
  const { data, error } = await db.from('briefing_common').select('items').eq('date', date).eq('slot', slot).maybeSingle();
  if (error) {
    console.warn('[carry] 공통 목록 표시 읽기 실패', error.message);
    return new Map();
  }
  const items = (data as { items?: unknown } | null)?.items;
  return new Map(
    (Array.isArray(items) ? (items as { c?: unknown }[]) : []).flatMap((x): [number, CarryNote][] => {
      const note = carryNoteOf(x);
      return note && Number.isFinite(Number(x?.c)) ? [[Number(x.c), note]] : [];
    }),
  );
}
