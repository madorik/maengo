import { itemQuality, langBoost } from '@maengo/core/feed';
import { db, check, fromVector, inChunks, selectAfterId, toVector } from '../lib/db';
import { add, cosine, normalize } from '../lib/vec';
import { assignPending, canJoin, lacksBody, type PendingVec, type VecGroup } from '../lib/assign';
import { HOUR, type Ctx } from '../lib/ctx';

// 4. cluster: 창 안의 글을 묶음 중심 벡터와 비교해 코사인 ≥ 0.82이면 같은 소식으로 묶는다.
// 2026-10-09 첫 수집분(391개)으로 맞췄다. 제목+RSS 설명 임베딩에서 출처가 다른 같은 소식(한·영 기사 쌍)은 0.81~0.87에 몰려 있었다.
// 처음 나온 지 36시간이 지난 묶음과 다른 장의 시세 묶음(어제 마감·오늘 출발)에는 새 글을 붙이지 않는다(lib/assign.ts canJoin, 2026-12-27).
// 같은 출처의 글끼리는 묶지 않는다. 같은 유튜브 채널의 다른 영상, 같은 블로그의 연재 글이 설명란 상투어 때문에 0.84~0.9까지 올라간다.
// 2026-12-25부터 창 안 글 벡터를 모두 읽어 와 견주지 않는다(Supabase 무료 egress의 약 35%, 사용자 '수집 묶는 방식 고쳐줘').
// DB가 새 글마다 기준 가까이 있는 기존 묶음만 고르고(cluster_candidates), 그 묶음의 벡터 합만 받아(cluster_window_sums) 같은 차례로 붙인다(lib/assign.ts).
// 새 글 벡터는 바로 앞 임베딩이 남긴 것(ctx.vectors)을 쓴다. 마이그레이션 20261225160000 전이면 예전처럼 다 읽는다(legacyNear).
export const CLUSTER_THRESHOLD = Number(process.env.PIPELINE_CLUSTER_THRESHOLD) || 0.82;
/** DB가 후보를 고르는 여백. 붙을 수 있는 묶음은 처음 상태 코사인이 기준 이상이라(lib/assign.ts) 0이어도 되지만, DB(halfvec 합)와 여기(이번 실행 임베딩)의 계산 차이를 덮는다 */
const CANDIDATE_MARGIN = 0.01;
/** cluster_candidates에 한 번에 넘기는 새 글 수. 운영 1,400개 × 묶음 3,130개가 약 6초(API 한도 8초)라 200개씩(약 1초) */
const CANDIDATE_CHUNK = 200;

interface ItemRow {
  id: number;
  cluster_id: number | null;
  kind: 'article' | 'video';
  source_id: number | null;
  published_at: string | null;
  views: number | null;
  hn_points: number | null;
}

interface Group extends VecGroup {
  /** 기존 클러스터 id, 새 클러스터면 null */
  id: number | null;
  /** DB에 이미 있던 구성원 수(창 밖 포함) + 이번에 붙은 수 */
  size: number;
  /** quality = 출처 신빙성 × 인기(조회수·점수). 대표 글을 고를 때 쓴다 */
  members: { id: number; quality: number; at: number; kind: 'article' | 'video' }[];
  touched: boolean;
  firstSeen: number;
}

/** 후보로 나온 기존 묶음의 창 안 벡터 합과 DB 값 */
interface Known {
  sum: number[];
  size: number;
  firstSeen: string;
}

export async function cluster(ctx: Ctx) {
  const since = new Date(ctx.now.getTime() - ctx.windowHours * HOUR).toISOString();
  // 창 안 글의 정보만 읽는다(벡터 없이). 대표 글 고르기·같은 출처 빼기에 쓴다
  const items = await selectAfterId<ItemRow>((after, limit) =>
    db.from('items').select('id,cluster_id,kind,source_id,published_at,views,hn_points').not('embedding', 'is', null).gte('published_at', since).gt('id', after).order('id').limit(limit),
  );
  // 오래된 글부터 붙인다. 이번에 새로 만든 묶음에도 다음 글이 붙을 수 있다
  const pendingRows = items.filter((i) => i.cluster_id == null);
  pendingRows.sort((a, b) => Date.parse(a.published_at ?? '') - Date.parse(b.published_at ?? ''));
  if (!pendingRows.length) {
    ctx.stats.cluster = { pending: 0, joined: 0, created: 0, touched: 0 };
    ctx.log('cluster: 새 글 0개 → 기존 묶음에 0개, 새 묶음 0개');
    return;
  }

  const sources = check(await db.from('sources').select('id,weight,lang'), 'sources') as { id: number; weight: number; lang: string }[];
  const weights = new Map<number, number>(sources.map((s) => [s.id, s.weight]));
  const langs = new Map<number, string>(sources.map((s) => [s.id, s.lang]));
  // 대표 글(원문 링크·순위에 쓰는 글)은 같은 소식이면 한국어 출처를 먼저 고른다(langBoost, 2026-10-24)
  const memberOf = (it: ItemRow) => ({
    id: it.id,
    quality:
      itemQuality({ sourceWeight: weights.get(it.source_id ?? -1) ?? 1, views: it.views, hnPoints: it.hn_points, publishedAt: it.published_at }, ctx.now) *
      langBoost(langs.get(it.source_id ?? -1)),
    at: Date.parse(it.published_at ?? ctx.now.toISOString()),
    kind: it.kind,
  });

  const vec = await pendingVectors(ctx, pendingRows.map((i) => i.id));
  const pending: PendingVec[] = pendingRows.flatMap((it) => {
    const v = vec.get(it.id);
    return v ? [{ id: it.id, sourceId: it.source_id, vec: v }] : [];
  });
  const rowById = new Map(pendingRows.map((r) => [r.id, r]));
  const titles = await titlesOf(pendingRows.map((i) => i.id));

  // 붙을 수 있는 기존 묶음만 벡터 합·크기를 받아 묶음으로 만든다. 구성원(창 안)·출처는 위에서 읽은 글 정보로
  const { near, known, legacy } = await nearGroups(since, pending);
  const existing = new Map<number, Group>();
  for (const [id, k] of known) existing.set(id, { id, sum: k.sum, size: k.size, members: [], sources: new Set(), touched: false, firstSeen: Date.parse(k.firstSeen) });
  for (const it of items) {
    const g = it.cluster_id != null ? existing.get(it.cluster_id) : undefined;
    if (!g) continue;
    g.members.push(memberOf(it));
    if (it.source_id != null) g.sources.add(it.source_id);
  }

  const { assigned, joined, created: fresh } = assignPending<Group>(pending, existing, near, CLUSTER_THRESHOLD, (it) => ({
    id: null,
    sum: new Array(it.vec.length).fill(0),
    size: 0,
    members: [],
    sources: new Set(),
    touched: true,
    firstSeen: memberOf(rowById.get(it.id)!).at,
  }), (it, g) => canJoin({ title: titles.get(it.id) ?? '', at: memberOf(rowById.get(it.id)!).at }, g.firstSeen));
  // 붙은 차례대로 구성원을 적는다(새 묶음의 첫 구성원 = 만든 글, 아래 insert가 이것으로 짝을 맞춘다)
  for (const it of pending) {
    const g = assigned.get(it.id)!;
    const member = memberOf(rowById.get(it.id)!);
    g.members.push(member);
    g.size++;
    g.touched = true;
    g.firstSeen = Math.min(g.firstSeen, member.at);
  }
  const groups = [...existing.values(), ...fresh];
  const centroids = new Map<Group, number[]>(groups.filter((g) => g.touched).map((g) => [g, normalize(g.sum)]));

  // 새 묶음을 만들고 id를 받는다. 처음 붙은 글 id(rep_item_id)로 짝을 맞춘다
  const nowIso = ctx.now.toISOString();
  await inChunks(fresh, 200, async (chunk) => {
    const rows = check(
      await db
        .from('clusters')
        .insert(chunk.map((g) => ({ rep_item_id: g.members[0]!.id, first_seen_at: new Date(g.firstSeen).toISOString(), last_seen_at: nowIso })))
        .select('id,rep_item_id'),
      'clusters insert',
    ) as { id: number; rep_item_id: number }[];
    const idByRep = new Map(rows.map((r) => [r.rep_item_id, r.id]));
    for (const g of chunk) g.id = idByRep.get(g.members[0]!.id) ?? null;
  });

  const links = [...assigned].map(([itemId, g]) => ({ id: itemId, c: g.id }));
  await inChunks(links, 200, async (chunk) => {
    check(await db.rpc('set_item_clusters', { p: chunk }), 'set_item_clusters');
  });

  // 바뀐 묶음의 크기·중심·대표 글을 고친다. 대표는 출처 신빙성 × 인기가 가장 높은 글(같으면 먼저 나온 글).
  // 대표 글이 요약의 기준 글이 되고 원문 링크로 나간다
  const touched = groups.filter((g) => g.touched && g.id != null);
  const updates = touched.map((g) => {
    const rep = [...g.members].sort((a, b) => b.quality - a.quality || a.at - b.at)[0]!;
    return {
      id: g.id!,
      size: g.size,
      centroid: toVector(centroids.get(g)!),
      rep_item_id: rep.id,
      is_video: rep.kind === 'video',
      last_seen_at: nowIso,
      first_seen_at: new Date(g.firstSeen).toISOString(),
    };
  });
  await inChunks(updates, 100, async (chunk) => {
    check(await db.from('clusters').upsert(chunk, { onConflict: 'id' }), 'clusters update');
  });

  // 본문이 없다고 건너뛴 묶음에 새 글이 붙었으면 다시 요약해 볼 수 있게 표시를 지운다(lib/assign.ts lacksBody, 2026-12-28)
  let reopened = 0;
  await inChunks([...existing.values()].filter((g) => g.touched && g.id != null).map((g) => g.id!), 100, async (chunk) => {
    const skipped = check(await db.from('clusters').select('id,skip_reason').in('id', chunk).not('skip_reason', 'is', null), 'clusters skipped') as { id: number; skip_reason: string | null }[];
    const again = skipped.filter((r) => lacksBody(r.skip_reason)).map((r) => r.id);
    if (!again.length) return;
    check(await db.from('clusters').update({ skip_reason: null }).in('id', again), 'clusters reopen');
    reopened += again.length;
  });
  if (reopened) ctx.log(`cluster: 본문이 없어 건너뛴 묶음 ${reopened}개에 새 글이 붙어 다시 봄`);

  ctx.stats.cluster = { pending: pending.length, joined, created: fresh.length, touched: touched.length, compared: known.size, ...(legacy ? { legacy: 1 } : {}) };
  ctx.log(`cluster: 새 글 ${pending.length}개 → 기존 묶음에 ${joined}개, 새 묶음 ${fresh.length}개(견준 기존 묶음 ${known.size}개${legacy ? ', 마이그레이션 전이라 벡터를 다 읽음' : ''})`);
}

/** 새 글 제목(시세 기사의 장을 가르는 데만 쓴다). 창 안 글 전부가 아니라 새 글만 읽는다 */
async function titlesOf(ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  await inChunks(ids, 200, async (chunk) => {
    const rows = check(await db.from('items').select('id,title').in('id', chunk), 'pending titles') as { id: number; title: string | null }[];
    for (const r of rows) out.set(r.id, r.title ?? '');
  });
  return out;
}

/** 새 글 벡터: 이번 실행 임베딩(ctx.vectors)에 있으면 그것, 없으면(앞 실행에서 임베딩만 하고 못 묶은 글 등) 그 글만 DB에서 */
async function pendingVectors(ctx: Ctx, ids: number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  const missing: number[] = [];
  for (const id of ids) {
    const v = ctx.vectors?.get(id);
    if (v) out.set(id, v);
    else missing.push(id);
  }
  await inChunks(missing, 100, async (chunk) => {
    const rows = check(await db.from('items').select('id,embedding').in('id', chunk), 'pending vectors') as { id: number; embedding: unknown }[];
    for (const r of rows) {
      const v = fromVector(r.embedding);
      if (v) out.set(r.id, v);
    }
  });
  return out;
}

/** 새 글마다 견줄 기존 묶음(near)과 그 묶음들의 창 안 벡터 합(known). DB 함수가 없으면(마이그레이션 전) 예전처럼 다 읽어 여기서 고른다 */
async function nearGroups(since: string, pending: PendingVec[]): Promise<{ near: Map<number, number[]>; known: Map<number, Known>; legacy: boolean }> {
  const near = new Map<number, number[]>();
  const min = CLUSTER_THRESHOLD - CANDIDATE_MARGIN;
  for (let i = 0; i < pending.length; i += CANDIDATE_CHUNK) {
    const ids = pending.slice(i, i + CANDIDATE_CHUNK).map((p) => p.id);
    const res = await db.rpc('cluster_candidates', { p_items: ids, p_since: since, p_min: min });
    if (res.error?.code === 'PGRST202') return legacyNear(since, pending, min);
    for (const r of check(res, 'cluster_candidates') as { item_id: number; cluster_ids: number[] }[]) near.set(r.item_id, r.cluster_ids);
  }
  const ids = [...new Set([...near.values()].flat())];
  const known = new Map<number, Known>();
  await inChunks(ids, 100, async (chunk) => {
    const rows = check(await db.rpc('cluster_window_sums', { p_ids: chunk, p_since: since }), 'cluster_window_sums') as { id: number; size: number; first_seen_at: string; s: string }[];
    for (const r of rows) {
      const sum = fromVector(r.s);
      if (sum) known.set(r.id, { sum, size: r.size, firstSeen: r.first_seen_at });
    }
  });
  return { near, known, legacy: false };
}

/** 예전 방식(마이그레이션 20261225160000 전): 창 안 글 벡터를 다 읽어 묶음마다 더하고 여기서 견준다 */
async function legacyNear(since: string, pending: PendingVec[], min: number): Promise<{ near: Map<number, number[]>; known: Map<number, Known>; legacy: boolean }> {
  const rows = await selectAfterId<{ id: number; cluster_id: number; embedding: unknown }>((after, limit) =>
    db.from('items').select('id,cluster_id,embedding').not('embedding', 'is', null).not('cluster_id', 'is', null).gte('published_at', since).gt('id', after).order('id').limit(limit),
  );
  const sums = new Map<number, number[]>();
  for (const r of rows) {
    const v = fromVector(r.embedding);
    if (!v) continue;
    add(sums.get(r.cluster_id) ?? sums.set(r.cluster_id, new Array(v.length).fill(0)).get(r.cluster_id)!, v);
  }
  const centroids = [...sums].map(([id, sum]) => [id, normalize(sum)] as const);
  const near = new Map<number, number[]>();
  const used = new Set<number>();
  for (const p of pending) {
    const ids = centroids.filter(([, c]) => cosine(p.vec, c) >= min).map(([id]) => id);
    if (!ids.length) continue;
    near.set(p.id, ids);
    for (const id of ids) used.add(id);
  }
  const known = new Map<number, Known>();
  await inChunks([...used], 200, async (chunk) => {
    const got = check(await db.from('clusters').select('id,size,first_seen_at').in('id', chunk), 'clusters') as { id: number; size: number; first_seen_at: string }[];
    for (const r of got) known.set(r.id, { sum: sums.get(r.id)!, size: r.size, firstSeen: r.first_seen_at });
  });
  return { near, known, legacy: true };
}
