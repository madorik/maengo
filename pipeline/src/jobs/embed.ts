import { db, check, inChunks, selectAll, toVector } from '../lib/db';
import { HOUR, type Ctx } from '../lib/ctx';
import { interestFilter, topicsInUse } from '../lib/interest';
import { interleaveBy } from '../lib/limit';
import { SECTION_IDS } from '@maengo/core/sections';

/**
 * 3. embed: 제목 + RSS 설명을 768차원으로. 본문은 읽지 않는다(요약 대상만 읽는다).
 * 누군가 고른 관심사에 걸리는 글만 한다(lib/interest.ts). 하루 4천 개 넘게 모이는데 피드에 쓰이는 건 일부라서.
 * 피드가 고르는 기간(windowHours)의 글만 본다. 관심사를 새로 고르면 그 기간 안의 글은 다음 실행에서 한다.
 */
export async function embed(ctx: Ctx) {
  const since = new Date(ctx.now.getTime() - ctx.windowHours * HOUR).toISOString();
  // 출처마다 최신 글부터 돌아가며. 서버 스케줄러는 한 번에 embedLimit개까지만(남은 것은 다음 실행)
  // 그냥 최신 id순이면 수집 순서상 맨 뒤인 뉴스 분야 피드가 상한을 다 차지했다(2026-10-21~22 임베딩 1,200개가 전부 언론사 글, 긱뉴스 0/81)
  // 받은 시각 순으로 읽어야 items_fetched_idx로 창 안만 본다. id 순이면 DB가 기본 키를 거꾸로 훑어 마지막 페이지에서
  // 표 전체(8만여 줄)를 읽었다: 벡터를 7일 뒤 지워 '벡터 없음'이 대부분이 된 뒤 14.7초, API 한도 8초에 걸렸다(2026-11-25 점검)
  const all = await selectAll<{ id: number; title: string; excerpt: string | null; source_id: number | null }>((from, to) =>
    db
      .from('items')
      .select('id,title,excerpt,source_id')
      .is('embedding', null)
      .gte('fetched_at', since)
      .order('fetched_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  );
  // 분야 8개(정치·경제·…·스포츠·엔터)는 받는 회원이 없어도 늘 거른다: 온보딩 '끌리는 소식' 고르기에 분야마다 소식이 있어야 한다(2026-11-10).
  // 섹션 피드 글만 더 들어와서 임베딩이 조금 는다(요약은 summarize의 분야 몫이 정한다)
  const topics = await topicsInUse();
  for (const id of SECTION_IDS) topics.add(id);
  const wanted = await interestFilter(ctx, topics);
  // 끈 출처의 밀린 글은 하지 않는다(2026-12-26 사회·정치 출처를 끈 뒤에도 사흘 동안 그 글이 한도를 나눠 가졌다)
  const active = new Set((check(await db.from('sources').select('id').eq('active', true), 'sources') as { id: number }[]).map((s) => s.id));
  const picked = interleaveBy(
    all.filter((i) => i.source_id != null && active.has(i.source_id) && wanted(i)),
    (i) => i.source_id,
  );
  const items = picked.slice(0, ctx.budget?.embedLimit ?? picked.length).map(({ id, title, excerpt }) => ({ id, title, excerpt }));
  if (!items.length) {
    ctx.stats.embed = { embedded: 0, matched: picked.length, skipped: all.length - picked.length };
    ctx.log(`embed: 관심사에 걸린 새 글 없음(안 걸린 글 ${all.length}개는 건너뜀)`);
    return;
  }
  // 묶기·태그·합치기에 쓸 시간을 남기고 멈춘다(남은 글은 창 안이면 다음 실행에서). 상한을 크게 잡아도 서버 함수 시간을 넘지 않게
  let embedded = 0;
  for (let i = 0; i < items.length; i += EMBED_CHUNK) {
    if (ctx.budget?.deadline && ctx.budget.deadline - Date.now() < EMBED_RESERVE_MS) break;
    const chunk = items.slice(i, i + EMBED_CHUNK);
    await embedItems(ctx, chunk);
    embedded += chunk.length;
  }
  ctx.stats.embed = { embedded, matched: picked.length, skipped: all.length - picked.length, deferred: items.length - embedded };
  ctx.log(`embed: 관심사에 걸린 ${picked.length}개 중 ${embedded}개(안 걸린 ${all.length - picked.length}개는 건너뜀${embedded < items.length ? `, 시간이 모자라 ${items.length - embedded}개는 다음으로` : ''})`);
}

/** 한 번에 임베딩·저장하는 글 수. 이 단위로 남은 시간을 본다 */
const EMBED_CHUNK = 500;
/** 임베딩 뒤 묶기·태그·합치기에 남길 시간 */
const EMBED_RESERVE_MS = 90_000;

/** 임베딩에 넣는 글자 수(제목 + 설명 앞부분). 묶기·태그는 제목과 첫 문장으로 충분하고, 1,500자일 때보다 토큰이 30%쯤 준다(2026-10-14) */
const EMBED_TEXT_CHARS = 300;

/** 고른 글만 임베딩해 저장한다(즉석 피드가 관심사에 맞는 글만 먼저 처리할 때도 쓴다) */
export async function embedItems(ctx: Ctx, items: { id: number; title: string; excerpt: string | null }[]) {
  const vectors = await ctx.ai.embed(items.map((i) => `${i.title}\n${i.excerpt ?? ''}`.slice(0, EMBED_TEXT_CHARS)));
  const payload = items.map((i, k) => ({ id: i.id, v: toVector(vectors[k]!) }));
  // 바로 뒤 묶기(jobs/cluster.ts)가 새 글 벡터를 DB에서 다시 읽지 않게 남겨 둔다(Supabase egress, 2026-12-25)
  const kept = (ctx.vectors ??= new Map());
  items.forEach((i, k) => kept.set(i.id, vectors[k]!));
  await inChunks(payload, 50, async (chunk) => {
    check(await db.rpc('set_item_embeddings', { p: chunk }), 'set_item_embeddings');
  });
}
