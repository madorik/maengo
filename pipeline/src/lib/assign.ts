// 묶기(jobs/cluster.ts)의 붙이기 차례. DB 없이 시험할 수 있게 따로 둔다(__tests__/assign.test.ts).
import { quoteMarket, quoteWindow, sameSession } from '@maengo/core/feed';
import { add, cosine, normalize } from './vec';

export interface VecGroup {
  /** 창 안 구성원 벡터의 합. 붙을 때마다 더한다 */
  sum: number[];
  /** 창 안 구성원의 출처. 같은 출처의 글끼리는 묶지 않는다 */
  sources: Set<number>;
}

export interface PendingVec {
  id: number;
  sourceId: number | null;
  vec: number[];
}

/** 새 글은 처음 나온 지 이만큼(시간) 안인 묶음에만 붙는다 */
export const CLUSTER_SPAN_HOURS = 36;

/**
 * 이 글이 그 묶음의 때에 드는지(둘 다 ms). 2026-12-27까지는 때를 보지 않아, 며칠 이어지는 사건의 새 전개가 처음 만든 묶음에 계속 붙었다:
 * 12-25 '트럼프 "칩통제법 서명" 中 "단호대응"'(언론사 17곳)이 12-21에 만든 묶음에 붙어 나흘 지난 소식이 됐고, 사흘 치만 보는 브리핑 후보에서 아예 빠졌다.
 * 묶음은 72시간 안의 글로 이어져 '한은 이전' 묶음은 여드레를 갔다. 때가 지난 묶음과 닮은 글은 새 묶음이 되고, 이미 준 소식의 되풀이는 고를 때 거른다(deliveries.ts retold)
 */
export const inSpan = (itemAt: number, firstSeen: number): boolean => itemAt - firstSeen <= CLUSTER_SPAN_HOURS * 3_600_000;

/** 새 글이 그 묶음에 붙어도 되는 때인지: 36시간 안이고, 시세 기사면 같은 장의 묶음일 때만(core/feed/market.ts quoteWindow) */
export function canJoin(item: { title: string; at: number }, firstSeen: number): boolean {
  if (!inSpan(item.at, firstSeen)) return false;
  const w = quoteWindow(item.title, item.at);
  return !w || (w.from <= firstSeen && firstSeen < w.to);
}

/**
 * 요약이 거의 같은 두 묶음을 합쳐도 되는지(jobs/dedupe.ts). 묶을 때와 같은 기준이다.
 * 전엔 이레 안이면 합쳐, 엿새 전 묶음에 붙은 새 전개와 나흘 전 사이드카에 붙은 오늘 사이드카가 브리핑 후보(사흘 치)에서 사라졌다(2026-12-27)
 */
export function canMerge(a: { title: string; at: number }, b: { title: string; at: number }): boolean {
  return inSpan(Math.max(a.at, b.at), Math.min(a.at, b.at)) && sameSession(a, b);
}

/** 나란히 생긴 두 묶음이 이만큼 가까우면 같은 소식이다. 12-25~01-02에 준 소식끼리 재 보니 같은 소식은 0.94~0.99, 이어지는 다른 소식은 0.90까지였다 */
export const TWIN_COSINE = 0.92;
/** 같은 장의 시세 기사는 덜 가까워도 같은 소식이다(12-30 마감 기사 둘이 0.84) */
export const QUOTE_TWIN_COSINE = 0.82;

/**
 * 이미 전한 소식과 같은 소식인지(다른 묶음으로 갈라진 것). 언론사가 여럿이어도, 시세 기사여도 본다.
 * 2027-01-02 점검: 12-30 퇴근길의 '공정위, 네이버·두나무 결합 불허'(0.985)와 코스피 마감(0.84)이 12-31 출근길에 또 나갔다.
 * 앞의 것은 언론사가 여럿이라 새 전개로 봤고, 뒤의 것은 시세 기사라 아예 견주지 않았다. 때가 36시간 넘게 벌어졌거나 다른 장의 시세면 다른 소식이다(canMerge)
 */
export function isTwin(a: { title: string; at: number }, b: { title: string; at: number }, cos: number, quoteCosine = QUOTE_TWIN_COSINE): boolean {
  const quote = !!quoteMarket(a.title) && !!quoteMarket(b.title);
  return cos >= (quote ? quoteCosine : TWIN_COSINE) && canMerge(a, b);
}

/**
 * 새 글을 오래된 것부터 하나씩 가장 가까운 묶음에 붙인다(코사인 ≥ threshold, 같은 출처가 이미 있는 묶음은 건너뜀). 못 붙으면 새 묶음을 만든다.
 * 이번에 만든 새 묶음에도 다음 글이 붙을 수 있다.
 *
 * 예전에는 창 안의 기존 묶음 전부와 견줬다. 지금은 near(글마다 처음 상태에서 기준 가까이 있는 기존 묶음, DB가 고른 후보)와
 * 이번 실행에 바뀐 묶음(붙어서 중심이 움직인 기존 묶음·새 묶음)만 견준다. 결과는 같다:
 * - 기존 묶음이 처음 붙을 때는 중심이 그대로라, 붙는 글과 처음 상태 코사인이 기준 이상이어야 한다 → 그 글의 near에 들어 있다.
 * - 한 번도 안 붙은 묶음은 중심이 그대로라 near 밖이면 기준 아래 → 최댓값이 되어도 붙지 않으니 결과에 영향이 없다.
 * joinable을 주면 그 묶음에 붙어도 되는지도 본다(때가 지난 묶음·다른 장의 시세 묶음은 건너뜀, canJoin).
 * existing에는 near에 나온 기존 묶음만 넣으면 된다. pending은 오래된 것부터 정렬해서 넘긴다.
 */
export function assignPending<G extends VecGroup>(
  pending: PendingVec[],
  existing: Map<number, G>,
  near: Map<number, number[]>,
  threshold: number,
  fresh: (it: PendingVec) => G,
  joinable: (it: PendingVec, g: G) => boolean = () => true,
): { assigned: Map<number, G>; joined: number; created: G[] } {
  const centroid = new Map<G, number[]>();
  const centroidOf = (g: G) => centroid.get(g) ?? centroid.set(g, normalize(g.sum)).get(g)!;
  const changed: G[] = [];
  const isChanged = new Set<G>();
  const assigned = new Map<number, G>();
  const created: G[] = [];
  let joined = 0;
  for (const it of pending) {
    let best: G | null = null;
    let bestCos = -1;
    const consider = (g: G) => {
      if ((it.sourceId != null && g.sources.has(it.sourceId)) || !joinable(it, g)) return;
      const s = cosine(it.vec, centroidOf(g));
      if (s > bestCos) [best, bestCos] = [g, s];
    };
    for (const id of near.get(it.id) ?? []) {
      const g = existing.get(id);
      if (g && !isChanged.has(g)) consider(g);
    }
    for (const g of changed) consider(g);
    let g: G;
    if (best && bestCos >= threshold) {
      g = best;
      joined++;
    } else {
      g = fresh(it);
      created.push(g);
    }
    add(g.sum, it.vec);
    if (it.sourceId != null) g.sources.add(it.sourceId);
    centroid.set(g, normalize(g.sum));
    if (!isChanged.has(g)) {
      isChanged.add(g);
      changed.push(g);
    }
    assigned.set(it.id, g);
  }
  return { assigned, joined, created };
}

/**
 * 글이 모자라 건너뛴 묶음인지(요약 AI가 적은 skip_reason). 제목만 온 속보나 회원 전용 기사 하나로 시작한 묶음은 뒤에 다른 언론사 기사가 붙어도 계속 빠져 있었다
 * (12-21~28에 '본문이 없어 내용을 확인할 수 없는 속보예요'로 빠진 묶음에 글이 셋까지 붙음, 2026-12-28). 광고·시세표·중복으로 뺀 것은 다시 보지 않는다
 */
export const lacksBody = (reason: string | null | undefined): boolean =>
  !!reason && !/^중복/.test(reason) && !/홍보|광고|시세|종합 기사|정례/.test(reason) && /(?:본문|기사\s?내용)[^.]{0,20}(?:없|막|제한|확인할 수|볼 수)|(?:회원|구독자)\s?전용|로그인/.test(reason);
