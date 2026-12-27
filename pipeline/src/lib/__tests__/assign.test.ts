import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignPending, CLUSTER_SPAN_HOURS, inSpan, type PendingVec, type VecGroup } from '../assign';
import { add, cosine, normalize } from '../vec';

// 같은 씨앗이면 같은 수열(시험이 매번 같게)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const DIM = 12;
const THRESHOLD = 0.82;

/** 몇 개의 '사건' 방향 둘레에 흩뿌린 단위 벡터. 같은 사건이면 코사인이 기준 근처에 몰리게 */
function makeCase(seed: number) {
  const r = rng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  const topics = Array.from({ length: 6 }, () => normalize(Array.from({ length: DIM }, gauss)));
  const around = () => {
    const t = topics[Math.floor(r() * topics.length)]!;
    const spread = 0.25 + r() * 0.35;
    return normalize(t.map((x) => x + spread * gauss() / Math.sqrt(DIM)));
  };
  const existing = Array.from({ length: 25 }, (_, k) => {
    const members = Array.from({ length: 1 + Math.floor(r() * 4) }, () => ({ vec: around(), source: Math.floor(r() * 5) }));
    return { id: 1000 + k, members };
  });
  const pending: PendingVec[] = Array.from({ length: 60 }, (_, k) => ({ id: k + 1, sourceId: r() < 0.1 ? null : Math.floor(r() * 5), vec: around() }));
  return { existing, pending };
}

type G = VecGroup & { id: number | null; first: number };

function groupsOf(existing: ReturnType<typeof makeCase>['existing']): G[] {
  return existing.map((e) => {
    const sum = new Array(DIM).fill(0);
    for (const m of e.members) add(sum, m.vec);
    return { id: e.id, sum, sources: new Set(e.members.map((m) => m.source)), first: -1 };
  });
}

/** 예전 방식: 창 안의 기존 묶음 전부·새 묶음 전부와 견준다(jobs/cluster.ts 2026-12-25 이전) */
function reference(existing: ReturnType<typeof makeCase>['existing'], pending: PendingVec[]) {
  const groups = groupsOf(existing);
  const centroids = new Map<G, number[]>(groups.map((g) => [g, normalize(g.sum)]));
  const out = new Map<number, string>();
  for (const it of pending) {
    let best: G | null = null;
    let bestCos = -1;
    for (const [g, c] of centroids) {
      if (it.sourceId != null && g.sources.has(it.sourceId)) continue;
      const s = cosine(it.vec, c);
      if (s > bestCos) [best, bestCos] = [g, s];
    }
    let g: G;
    if (best && bestCos >= THRESHOLD) g = best;
    else {
      g = { id: null, sum: new Array(DIM).fill(0), sources: new Set(), first: it.id };
      groups.push(g);
    }
    add(g.sum, it.vec);
    if (it.sourceId != null) g.sources.add(it.sourceId);
    centroids.set(g, normalize(g.sum));
    out.set(it.id, g.id != null ? `e${g.id}` : `n${g.first}`);
  }
  return out;
}

/** 지금 방식: 처음 상태에서 기준 - margin 이상인 기존 묶음만 후보(DB의 cluster_candidates와 같은 고르기) */
function candidates(existing: ReturnType<typeof makeCase>['existing'], pending: PendingVec[], margin: number) {
  const groups = groupsOf(existing);
  const near = new Map<number, number[]>();
  const used = new Map<number, G>();
  for (const it of pending) {
    for (const g of groups) {
      if (cosine(it.vec, normalize(g.sum)) < THRESHOLD - margin) continue;
      (near.get(it.id) ?? near.set(it.id, []).get(it.id)!).push(g.id!);
      used.set(g.id!, g);
    }
  }
  const { assigned, joined, created } = assignPending(pending, used, near, THRESHOLD, (it) => ({ id: null, sum: new Array(DIM).fill(0), sources: new Set<number>(), first: it.id }));
  const out = new Map<number, string>();
  for (const [itemId, g] of assigned) out.set(itemId, g.id != null ? `e${g.id}` : `n${g.first}`);
  return { out, joined, created, used: used.size };
}

test('후보만 견줘도 예전(전부 견주기)과 붙는 곳이 같다: 여백 0', () => {
  let joinedTotal = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { existing, pending } = makeCase(seed);
    const ref = reference(existing, pending);
    const got = candidates(existing, pending, 0);
    assert.deepEqual(got.out, ref, `seed ${seed}`);
    joinedTotal += got.joined;
  }
  // 시험이 의미 있으려면 기존 묶음에 붙는 경우가 꽤 있어야 한다
  assert.ok(joinedTotal > 1000, `붙은 글 ${joinedTotal}`);
});

test('후보만 견줘도 예전과 같다: 여백 0.01(운영 값)', () => {
  for (let seed = 201; seed <= 300; seed++) {
    const { existing, pending } = makeCase(seed);
    assert.deepEqual(candidates(existing, pending, 0.01).out, reference(existing, pending), `seed ${seed}`);
  }
});

test('새 묶음에도 다음 글이 붙고, 같은 출처 묶음은 건너뛴다', () => {
  const a = normalize([1, 0, 0]);
  const b = normalize([0.95, 0.31, 0]);
  const pending: PendingVec[] = [
    { id: 1, sourceId: 7, vec: a },
    { id: 2, sourceId: 8, vec: b }, // 1이 만든 새 묶음에 붙는다
    { id: 3, sourceId: 7, vec: a }, // 같은 출처(7)가 이미 있어 새 묶음
  ];
  const { assigned, joined, created } = assignPending(pending, new Map(), new Map(), THRESHOLD, () => ({ sum: [0, 0, 0], sources: new Set<number>() }));
  assert.equal(created.length, 2);
  assert.equal(joined, 1);
  assert.equal(assigned.get(1), assigned.get(2));
  assert.notEqual(assigned.get(3), assigned.get(1));
});

test('때가 지난 묶음에는 붙지 않고 새 묶음이 된다: 며칠 이어지는 사건의 새 전개(2026-12-25 칩통제법 서명)', () => {
  const H = 3_600_000;
  const at = Date.parse('2026-12-25T07:02:00+09:00');
  assert.ok(!inSpan(at, Date.parse('2026-12-21T06:50:00+09:00')));
  assert.ok(inSpan(at, at - CLUSTER_SPAN_HOURS * H));
  // 늦게 들어온 앞선 글은 그대로 붙는다
  assert.ok(inSpan(at - 5 * H, at));
  type T = VecGroup & { id: number | null; firstSeen: number };
  const old: T = { id: 7, sum: [1, 0, 0], sources: new Set([1]), firstSeen: at - 96 * H };
  const run = (firstSeen: number) =>
    assignPending<T>(
      [
        { id: 1, sourceId: 2, vec: [1, 0.05, 0] },
        { id: 2, sourceId: 3, vec: [1, 0, 0.05] },
      ],
      new Map([[7, { ...old, sum: [...old.sum], sources: new Set(old.sources), firstSeen }]]),
      new Map([
        [1, [7]],
        [2, [7]],
      ]),
      0.82,
      (it) => ({ id: null, sum: new Array(it.vec.length).fill(0), sources: new Set(), firstSeen: at }),
      (_, g) => inSpan(at, g.firstSeen),
    );
  const split = run(at - 96 * H);
  assert.equal(split.created.length, 1);
  // 같은 때의 새 글끼리는 새 묶음 하나로 모인다
  assert.equal(split.assigned.get(1), split.assigned.get(2));
  assert.equal(run(at - 10 * H).created.length, 0);
});
