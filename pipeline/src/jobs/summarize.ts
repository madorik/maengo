import { GEMINI_MODELS, OPENAI_MODELS } from '@maengo/core/ai';
import { credibilityLabel, itemQuality, linkCap, rankFeed, tidySummary } from '@maengo/core/feed';
import { withDecided } from '@maengo/core/decided';
import { GeminiOutputError, GeminiQuotaError, PROMPT_VERSION } from '@maengo/core/gemini';
import { openaiChatJson, openaiSummarize } from '@maengo/core/openai';
import { isCustomTopicId, isLinkTopicId, isNewsSection, NEWS_SECTIONS, TOPIC_BY_ID, whyLead, withParents } from '@maengo/core/topics';
import { FOCUS_SECTIONS, focusFactor } from '@maengo/core/sections';
import { fixSummaryPeriods } from '@maengo/core/index-period';
import { isMarketClosedDate, kstDate } from '@maengo/core/kst';
import { plainItem } from '@maengo/core/plain-terms';
import { pressName } from '@maengo/core/title';
import { groundSummary, runTrust, summaryItems, TRUST_SCHEMA, TRUST_SYSTEM } from '@maengo/core/trust';
import { KRX_STORY, closeFirst } from '../lib/close-first';
import type { SummarizeSource } from '@maengo/core/ai';
import type { Tier } from '@maengo/core/types';
import { db, check } from '../lib/db';
import { recordOpenAiUsage } from '../lib/usage';
import { env } from '../lib/env';
import { articleImage, extractArticle, youtubeSeconds } from '../lib/extract';
import { indexPeriodsAt } from '../lib/index-periods';
import { mapLimit } from '../lib/limit';
import { dictionary, loadAudience, loadCandidates, withSimilarExcluded } from '../lib/audience';
import { youtubeIdOf } from '../lib/url';
import type { Ctx } from '../lib/ctx';
import { summarizeLinkVideos } from './link-videos';

// 7. summarize: 유저 관심사로 미리 랭킹해 보고, 누군가의 피드에 들어갈 만한 묶음만 요약한다.
// 한 번의 호출로 제목·요약·전체 글·카테고리·토픽·토픽별 "왜 중요한가"를 같이 받는다.

/** 피드에 실제로 들어갈 수보다 넉넉히 요약해 둔다(요약하면서 토픽이 바뀌거나 소식이 아니라고 빠질 수 있어서) */
const BUFFER = { free: 2, paid: 5 };
/**
 * 돈을 내고 받은 요약이 비었거나(안전 필터·출력 토큰 한도) JSON이 깨진 횟수가 이만큼 되면 그 묶음은 건너뛴다(skip_reason).
 * 세지 않으면 1분 배송이 사람마다·실행마다 같은 묶음을 다시 골라 또 부른다(마이그레이션 20261018192000)
 */
const MAX_SUMMARY_FAILURES = 3;

async function noteSummaryFailure(clusterId: number, reason: string) {
  const { data, error } = await db.rpc('note_summary_failure', { p_cluster: clusterId, p_reason: reason.slice(0, 120), p_max: MAX_SUMMARY_FAILURES });
  // 마이그레이션 전이면 함수가 없다: 세지 못할 뿐 요약 실패는 그대로 알린다
  if (error) return void console.error('note_summary_failure', error.message);
  if (Number(data) >= MAX_SUMMARY_FAILURES) console.log(`[summarize] #${clusterId} 요약이 ${data}번 실패해 건너뜀: ${reason.slice(0, 80)}`);
}

interface MemberRow {
  id: number;
  canonical_url: string;
  title: string;
  kind: 'article' | 'video';
  author: string | null;
  published_at: string | null;
  excerpt: string | null;
  image_url: string | null;
  source_id: number | null;
  views: number | null;
  hn_points: number | null;
  sources: { name: string; weight: number; custom: boolean } | null;
}

export type SummaryResult = 'ok' | 'skipped' | 'deferred' | 'failed';

/** 요약 하나를 원문과 견주는 데 기다리는 최대 시간. 배송이 요약을 기다린다 */
const GROUND_MS = 15_000;

/** 요약 문장마다 언론사 원문에 근거가 있는지 보고, 없는 문장은 원문대로 고치거나 뺀다. 못 하면(키 없음·시간 초과) 요약 그대로 */
async function groundOnArticles<T extends { title: string; short: string; body: string[] }>(ctx: Ctx, clusterId: number, given: T, sources: SummarizeSource[], publishedAt: string | null): Promise<T> {
  if (!env.openaiKey) return given;
  const text = sources.map((x) => `(${x.sourceName}${x.publishedAt ? `, ${kstDate(new Date(x.publishedAt))}` : ''}) ${x.title}\n${x.text}`).join('\n\n');
  const items = summaryItems(given);
  const until = Date.now() + GROUND_MS;
  const trust = await runTrust(items, text, publishedAt ? `기사가 나온 날은 ${kstDate(new Date(publishedAt))}이다.` : '', (user) =>
    openaiChatJson<unknown>({
      apiKey: env.openaiKey,
      model: OPENAI_MODELS.summary,
      kind: 'summary_trust',
      system: TRUST_SYSTEM,
      user,
      schema: TRUST_SCHEMA,
      name: 'summary_trust',
      timeoutMs: Math.max(1_000, until - Date.now()),
      onUsage: (u) => void recordOpenAiUsage(u),
    }),
  );
  if (trust.error) {
    ctx.log(`요약 근거 확인 못 함 #${clusterId}: ${trust.error}`);
    return given;
  }
  const out = groundSummary(given, trust);
  ctx.log(`요약 근거 #${clusterId}: ${trust.total}문장 중 ${trust.confirmed}문장 확인${out.trust.open.length ? ` ${JSON.stringify(out.trust.open.map((o) => `${o.action} ${o.key} ${o.why}`)).slice(0, 400)}` : ''}`);
  return out.summary;
}

/**
 * 묶음 하나를 요약해 summaries·cluster_topics·cluster_why에 넣는다. pro 등급은 토픽을 바꾸지 않는다.
 * 뉴스 분야(정치·경제 등) 태그는 tag 단계(tagHeadlines)가, 내 관심 링크 태그('s-…')는 tagLinks가 정하고 여기서는 건드리지 않는다.
 * 구성원이 모두 사용자가 넣은 출처(custom)인 묶음에는 AI 토픽도 붙이지 않는다(넣은 사람만 받는다, D15).
 * 헤드라인 묶음이면 그 분야만 사전에 넣어 AI가 그 분야의 why를 쓰게 한다.
 */
export async function summarizeCluster(
  ctx: Ctx,
  clusterId: number,
  tier: Tier,
  /** videos: 이번 실행에서 더 요약할 수 있는 영상 수, maxVideoMinutes: 이보다 긴 영상은 건너뜀(기본 env, 내 관심 링크 영상은 60분) */
  budget: { videos: number; maxVideoMinutes?: number },
): Promise<SummaryResult> {
  const members = check(
    await db
      .from('items')
      .select('id,canonical_url,title,kind,author,published_at,excerpt,image_url,source_id,views,hn_points,sources(name,weight,custom)')
      .eq('cluster_id', clusterId),
    'members',
  ) as unknown as MemberRow[];
  const { data: cluster } = await db.from('clusters').select('rep_item_id').eq('id', clusterId).single();
  if (!members.length) return 'failed';
  // 대표 글을 맨 앞에, 나머지는 출처 신빙성 × 인기 순. 앞의 글일수록 본문을 길게 읽고 프롬프트도 사실의 기준으로 삼는다
  const quality = (m: MemberRow) =>
    itemQuality({ sourceWeight: m.sources?.weight ?? 1, views: m.views, hnPoints: m.hn_points, publishedAt: m.published_at }, ctx.now);
  members.sort((a, b) => (a.id === cluster?.rep_item_id ? -1 : b.id === cluster?.rep_item_id ? 1 : quality(b) - quality(a)));
  // 국내 증시 묶음은 장 마감 뒤 글을 사실의 기준으로(장중 숫자 대신 마감 숫자, 2026-12-13)
  members.splice(0, members.length, ...closeFirst(members));
  // 영상 요약 예산이 없으면(서버 스케줄러는 videoLimit 0) 같은 소식의 글을 기준으로 요약한다. 영상만 있는 묶음은 미룬다
  if (members[0]!.kind === 'video' && budget.videos <= 0) {
    const i = members.findIndex((m) => m.kind === 'article');
    if (i > 0) members.unshift(...members.splice(i, 1));
  }
  const rep = members[0]!;
  const picked = members.slice(0, 3);
  const linkOnly = members.every((m) => m.sources?.custom);

  let videoUrl: string | undefined;
  if (rep.kind === 'video') {
    const vid = youtubeIdOf(rep.canonical_url);
    if (!vid) return 'failed';
    if (budget.videos <= 0) return 'deferred';
    const seconds = await youtubeSeconds(vid);
    if (seconds == null || seconds > (budget.maxVideoMinutes ?? env.maxVideoMinutes) * 60) {
      await db.from('clusters').update({ skip_reason: seconds == null ? '영상 길이를 알 수 없음' : `영상이 ${Math.round(seconds / 60)}분이라 김` }).eq('id', clusterId);
      return 'skipped';
    }
    budget.videos--;
    videoUrl = rep.canonical_url;
  }

  const sources: SummarizeSource[] = await Promise.all(
    picked.map(async (m, i) => {
      const body = m.kind === 'article' ? await extractArticle(m.canonical_url, i === 0 ? 8000 : 3000) : '';
      return {
        title: m.title,
        sourceName: m.sources?.name ?? '',
        url: m.canonical_url,
        author: m.author,
        publishedAt: m.published_at,
        credibility: credibilityLabel(m.sources?.weight ?? 1),
        views: m.views,
        hnPoints: m.hn_points,
        text: body.length >= 200 ? body : m.excerpt ?? '',
      };
    }),
  );
  // 원문을 읽은 김에 RSS에 이미지가 없던 글의 대표 이미지(og:image)를 남긴다(상세 화면 사진, 2026-11-10). 못 남겨도 요약은 계속한다
  await Promise.all(
    picked
      .filter((m) => m.kind === 'article' && !m.image_url)
      .map(async (m) => {
        const image = articleImage(m.canonical_url);
        if (image) await db.from('items').update({ image_url: image }).eq('id', m.id).is('image_url', null);
      }),
  );

  const headline = check(
    await db.from('cluster_topics').select('topic_id').eq('cluster_id', clusterId).in('topic_id', NEWS_SECTIONS.map((t) => t.id)),
    'cluster_topics news',
  ) as { topic_id: string }[];
  const sections = new Set(headline.map((r) => r.topic_id));
  const topicDict = (await dictionary(ctx)).filter((t) => !isNewsSection(t.id) || sections.has(t.id));
  const nameOf = new Map(topicDict.map((t) => [t.id, t.name]));
  let out: Awaited<ReturnType<Ctx['ai']['summarize']>>;
  const input = { model: GEMINI_MODELS.summary, kind: rep.kind, sources, videoUrl, dictionary: topicDict };
  // 글 요약은 OpenAI gpt-6-luna(2026-12-04 사용자 '요약 gpt-6-luna로 옮겨', core/ai/openai.ts openaiSummarize). 영상(Gemini만 영상을 본다)과
  // OpenAI가 실패하면 Gemini로 다시 한다
  const viaOpenAi = async () => {
    try {
      return await openaiSummarize(env.openaiKey, input, (u) => void recordOpenAiUsage(u));
    } catch (e) {
      ctx.log(`OpenAI 요약 실패 #${clusterId} → Gemini로: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
      return null;
    }
  };
  try {
    out = (!videoUrl && env.openaiKey ? await viaOpenAi() : null) ?? (await ctx.ai.summarize(input));
  } catch (e) {
    if (e instanceof GeminiOutputError && tier === 'basic') await noteSummaryFailure(clusterId, e.message);
    throw e;
  }
  if (out.skip || !out.title || !out.body.length) {
    if (tier === 'basic') await db.from('clusters').update({ skip_reason: out.skip ?? '요약이 비어 있음' }).eq('id', clusterId);
    return 'skipped';
  }

  // 짧은 속보를 채운 제도 풀이·막연한 끝맺음 문장은 저장 전에 뺀다(2026-12-04 품질 점검, @maengo/core/feed tidySummary)
  // 말투(~습니다 → ~요)를 맞추고, 원문에 없는 기간 숫자('약 96주 만에', 원문은 95주) 문장도 뺀다(같은 날 데이터 점검)
  const tidied = tidySummary({ short: out.short, body: out.body }, sources.map((x) => `${x.title} ${x.text}`).join(' '));
  // 지수의 한 주·한 달·올해 등락은 우리가 적어 둔 종가와 견줘 크게 다르면 뺀다(2026-12-27, 외신을 옮긴 기사의 'S&P 500 한 주 7% 반등'. 실제 1.8%)
  // 그 전에 문장마다 원문에 근거가 있는지 확인한다(2026-12-27, @maengo/core/trust). 브리핑·원고는 이 요약을 자료로 쓰니 여기서 틀리면 뒤에서는 못 잡는다
  const grounded = videoUrl ? { title: out.title, ...tidied } : await groundOnArticles(ctx, clusterId, { title: out.title, ...tidied }, sources, rep.published_at);
  // 이미 정해진 일을 '기대'로 쓴 것은 원문을 보고 뺀다(2026-12-28, core/decided)
  const sourceText = sources.map((x) => `${x.title}\n${x.text}`).join('\n');
  const sure = { ...grounded, title: withDecided(grounded.title, sourceText), short: withDecided(grounded.short, sourceText), body: grounded.body.map((p) => withDecided(p, sourceText)) };
  const { summary: fixed, notes: periodNotes } = fixSummaryPeriods(sure, await indexPeriodsAt(rep.published_at));
  // 연준 의사록처럼 현지 날짜로 적힌 공식 발표는 한국 날짜로(2026-12-27)
  const tidy = plainItem(fixed, kstDate(rep.published_at ? new Date(rep.published_at) : new Date()));
  if (periodNotes.length) ctx.log(`지수 기간 등락 고침 #${clusterId}: ${periodNotes.join(', ').slice(0, 160)}`);
  check(
    await db.from('summaries').upsert(
      {
        cluster_id: clusterId,
        tier,
        title: tidy.title,
        short: tidy.short,
        body: tidy.body,
        author: out.author || rep.author || pressName(rep.sources?.name ?? '') || null,
        category: out.category,
        impact: out.impact,
        published_at: rep.published_at,
        scenes: out.scenes?.length ? out.scenes : null,
        model: out.model,
        version: PROMPT_VERSION,
      },
      { onConflict: 'cluster_id,tier' },
    ),
    'summaries upsert',
  );
  // 상세 관심사 태그에 큰 분류를 더한다. 큰 분류의 why는 가장 관련 높은 자식의 문구를 쓴다
  // 범위 밖 분야(사회·생활 등)로 요약된 소식은 관련도를 낮춘다(core/sections focusFactor, 2026-12-04 점검)
  const focus = focusFactor(out.category);
  const topics = withParents(out.topics)
    .filter((t) => !isNewsSection(t.topicId))
    // 회원이 직접 적은 키워드('c-')·관심 링크('s-')는 그대로(core/sections inFocus와 같게)
    .map((t) => (focus < 1 && !isCustomTopicId(t.topicId) && !isLinkTopicId(t.topicId) ? { ...t, relevance: Math.round(t.relevance * focus * 100) / 100 } : t));
  const whyByTopic = new Map(out.why.map((w) => [w.topicId, w.text]));
  for (const t of [...out.topics].sort((a, b) => b.relevance - a.relevance)) {
    const parent = TOPIC_BY_ID.get(t.topicId)?.parent;
    const text = whyByTopic.get(t.topicId);
    if (parent && text && !whyByTopic.has(parent)) whyByTopic.set(parent, text);
  }
  const whys = [...whyByTopic].map(([topicId, text]) => ({ topicId, text }));
  if (tier === 'basic') {
    check(
      await db.from('cluster_topics').delete().eq('cluster_id', clusterId).not('topic_id', 'in', `(${NEWS_SECTIONS.map((t) => t.id).join(',')})`).not('topic_id', 'like', 's-%'),
      'cluster_topics delete',
    );
    if (topics.length && !linkOnly) {
      check(
        await db.from('cluster_topics').insert(topics.map((t) => ({ cluster_id: clusterId, topic_id: t.topicId, relevance: t.relevance }))),
        'cluster_topics insert',
      );
    }
    // 언론사 섹션으로 붙은 경제·부동산 헤드라인 표(관련도 1)도 같은 값으로 낮춘다
    if (focus < 1) {
      check(await db.from('cluster_topics').update({ relevance: focus }).eq('cluster_id', clusterId).in('topic_id', [...FOCUS_SECTIONS]), 'cluster_topics focus');
    }
  }
  if (whys.length) {
    check(
      await db.from('cluster_why').upsert(
        whys.map((w) => ({
          cluster_id: clusterId,
          topic_id: w.topicId,
          tier,
          why: `${whyLead(nameOf.get(w.topicId) ?? w.topicId)}: ${w.text}`,
        })),
        { onConflict: 'cluster_id,topic_id,tier' },
      ),
      'cluster_why upsert',
    );
  }
  return 'ok';
}

/**
 * 분야 몫(2026-11-10 사용자 '온보딩에 스포츠·엔터가 없다'): 최근 48시간 안에 요약된 소식이 없는 분야마다 가장 큰 소식 하나.
 * 요약은 배송 때 그 사람 소식만 만들어서, 받는 회원이 없는 분야는 요약이 안 생겨 온보딩 '끌리는 소식' 고르기에 타일이 빠진다
 * 2026-11-29 경제·부동산만 다루고 온보딩이 없어져 다루는 분야(FOCUS_SECTIONS)만 돈다(정치·스포츠 같은 분야 요약에 AI 비용을 쓰지 않게)
 */
function showcasePicks(candidates: Awaited<ReturnType<typeof loadCandidates>>, day: string): number[] {
  const out: number[] = [];
  for (const section of FOCUS_SECTIONS) {
    const inSection = candidates.filter((c) => c.topics.some((t) => t.topicId === section));
    if (inSection.some((c) => c.summarized && c.ageHours <= 48)) continue;
    const best = rankFeed(inSection.filter((c) => !c.summarized && !c.isVideo), { [section]: 1 }, new Set(), { limit: 1, visible: 1, day })[0];
    if (best && !out.includes(best.clusterId)) out.push(best.clusterId);
  }
  return out;
}

/** 오후 수집 한 번에 다시 요약하는 묶음 수 상한(평일 하루 0~3개쯤) */
const REFRESH_MAX = 4;

/**
 * 장 마감 뒤 다시 요약(오후 수집 ingest_pm 16:40, 퇴근길 브리핑 앞, 2026-12-13): 오늘 장중(06:00~15:30)에 요약한 국내 증시 묶음에
 * 마감 뒤 글이 들어왔으면 그 글을 기준으로(closeFirst) 다시 요약하고, 요약 벡터를 비워 중복 합치기(dedupe)가 새 요약으로 마감 기사 묶음과 합치게 한다.
 * 장이 쉬는 날은 하지 않는다. 한 묶음이 실패해도 나머지는 이어 간다. 다시 요약한 수를 돌려준다
 */
export async function refreshAfterClose(ctx: Ctx): Promise<number> {
  const date = kstDate(ctx.now);
  if (isMarketClosedDate(date)) return 0;
  const from = new Date(`${date}T06:00:00+09:00`).toISOString();
  const close = new Date(`${date}T15:30:00+09:00`).toISOString();
  const sums = check(
    await db.from('summaries').select('cluster_id,title').eq('tier', 'basic').gte('created_at', from).lt('created_at', close),
    'refresh summaries',
  ) as { cluster_id: number; title: string }[];
  const krx = sums.filter((x) => KRX_STORY.test(x.title)).map((x) => x.cluster_id);
  if (!krx.length) return 0;
  const late = check(
    await db.from('items').select('cluster_id,title,kind,published_at').in('cluster_id', krx).gte('published_at', close),
    'refresh items',
  ) as { cluster_id: number; title: string; kind: string; published_at: string | null }[];
  const ids = [...new Set(late.filter((i) => i.kind === 'article' && KRX_STORY.test(i.title)).map((i) => i.cluster_id))].slice(0, REFRESH_MAX);
  let done = 0;
  for (const id of ids) {
    try {
      if ((await summarizeCluster(ctx, id, 'basic', { videos: 0 })) !== 'ok') continue;
      check(await db.from('clusters').update({ summary_vec: null }).eq('id', id), 'refresh summary_vec');
      done++;
    } catch (e) {
      ctx.log(`  마감 뒤 다시 요약 실패 #${id}: ${String((e as Error).message ?? e).slice(0, 160)}`);
    }
  }
  ctx.log(`마감 뒤 다시 요약: 증시 묶음 ${krx.length}개 중 마감 뒤 글이 들어온 ${ids.length}개 → ${done}개`);
  ctx.stats.refreshAfterClose = { candidates: krx.length, queued: ids.length, done };
  return done;
}

export async function summarize(ctx: Ctx) {
  const audience = await loadAudience(ctx);
  // 내 관심 링크의 유튜브 채널 영상을 먼저(채널당 하루 1편·1시간·한 사람 90분·하루 상한). 실패해도 글 요약은 이어 간다
  try {
    await summarizeLinkVideos(ctx, audience);
  } catch (e) {
    ctx.log(`link videos 실패: ${String((e as Error).message ?? e).slice(0, 200)}`);
  }
  const candidates = await loadCandidates(ctx);
  const needed = new Map<number, number>(); // 묶음 → 가장 높은 유저 점수
  for (const a of audience) {
    const exclude = await withSimilarExcluded(a, candidates);
    const want = a.dailyItems + (a.plan === 'free' ? BUFFER.free : BUFFER.paid);
    for (const r of rankFeed(candidates, a.weights, exclude, { limit: want, visible: a.dailyItems, maxLinks: linkCap(a.dailyItems), day: ctx.date })) {
      const c = candidates.find((x) => x.id === r.clusterId)!;
      if (!c.summarized) needed.set(r.clusterId, Math.max(needed.get(r.clusterId) ?? 0, r.score));
    }
  }
  // 분야 몫(아래 showcasePicks). 받는 회원이 없는 분야도 요약된 소식이 하나는 있게
  const showcase = showcasePicks(candidates, ctx.date);
  const limit = ctx.budget?.summarizeLimit ?? env.summarizeLimit;
  const byUsers = [...needed].sort((a, b) => b[1] - a[1]).map(([id]) => id).filter((id) => !showcase.includes(id));
  const queue = [...showcase, ...byUsers].slice(0, Math.max(limit, showcase.length));
  ctx.log(`summarize: 유저 ${audience.length}명 · 후보 ${candidates.length}개 → 요약할 묶음 ${queue.length}개(상한 ${limit}, 분야 몫 ${showcase.length})`);

  const counts: Record<SummaryResult, number> = { ok: 0, skipped: 0, deferred: 0, failed: 0 };
  const budget = { videos: ctx.budget?.videoLimit ?? env.videoLimit };
  let quotaHit = false;
  await mapLimit(queue, 3, async (id) => {
    if (quotaHit) return;
    // 서버 함수 시간이 모자라면 남은 요약은 다음 실행으로
    if (ctx.budget?.deadline && Date.now() > ctx.budget.deadline) {
      counts.deferred++;
      return;
    }
    try {
      const r = await summarizeCluster(ctx, id, 'basic', budget);
      counts[r]++;
    } catch (e) {
      if (e instanceof GeminiQuotaError) {
        quotaHit = true;
        ctx.log(`  하루 할당량 소진(${e.model}). 남은 요약은 다음 실행으로 미룸`);
        return;
      }
      counts.failed++;
      ctx.log(`  요약 실패 #${id}: ${String((e as Error).message ?? e).slice(0, 160)}`);
    }
  });
  ctx.stats.summarize = { users: audience.length, candidates: candidates.length, queued: queue.length, ...counts, quotaHit };
  ctx.log(`summarize: 완료 ${counts.ok} · 소식 아님 ${counts.skipped} · 미룸 ${counts.deferred} · 실패 ${counts.failed}`);
}
