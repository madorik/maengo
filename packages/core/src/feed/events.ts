import { cosine, SIMILAR_COSINE, SIMILAR_COSINE_SAME_TOPIC } from './similar';

// 큰 사건을 다룬 언론사 수를 사건 단위로 센다(2026-12-27 점검). '반도체 수출통제법'은 기사 19건이 묶음 10개로 갈라져 가장 큰 묶음도 언론사 5곳이었다.
// 묶음마다 따로 세면 하루 종일 모든 언론사가 다룬 사건이 작은 소식으로 보인다. 순수 함수

export interface EventItem {
  id: number;
  ageHours: number;
  centroid?: number[] | null;
  /** 이 묶음을 다룬 언론사 */
  outlets: ReadonlySet<string>;
}

/** 이 시간 안에 나온 묶음끼리만 한 사건으로 본다(어제 코스피 마감과 오늘 코스피 마감이 한 사건이 되지 않게) */
export const EVENT_HOURS = 18;

/** 같은 사건의 묶음인지: 시간이 가깝고 중심 벡터가 같은 사건 기준(similar.ts)에 든다 */
export function sameEvent(a: EventItem, b: EventItem): boolean {
  if (!a.centroid || !b.centroid) return false;
  const apart = Math.abs(a.ageHours - b.ageHours);
  if (apart > EVENT_HOURS) return false;
  return cosine(a.centroid, b.centroid) >= (apart <= EVENT_HOURS / 2 ? SIMILAR_COSINE_SAME_TOPIC : SIMILAR_COSINE);
}

/** 묶음마다 그 사건을 다룬 언론사 수(자기 묶음과 바로 이웃한 묶음의 합집합. 이웃의 이웃까지 잇지 않아 다른 사건으로 번지지 않는다) */
export function eventOutlets(items: readonly EventItem[]): Map<number, number> {
  const sets = items.map((x) => new Set(x.outlets));
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      if (!sameEvent(items[i]!, items[j]!)) continue;
      for (const o of items[j]!.outlets) sets[i]!.add(o);
      for (const o of items[i]!.outlets) sets[j]!.add(o);
    }
  return new Map(items.map((x, i) => [x.id, sets[i]!.size]));
}
