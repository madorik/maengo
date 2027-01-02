import { db, check, fromVector, inChunks, selectAll, toVector } from '../lib/db';
import { canMerge } from '../lib/assign';
import { cosine } from '../lib/vec';
import { HOUR, type Ctx } from '../lib/ctx';
import { repointItems, type StoredItem } from '../lib/repoint';

// 7-1. dedupe: 요약이 끝난 묶음끼리 한국어 요약 벡터를 비교해 같은 소식을 합친다.
// 원문 임베딩은 영어 기사와 한국어 기사가 0.79 정도로 갈려 cluster 단계에서 못 묶는 경우가 있다.
// 날이 다른 시세 기사와 36시간 넘게 떨어진 소식은 말이 같아도 합치지 않는다(lib/assign.ts canMerge, 2026-12-27).
// 2026-10-09 실측: 같은 소식의 한국어 요약끼리 0.90, 다른 소식은 0.56~0.65.
const DUP_THRESHOLD = Number(process.env.PIPELINE_DUP_THRESHOLD) || 0.86;

interface Row {
  cluster_id: number;
  title: string;
  short: string;
  clusters: { first_seen_at: string; size: number; summary_vec: unknown; skip_reason: string | null };
}

const seenAt = (r: Row) => ({ title: r.title, at: Date.parse(r.clusters.first_seen_at) });

export async function dedupe(ctx: Ctx) {
  const since = new Date(ctx.now.getTime() - 7 * 24 * HOUR).toISOString();
  const rows = (
    await selectAll<Row>((f, t) =>
      db
        .from('summaries')
        .select('cluster_id,title,short,clusters!inner(first_seen_at,size,summary_vec,skip_reason)')
        .eq('tier', 'basic')
        .gte('clusters.first_seen_at', since)
        .is('clusters.skip_reason', null)
        .order('cluster_id')
        .range(f, t),
    )
  );
  const fresh = rows.filter((r) => !fromVector(r.clusters.summary_vec));
  if (!fresh.length) {
    ctx.stats.dedupe = { embedded: 0, merged: 0 };
    return;
  }
  const vecs = await ctx.ai.embed(fresh.map((r) => `${r.title}\n${r.short}`));
  for (const [i, r] of fresh.entries()) {
    check(await db.from('clusters').update({ summary_vec: toVector(vecs[i]!) }).eq('id', r.cluster_id), 'summary_vec');
    r.clusters.summary_vec = vecs[i];
  }

  // 먼저 나온 묶음을 남기고, 나중 묶음의 글을 거기로 옮긴다
  const ordered = [...rows].sort((a, b) => Date.parse(a.clusters.first_seen_at) - Date.parse(b.clusters.first_seen_at) || a.cluster_id - b.cluster_id);
  const freshIds = new Set(fresh.map((r) => r.cluster_id));
  const kept: Row[] = [];
  const merges: { dup: Row; keep: Row; cos: number }[] = [];
  for (const r of ordered) {
    const v = fromVector(r.clusters.summary_vec)!;
    let best: { keep: Row; cos: number } | null = null;
    for (const k of kept) {
      if (!freshIds.has(r.cluster_id) && !freshIds.has(k.cluster_id)) continue; // 이미 비교한 쌍
      if (!canMerge(seenAt(r), seenAt(k))) continue;
      const c = cosine(v, fromVector(k.clusters.summary_vec)!);
      if (c >= DUP_THRESHOLD && (!best || c > best.cos)) best = { keep: k, cos: c };
    }
    if (best) merges.push({ dup: r, keep: best.keep, cos: best.cos });
    else kept.push(r);
  }

  for (const { dup, keep, cos } of merges) {
    const d = dup.cluster_id;
    const k = keep.cluster_id;
    // 받은 피드 줄을 먼저 돌린다(뒤의 지우기 다음에 실패하면 요약 없는 피드 줄이 남았다, 2026-12-04 리뷰)
    await repointFeeds(d, k);
    await repointCommon(ctx, d, k);
    await repointMarks(d, k).catch((e: unknown) => ctx.log(`읽음·북마크 옮기기 실패(#${d} → #${k}): ${String((e as Error)?.message ?? e).slice(0, 160)}`));
    check(await db.from('items').update({ cluster_id: k }).eq('cluster_id', d), 'items move');
    check(await db.from('clusters').update({ size: keep.clusters.size + dup.clusters.size }).eq('id', k), 'clusters size');
    keep.clusters.size += dup.clusters.size;
    check(await db.from('clusters').update({ skip_reason: `중복 #${k}`, size: 0 }).eq('id', d), 'clusters skip');
    check(await db.from('summaries').delete().eq('cluster_id', d), 'summaries delete');
    check(await db.from('cluster_why').delete().eq('cluster_id', d), 'cluster_why delete');
    check(await db.from('cluster_topics').delete().eq('cluster_id', d), 'cluster_topics delete');
    ctx.log(`  중복 합침 #${d} → #${k} (${cos.toFixed(3)}) ${dup.title} ≈ ${keep.title}`);
  }
  ctx.stats.dedupe = { embedded: fresh.length, merged: merges.length };
  ctx.log(`dedupe: 요약 ${fresh.length}개 벡터화 · 중복 ${merges.length}개 합침`);
}

/**
 * 합친 묶음을 받은 피드 줄을 남긴 묶음으로 돌린다. 예전엔 지웠는데(2026-12-04 점검) 합치기가 배송 뒤(수집 06·15시)에 돌아
 * 이미 보낸 브리핑에서 소식이 사라졌다(12-04 아침 48명 중 37명이 9개, 알림·이슈 분석이 가리키던 소식도 빠짐).
 * 같은 브리핑(회원·날짜·때)에 남긴 묶음이 이미 있으면 그 줄만 지운다(같은 소식 두 번). 이슈 분석은 다시 만들지 않는다(만든 것을 그대로 보인다)
 */
async function repointFeeds(dup: number, keep: number): Promise<void> {
  const { data: rows, error } = await db.from('feeds').select('user_id,date,slot,rank').eq('cluster_id', dup);
  if (error) throw new Error(`feeds read: ${error.message}`);
  if (!rows?.length) return;
  const users = [...new Set(rows.map((r) => r.user_id as string))];
  const { data: has, error: hasError } = await db.from('feeds').select('user_id,date,slot').eq('cluster_id', keep).in('user_id', users);
  if (hasError) throw new Error(`feeds keep read: ${hasError.message}`);
  const same = new Set((has ?? []).map((r) => `${r.user_id}|${r.date}|${r.slot}`));
  for (const r of rows.filter((x) => same.has(`${x.user_id}|${x.date}|${x.slot}`))) {
    check(await db.from('feeds').delete().eq('user_id', r.user_id).eq('date', r.date).eq('rank', r.rank), 'feeds dup delete');
  }
  check(await db.from('feeds').update({ cluster_id: keep }).eq('cluster_id', dup), 'feeds repoint');
}

/**
 * 공통 브리핑 목록(briefing_common)의 묶음도 남긴 묶음으로 돌린다. 이 목록을 그대로 둬서 이미 전한 소식이 다시 골라졌다(2027-01-02 점검):
 * 12-31 출근길의 'FOMC 의사록'이 낮에 다른 묶음으로 합쳐졌는데, '이미 전한 것'엔 옛 번호만 있어 퇴근길에 같은 소식이 또 나갔다. 늦게 받는 사람은 요약이 지워진 묶음을 받았다.
 * 실패해도 합치기는 이어 간다(벡터로 한 번 더 거른다, deliveries.ts isTwin)
 */
async function repointCommon(ctx: Ctx, dup: number, keep: number): Promise<void> {
  const { data, error } = await db.from('briefing_common').select('date,slot,items').contains('items', JSON.stringify([{ c: dup }]));
  if (error) {
    ctx.log(`공통 목록 읽기 실패(합친 묶음 #${dup}): ${error.message}`);
    return;
  }
  for (const r of (data ?? []) as { date: string; slot: string; items: StoredItem[] }[]) {
    const items = repointItems(r.items, dup, keep);
    if (!items) continue;
    const { error: failed } = await db.from('briefing_common').update({ items }).eq('date', r.date).eq('slot', r.slot);
    if (failed) ctx.log(`공통 목록 고치기 실패(${r.date} ${r.slot}, #${dup} → #${keep}): ${failed.message}`);
  }
}

/**
 * 읽음·들음·북마크(reads), 알아요·덜 받기(feedback), 플레이리스트도 남긴 묶음으로 옮긴다(2027-01-02 점검): 피드 줄만 옮겨서, 아침에 읽은 소식이 오후에 합쳐지면
 * 다시 '안 읽음'이 되고 북마크는 보관함에서 사라졌다(최근 14일 24명 74건). 두 묶음에 기록이 다 있으면 먼저 읽은 때를 남기고 하나로 합친다
 */
async function repointMarks(dup: number, keep: number): Promise<void> {
  type Read = { user_id: string; read_at: string | null; listened_at: string | null; starred: boolean | null };
  const first = (a: string | null, b: string | null) => (a && b ? (a < b ? a : b) : (a ?? b));
  const reads = await selectAll<Read>((f, t) => db.from('reads').select('user_id,read_at,listened_at,starred').eq('cluster_id', dup).order('user_id').range(f, t));
  await inChunks(reads, 100, async (chunk) => {
    const users = chunk.map((r) => r.user_id);
    const has = new Map((check(await db.from('reads').select('user_id,read_at,listened_at,starred').eq('cluster_id', keep).in('user_id', users), 'reads keep') as Read[]).map((r) => [r.user_id, r]));
    const rows = chunk.map((r) => {
      const k = has.get(r.user_id);
      return { user_id: r.user_id, cluster_id: keep, read_at: first(r.read_at, k?.read_at ?? null), listened_at: first(r.listened_at, k?.listened_at ?? null), starred: !!r.starred || !!k?.starred };
    });
    check(await db.from('reads').upsert(rows, { onConflict: 'user_id,cluster_id' }), 'reads move');
    check(await db.from('reads').delete().eq('cluster_id', dup).in('user_id', users), 'reads dup delete');
  });
  for (const table of ['feedback', 'playlist_items'] as const) {
    const mine = check(await db.from(table).select('user_id').eq('cluster_id', dup), `${table} read`) as { user_id: string }[];
    if (!mine.length) continue;
    const has = new Set((check(await db.from(table).select('user_id').eq('cluster_id', keep), `${table} keep`) as { user_id: string }[]).map((r) => r.user_id));
    const move = mine.map((r) => r.user_id).filter((u) => !has.has(u));
    await inChunks(move, 100, async (users) => check(await db.from(table).update({ cluster_id: keep }).eq('cluster_id', dup).in('user_id', users), `${table} move`));
    check(await db.from(table).delete().eq('cluster_id', dup), `${table} dup delete`);
  }
}
