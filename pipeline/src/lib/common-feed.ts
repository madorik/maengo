import { carryNoteOf, storedCarry, type CarryNote } from '@maengo/core/feed';
import { addDays } from '@maengo/core/kst';
import { db } from './db';

// 공통 브리핑의 소식 목록(2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘', core/sections.ts COMMON_BRIEFING).
// 배송(deliveries.ts)이 그날 그 브리핑마다 한 번 골라 briefing_common에 적고, 회원마다 같은 목록을 feeds에 넣는다.
// 웹의 '오늘 맹고 받기'(instant.ts)와 배송이 못 만든 날의 오늘 피드(웹 lib/server/feed.ts)도 이 목록을 옮겨 쓴다.
// 표가 없거나(마이그레이션 20261224120000 전) 읽다 실패하면 undefined: 부르는 쪽이 회원마다 고르는 예전 방식으로 간다.

export type Slot = 'am' | 'pm';

/** 공통 목록의 소식 하나(보여 줄 차례대로) */
export interface CommonItem {
  clusterId: number;
  topicId: string;
  /** 앞서 전한 것이 바뀐 소식·아침에 못 전한 큰 소식이면 그 표시(2026-12-28). 글을 쓰는 쪽(웹)이 읽는다 */
  carry?: CarryNote;
}

type Stored = { c: number; t: string };

const itemsOf = (v: unknown): CommonItem[] =>
  (Array.isArray(v) ? (v as Stored[]) : [])
    .map((x) => {
      const carry = carryNoteOf(x);
      return { clusterId: Number(x?.c), topicId: String(x?.t ?? ''), ...(carry ? { carry } : {}) };
    })
    .filter((x) => Number.isFinite(x.clusterId) && x.topicId);

/** 그날 그 브리핑의 공통 목록. 아직 없으면 null, 표를 못 읽으면 undefined */
export async function readCommonFeed(date: string, slot: Slot): Promise<CommonItem[] | null | undefined> {
  const { data, error } = await db.from('briefing_common').select('items').eq('date', date).eq('slot', slot).maybeSingle();
  if (error) {
    console.warn('[common] 공통 목록 읽기 실패', error.message);
    return undefined;
  }
  const items = itemsOf((data as { items?: unknown } | null)?.items);
  return items.length ? items : null;
}

/** 공통 목록을 적는다. 이미 있으면(먼저 적은 쪽) 그것을 돌려준다. 못 적으면 받은 목록 그대로 */
export async function saveCommonFeed(date: string, slot: Slot, items: CommonItem[]): Promise<CommonItem[]> {
  const { error } = await db
    .from('briefing_common')
    .upsert({ date, slot, items: items.map((x) => ({ c: x.clusterId, t: x.topicId, ...storedCarry(x.carry) })) }, { onConflict: 'date,slot', ignoreDuplicates: true });
  if (error) {
    console.error('[common] 공통 목록 저장 실패', error.message);
    return items;
  }
  return (await readCommonFeed(date, slot)) || items;
}

/** 최근 공통 목록(date 앞 days일부터 date까지). 지난 날 받은 소식을 다시 고르지 않으려고 쓴다. 못 읽으면 빈 배열 */
export async function recentCommonFeeds(date: string, days: number): Promise<{ date: string; slot: Slot; items: CommonItem[] }[]> {
  const { data, error } = await db.from('briefing_common').select('date,slot,items').gte('date', addDays(date, -days)).lte('date', date);
  if (error) {
    console.warn('[common] 최근 공통 목록 읽기 실패', error.message);
    return [];
  }
  return ((data ?? []) as { date: string; slot: Slot; items: unknown }[])
    .map((r) => ({ date: r.date, slot: r.slot, items: itemsOf(r.items) }))
    .sort((a, b) => (a.date === b.date ? (a.slot < b.slot ? -1 : 1) : a.date < b.date ? -1 : 1));
}
