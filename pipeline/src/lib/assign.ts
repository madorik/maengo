// 묶기(jobs/cluster.ts)의 붙이기 차례. DB 없이 시험할 수 있게 따로 둔다(__tests__/assign.test.ts).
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

/**
 * 새 글을 오래된 것부터 하나씩 가장 가까운 묶음에 붙인다(코사인 ≥ threshold, 같은 출처가 이미 있는 묶음은 건너뜀). 못 붙으면 새 묶음을 만든다.
 * 이번에 만든 새 묶음에도 다음 글이 붙을 수 있다.
 *
 * 예전에는 창 안의 기존 묶음 전부와 견줬다. 지금은 near(글마다 처음 상태에서 기준 가까이 있는 기존 묶음, DB가 고른 후보)와
 * 이번 실행에 바뀐 묶음(붙어서 중심이 움직인 기존 묶음·새 묶음)만 견준다. 결과는 같다:
 * - 기존 묶음이 처음 붙을 때는 중심이 그대로라, 붙는 글과 처음 상태 코사인이 기준 이상이어야 한다 → 그 글의 near에 들어 있다.
 * - 한 번도 안 붙은 묶음은 중심이 그대로라 near 밖이면 기준 아래 → 최댓값이 되어도 붙지 않으니 결과에 영향이 없다.
 * existing에는 near에 나온 기존 묶음만 넣으면 된다. pending은 오래된 것부터 정렬해서 넘긴다.
 */
export function assignPending<G extends VecGroup>(
  pending: PendingVec[],
  existing: Map<number, G>,
  near: Map<number, number[]>,
  threshold: number,
  fresh: (it: PendingVec) => G,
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
      if (it.sourceId != null && g.sources.has(it.sourceId)) return;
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
