import { firstDayOf } from '@maengo/core/briefing-script';
import { freeBriefingKey, type BriefingGroup } from '../listen-free';
import 'server-only';
import { tidyAmount } from '@maengo/core/amount';
import { briefText } from '@maengo/core/josa';
import { briefingKey } from '../briefing-when';
import { isNotPhoto } from '../photo';
import { articleToken } from './share-token';
import { cache } from 'react';
import { after } from 'next/server';
import { isCategory, type CategoryId } from '@maengo/core/categories';
import { excludesCluster, feedbackDelta, linkCap, popularityBoost, rankDistinct, WEIGHT_MAX, WEIGHT_MIN, type Impact, type RankCandidate, type SimilarityKey } from '@maengo/core/feed';
import { assembleClusterInfo, partsOfEmbedded, TIERS, type ClusterInfo, type EmbeddedCluster, type ItemRow, type RepRow, type SummaryRow, type WhyRow } from '../cluster-info';
import { libraryTerms } from '../library-search';
import { beforeNotify, kstDate, kstDateLabel, kstDayLabel, kstGreetingDate, notifyTimeLabel, notifyTimeMs, publishedLabel } from '@maengo/core/kst';
import { daysBefore } from '@maengo/core/plans';
import { pressName } from '@maengo/core/title';
import { isLinkTopicId, rankingWeights, whyLead } from '@maengo/core/topics';
import { briefingSlot, COMMON_BRIEFING, FOCUS_SECTIONS, isSection, SECTIONS, sectionOf, sectionOfTopic, type BriefingSlot, type SectionId } from '@maengo/core/sections';
import { youtubeId, youtubeThumbnail } from '@maengo/core/youtube';
import type { FeedbackKind } from '@maengo/core/types';
import type { FeedItem, LibraryData, LibraryEntry, LibraryReadFilter, ProfileView, TodayData } from '../types';
import { ai } from './ai';
import { isAdmin } from './admin';
import { noteBoosterSignal } from './booster';
import { db, must } from './db';
import { instantBuilding } from './instant-lock';
import { entitlements, type Profile } from './profile';
import { topicNames } from './topics';
import { hadSubscription } from './billing';
import { recentSignupGift } from './wallet';

// 피드 읽기. 소식(요약·why·토픽)은 일일 파이프라인(pipeline/)이 Supabase에 만들어 두고, 웹은 읽기만 한다.
// 웹에서는 LLM을 부르지 않는다. 오늘 피드가 아직 없으면(배치 전·토픽 변경 후 다시 만들기) 이미 요약된 소식으로 바로 랭킹한다.

/** 랭킹은 늘 최대치(10개)까지 저장하고, 보여 줄 개수만 플랜으로 정한다 */
const MAX_DAILY = 10;
const HOUR = 3600_000;

/** 글을 소리 내어 읽는 데 걸리는 시간(초, 어림값). 지금 음성은 초당 약 7.4자(2026-11-10 운영 DB 실측) */
function readSeconds(text: string): number {
  return Math.max(5, Math.round(text.replace(/\s+/g, ' ').trim().length / 7.4));
}

/**
 * 지금 보여 줄 브리핑(2026-11-10 하루 두 번). 오전이면 출근길, 오후면 퇴근길. 퇴근길 소식이 아직 없으면(오후 배송 전) 출근길을 계속 보여 준다
 */
function displaySlot(rows: readonly Pick<FeedRow, 'slot'>[], now = new Date()): BriefingSlot {
  // 로컬 확인용: 개발 서버에서만 DEV_BRIEFING_SLOT=am|pm으로 시각과 관계없이 볼 브리핑을 고른다
  const forced = process.env.NODE_ENV !== 'production' ? process.env.DEV_BRIEFING_SLOT : undefined;
  const wanted = forced === 'am' || forced === 'pm' ? forced : briefingSlot(now);
  return wanted === 'pm' && rows.some((r) => r.slot === 'pm') ? 'pm' : 'am';
}

interface FeedRow {
  rank: number;
  clusterId: number;
  topicId: string;
  /** 어느 브리핑에서 받았는지(2026-11-10). 예전 줄은 am */
  slot?: 'am' | 'pm';
}

interface FeedDay {
  date: string;
  rows: FeedRow[];
  visible: number;
  /** 맹고를 써서 더 받은 개수 */
  extra: number;
  /** 피드 줄과 같이 읽어 둔 소식 내용(readDay withInfo). 없으면 itemsFor가 따로 읽는다 */
  info?: Map<number, ClusterInfo>;
}

// ---- 오늘 피드 만들기(파이프라인 rank 단계와 같은 규칙. 알아요와 비슷한 소식 빼기는 배치에서만 한다) ----

async function exclusions(userId: string, today: string): Promise<Set<number>> {
  const [feeds, reads, feedback] = await Promise.all([
    db.from('feeds').select('cluster_id,date').eq('user_id', userId).neq('date', today),
    db.from('reads').select('cluster_id,read_at,listened_at').eq('user_id', userId),
    db.from('feedback').select('cluster_id,kind').eq('user_id', userId),
  ]);
  const out = new Set<number>();
  for (const r of must(feeds, 'feeds') as { cluster_id: number }[]) out.add(r.cluster_id);
  for (const r of must(reads, 'reads') as { cluster_id: number; read_at: string | null; listened_at: string | null }[]) if (r.read_at || r.listened_at) out.add(r.cluster_id);
  for (const r of must(feedback, 'feedback') as { cluster_id: number; kind: FeedbackKind }[]) if (excludesCluster(r.kind)) out.add(r.cluster_id);
  return out;
}

async function weightsOf(userId: string): Promise<Record<string, number>> {
  const rows = must(await db.from('user_topics').select('topic_id,weight').eq('user_id', userId), 'user_topics') as { topic_id: string; weight: number }[];
  return Object.fromEntries(rows.map((r) => [r.topic_id, r.weight]));
}

/** 소식을 고를 때의 가중치: 내 관심 링크는 지금 플랜 개수까지만(Free 0개, 칸 번호 순. 파이프라인 audience.ts와 같은 규칙) */
async function rankWeightsOf(profile: Profile): Promise<Record<string, number>> {
  const rows = must(await db.from('user_topics').select('topic_id,weight,slot').eq('user_id', profile.id), 'user_topics') as { topic_id: string; weight: number; slot: number | null }[];
  return rankingWeights(rows, entitlements(profile).linkLimit);
}

/** 지난 days일(기본 7일) 안에 요약이 끝난 소식 */
async function summarizedCandidates(days = 7): Promise<RankCandidate[]> {
  const since = new Date(Date.now() - days * 24 * HOUR).toISOString();
  const rows = must(
    await db
      .from('summaries')
      .select('cluster_id, title, impact, clusters!inner(first_seen_at,size,is_video,skip_reason,rep:items!clusters_rep_item_id_fkey(views,hn_points,published_at,sources(weight,lang)))')
      .eq('tier', 'basic')
      .gte('clusters.first_seen_at', since)
      .is('clusters.skip_reason', null),
    'candidates',
  ) as unknown as {
    cluster_id: number;
    title: string;
    impact: Impact | null;
    clusters: {
      first_seen_at: string;
      size: number;
      is_video: boolean;
      rep: { views: number | null; hn_points: number | null; published_at: string | null; sources: { weight: number; lang: string } | null } | null;
    };
  }[];
  if (!rows.length) return [];
  const topics = must(
    await db.from('cluster_topics').select('cluster_id,topic_id,relevance').in('cluster_id', rows.map((r) => r.cluster_id)),
    'cluster_topics',
  ) as { cluster_id: number; topic_id: string; relevance: number }[];
  const byCluster = new Map<number, { topicId: string; relevance: number }[]>();
  for (const t of topics) (byCluster.get(t.cluster_id) ?? byCluster.set(t.cluster_id, []).get(t.cluster_id)!).push({ topicId: t.topic_id, relevance: t.relevance });
  const now = new Date();
  return rows
    .filter((r) => byCluster.has(r.cluster_id))
    .map((r) => {
      const rep = r.clusters.rep;
      return {
        id: r.cluster_id,
        ageHours: (now.getTime() - Date.parse(r.clusters.first_seen_at)) / HOUR,
        sourceWeight: rep?.sources?.weight ?? 1,
        lang: rep?.sources?.lang,
        popularity: rep ? popularityBoost({ sourceWeight: 1, views: rep.views, hnPoints: rep.hn_points, publishedAt: rep.published_at }, now) : 1,
        size: r.clusters.size,
        isVideo: r.clusters.is_video,
        topics: byCluster.get(r.cluster_id)!,
        title: r.title,
        impact: r.impact,
      };
    });
}

/** 같은 사건 빼기(rankDistinct)에 쓸 묶음 중심 벡터를 후보에 채운다. 묶음당 9KB 남짓이라 추린 후보와 오늘 피드 것만 읽는다 */
async function fillCentroids(candidates: RankCandidate[]): Promise<void> {
  const need = candidates.filter((c) => !c.centroid);
  if (!need.length) return;
  const rows = must(await db.from('clusters').select('id,centroid').in('id', need.map((c) => c.id)), 'centroids') as { id: number; centroid: unknown }[];
  const vectorOf = (v: unknown) => (Array.isArray(v) ? (v as number[]) : typeof v === 'string' && v.startsWith('[') ? (JSON.parse(v) as number[]) : null);
  const byId = new Map(rows.map((r) => [r.id, vectorOf(r.centroid)]));
  for (const c of need) c.centroid = byId.get(c.id) ?? null;
}

/** 오늘 피드에 이미 있는 소식(새로 고를 때 같은 사건인지 견줄 기준). 후보 기간 밖의 소식은 견주지 않는다 */
async function priorOf(rows: FeedRow[], candidates: RankCandidate[]): Promise<SimilarityKey[]> {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const mine = rows.flatMap((r) => (byId.has(r.clusterId) ? [{ c: byId.get(r.clusterId)!, topicId: r.topicId }] : []));
  await fillCentroids(mine.map((m) => m.c));
  return mine.map(({ c, topicId }) => ({ centroid: c.centroid, topicId, ageHours: c.ageHours }));
}

/** 공통 브리핑(core/sections COMMON_BRIEFING, 2026-12-24)의 그날 출근길 목록(pipeline/src/lib/common-feed.ts). 없거나 못 읽으면 null */
async function commonMorning(date: string): Promise<FeedRow[] | null> {
  const { data, error } = await db.from('briefing_common').select('items').eq('date', date).eq('slot', 'am').maybeSingle();
  if (error || !Array.isArray((data as { items?: unknown } | null)?.items)) return null;
  const rows = ((data as { items: { c: number; t: string }[] }).items)
    .map((x, i) => ({ rank: i + 1, clusterId: Number(x?.c), topicId: String(x?.t ?? '') }))
    .filter((x) => Number.isFinite(x.clusterId) && x.topicId);
  return rows.length ? rows : null;
}

async function buildToday(profile: Profile, date: string): Promise<FeedRow[]> {
  // 공통 브리핑이면 그날 공통 목록을 그대로(모두 같은 브리핑). 아직 없으면 아래처럼 이미 요약된 소식으로
  const common = COMMON_BRIEFING ? await commonMorning(date) : null;
  if (common) {
    must(
      await db.from('feeds').upsert(
        common.map((r) => ({ user_id: profile.id, date, rank: r.rank, cluster_id: r.clusterId, topic_id: r.topicId })),
        { onConflict: 'user_id,date,rank', ignoreDuplicates: true },
      ),
      'feeds insert common',
    );
    return common;
  }
  const [candidates, weights, exclude] = await Promise.all([summarizedCandidates(), rankWeightsOf(profile), exclusions(profile.id, date)]);
  // 내 관심 링크 글은 하루 소식의 절반까지(D19). 같은 사건을 다룬 소식은 뒤로 미룬다(2026-10-28)
  const opts = { limit: MAX_DAILY, visible: entitlements(profile).dailyItems, maxLinks: linkCap(entitlements(profile).dailyItems), day: date };
  const ranked = (await rankDistinct(candidates, weights, exclude, opts, fillCentroids)).map((r, i) => ({ rank: i + 1, clusterId: r.clusterId, topicId: r.topicId }));
  if (ranked.length) {
    must(
      await db.from('feeds').upsert(
        ranked.map((r) => ({ user_id: profile.id, date, rank: r.rank, cluster_id: r.clusterId, topic_id: r.topicId })),
        { onConflict: 'user_id,date,rank', ignoreDuplicates: true },
      ),
      'feeds insert',
    );
  }
  return ranked;
}

/** 피드 줄 그대로(feeds 표) */
const FEED_COLS = 'rank,cluster_id,topic_id,slot';
/**
 * 피드 줄에 소식 내용(요약·why·묶인 글)을 같이 받는다(PostgREST embed). 전엔 피드를 읽고 나서 소식 내용을 또 읽어 DB를 두 번 오갔다(2026-10-19).
 * clusters↔items는 외래 키가 둘(items.cluster_id, clusters.rep_item_id)이라 어느 쪽인지 적어 준다
 */
const FEED_WITH_INFO = `${FEED_COLS},clusters!inner(rep_item_id,summaries(cluster_id,tier,title,short,body,category,author,published_at,scenes),cluster_why(cluster_id,topic_id,tier,why),items!items_cluster_id_fkey(id,cluster_id,canonical_url,kind,author,image_url,sources(name)))`;

interface FeedRowRaw {
  rank: number;
  cluster_id: number;
  topic_id: string;
  slot?: 'am' | 'pm';
  clusters?: EmbeddedCluster | null;
}

/** 그날 피드. withInfo면 소식 내용까지 한 번에 읽어 info에 둔다 */
async function readDay(userId: string, date: string, { withInfo = false } = {}): Promise<FeedDay | null> {
  let feedQuery = db.from('feeds').select(withInfo ? FEED_WITH_INFO : FEED_COLS).eq('user_id', userId).eq('date', date);
  if (withInfo) feedQuery = feedQuery.in('clusters.summaries.tier', TIERS).in('clusters.cluster_why.tier', TIERS);
  const [day, feeds] = await Promise.all([
    db.from('feed_days').select('visible,extra').eq('user_id', userId).eq('date', date).maybeSingle(),
    feedQuery.order('rank'),
  ]);
  const d = must(day, 'feed_days') as { visible: number; extra: number } | null;
  if (!d) return null;
  const raw = must(feeds, 'feeds') as unknown as FeedRowRaw[];
  const rows = raw.map((r) => ({ rank: r.rank, clusterId: r.cluster_id, topicId: r.topic_id, slot: r.slot ?? 'am' }));
  const info = withInfo ? assembleClusterInfo(rows.map((r) => r.clusterId), partsOfEmbedded(raw)) : undefined;
  return { date, rows, visible: d.visible, extra: d.extra, info };
}

/** 전에 받은 피드가 있는지. 가입하고 아직 한 번도 받지 않았으면 false */
const hadFeedBefore = cache(async (userId: string, date: string): Promise<boolean> => {
  const { count, error } = await db.from('feed_days').select('date', { count: 'exact', head: true }).eq('user_id', userId).lt('date', date);
  if (error) throw new Error(`feed_days: ${error.message}`);
  return (count ?? 0) > 0;
});

/**
 * 오늘 보여 줄 개수: 지금 플랜 기본 + 맹고로 더 받은 개수(체험을 시작하면 바로 늘어난다). 이미 보여 준 개수보다 줄이지는 않는다:
 * 체험·Premium이 낮에 끝나 플랜이 내려가도 받은 소식이 사라지지 않고(글이 안 열리거나 '하나 더 받기'가 그 소식을 다시 맹고로 받게 하지 않게) 다음 날부터 줄어든다
 */
const shownCount = (day: FeedDay, limit: number) => Math.max(day.visible, Math.min(day.rows.length, limit + day.extra));

/** 오늘 피드. 보여 주는 개수는 shownCount */
const todayFeed = cache(async (profile: Profile): Promise<FeedDay> => {
  const date = kstDate();
  const limit = entitlements(profile).dailyItems;
  let day = await readDay(profile.id, date, { withInfo: true });
  // 오늘 피드가 하루 맹고(+ 더 받은 것)보다 적으면(AI가 막혔던 때 만든 피드 등) 이미 요약된 소식으로 모자란 만큼 채운다.
  // 공통 브리핑(core/sections COMMON_BRIEFING)이면 채우지 않는다: 회원마다 다른 소식이 끼면 목록이 달라져 이슈 분석을 회원마다 새로 만든다
  if (day && !COMMON_BRIEFING && day.rows.length < limit + day.extra) day = await topUp(profile, day, limit + day.extra - day.rows.length);
  if (day) {
    const visible = shownCount(day, limit);
    if (visible !== day.visible) must(await db.from('feed_days').update({ visible }).eq('user_id', profile.id).eq('date', date), 'feed_days visible');
    return { ...day, visible };
  }
  // 가입하고 처음 온 사람은 저절로 채우지 않는다. '오늘 맹고 받기'를 눌러야 가져오거나 만든다(진행 상황을 보여 주려고)
  if (!(await hadFeedBefore(profile.id, date))) return { date, rows: [], visible: 0, extra: 0 };
  // 하루 소식은 알림 시각에 지급한다(1분마다 도는 배송이 그때 골라 요약해 만든다). 그 전과 알림 뒤 10분은 배송을 기다린다
  if (beforeNotify(profile.notifyAt, new Date(), DELIVERY_GRACE_MS)) return { date, rows: [], visible: 0, extra: 0 };
  // 알림 시각이 한참 지났는데 오늘 피드가 없다(배송이 못 만든 날). 이미 요약된 소식으로 만든다. 배송은 있는 피드를 건너뛴다
  const rows = await buildToday(profile, date);
  const visible = Math.min(rows.length, limit);
  if (rows.length) {
    must(
      await db.from('feed_days').upsert({ user_id: profile.id, date, visible, built_by: 'web' }, { onConflict: 'user_id,date', ignoreDuplicates: true }),
      'feed_days insert',
    );
  }
  return { date, rows, visible, extra: 0 };
});

/**
 * 오늘 피드를 need개까지 채운다: 최근 한 달 안에 요약이 끝났지만 준 적 없는 소식만(지난 피드·읽음·싫어요·오늘 것 빼고).
 * AI는 부르지 않는다. 같은 자리에 두 번 들어가면 뒤의 것은 무시된다(순번 충돌).
 */
async function topUp(profile: Profile, day: FeedDay, need: number): Promise<FeedDay> {
  const [candidates, weights, exclude] = await Promise.all([summarizedCandidates(MORE_DAYS), rankWeightsOf(profile), exclusions(profile.id, day.date)]);
  for (const r of day.rows) exclude.add(r.clusterId);
  // 오늘 피드에 있는 소식과 같은 사건인 소식은 뒤로 미룬다
  const picked = await rankDistinct(candidates, weights, exclude, { limit: need, prior: await priorOf(day.rows, candidates) }, fillCentroids);
  if (!picked.length) return day;
  let rank = day.rows.at(-1)?.rank ?? 0;
  const rows = picked.map((p) => ({ rank: ++rank, clusterId: p.clusterId, topicId: p.topicId }));
  const { error } = await db
    .from('feeds')
    .upsert(rows.map((r) => ({ user_id: profile.id, date: day.date, rank: r.rank, cluster_id: r.clusterId, topic_id: r.topicId })), { onConflict: 'user_id,date,rank', ignoreDuplicates: true });
  if (error) {
    console.error('feeds top-up', error.message);
    return day;
  }
  return (await readDay(profile.id, day.date, { withInfo: true })) ?? day;
}

/** 오늘 피드를 채울 때 찾아보는 기간: 최근 14일(topUp, 2026-11-12 30일 → 14일: 보관함과 같은 기간) */
const MORE_DAYS = 14;

const visibleRows = (day: FeedDay | null) => (day ? day.rows.slice(0, day.visible) : []);

/**
 * '오늘 소식 받기'(api/feed/today)가 다시 만들어도 되는지 본다. 오늘 화면과 같은 기준(todayFeed의 보여 줄 칸 중 요약이 남은 소식)으로
 * 보일 소식이 있으면 막는다. 줄은 있어도 묶음이 합쳐지거나 지워져 보일 게 없으면 오늘 화면이 비어 '오늘 소식 받기'가 보이므로 그때는 다시 만든다.
 * extra는 맹고로 더 받은 개수(다시 만들어도 지킨다, restoreTodayExtra)
 */
export async function todayForRebuild(profile: Profile): Promise<{ date: string; hasItems: boolean; extra: number }> {
  const day = await todayFeed(profile);
  const rows = visibleRows(day);
  const info = rows.length ? (day.info ?? (await clusterInfo(rows.map((r) => r.clusterId)))) : new Map<number, ClusterInfo>();
  const hasItems = rows.some((r) => info.has(r.clusterId));
  return { date: day.date, hasItems, extra: day.extra };
}

/**
 * 다시 만들기가 소식 없이 끝났거나 실패해 그날 행(feed_days)이 지워졌으면, 맹고로 더 받은 개수(extra)만 든 빈 행을 되살린다.
 * 행이 있으면(잘 만들어졌으면) 그대로 둔다. 빈 행이면 오늘 화면을 열 때 요약된 소식으로 하루 맹고 + extra만큼 채워 본다(todayFeed → topUp)
 */
export async function restoreTodayExtra(userId: string, date: string, extra: number): Promise<void> {
  if (extra <= 0) return;
  try {
    const { error } = await db
      .from('feed_days')
      .upsert({ user_id: userId, date, visible: 0, extra, built_by: 'web' }, { onConflict: 'user_id,date', ignoreDuplicates: true });
    if (error) console.error('[instant] 더 받은 개수 되살리기 실패', error.message);
  } catch (e) {
    console.error('[instant] 더 받은 개수 되살리기 실패', String((e as Error)?.message ?? e));
  }
}

export async function rebuildFeed(profile: Profile) {
  const date = kstDate();
  must(await db.from('feeds').delete().eq('user_id', profile.id).eq('date', date), 'feeds delete');
  must(await db.from('feed_days').delete().eq('user_id', profile.id).eq('date', date), 'feed_days delete');
}

/**
 * 지금까지 받은 소식(설정 > 플랜, 2026-12-03 사용자 '오늘 받은 소식 개수는 빼고 제한 없이 누적으로, 여태까지 몇 개 받았는지 혜택으로 인지하게').
 * 지난날 피드 줄 수 + 오늘 보여 준 수(오늘 피드는 채우는 중에 더 들어 있을 수 있어 보여 준 수만). 하루 한도(10+10)는 보이지 않는다.
 * 피드는 14일이 지나면 지우므로 지운 줄 수(profiles.received_past, prune_archive가 더한다, 마이그레이션 20270102120000)를 더한다. 그 칸이 아직 없으면 남은 것만 센다
 */
export async function receivedTotal(profile: Profile): Promise<number> {
  const today = kstDate();
  const [past, day, gone] = await Promise.all([
    db.from('feeds').select('cluster_id', { count: 'exact', head: true }).eq('user_id', profile.id).lt('date', today),
    todayFeed(profile),
    db.from('profiles').select('received_past').eq('id', profile.id).maybeSingle(),
  ]);
  if (past.error) throw new Error(`feeds count: ${past.error.message}`);
  return ((gone.data as { received_past: number } | null)?.received_past ?? 0) + (past.count ?? 0) + day.visible;
}

/**
 * '남은 소식 더 받기'(api/feed/today/fill)가 보는 오늘 상태: 오늘 피드가 있는지, 지금 브리핑(출근길·퇴근길)과 거기 보여 주는 개수, 브리핑 하나에 받을 수 있는 수(하루 소식).
 * 오늘 화면의 '남은 소식 N개'(TodayList: 플랜 하루 소식 - 지금 브리핑 소식 수)와 같은 기준이다(2026-11-12: 하루 전체로 세서 퇴근길이 모자라도 채우지 못했다).
 * todayFeed가 이미 요약된 소식으로 먼저 채운 뒤의 값이라, 여기서 모자란 만큼은 AI로 새로 만들어야 한다
 */
export async function todayFillStatus(profile: Profile): Promise<{ hasFeed: boolean; slot: BriefingSlot; shown: number; want: number }> {
  const day = await todayFeed(profile);
  const slot = displaySlot(day.rows);
  const shown = visibleRows(day).filter((r) => (r.slot ?? 'am') === slot).length;
  return { hasFeed: day.rows.length > 0, slot, shown, want: entitlements(profile).dailyItems };
}

/** 보관함에서 볼 수 있는 가장 오래된 날(plans 표 archive_days, Free 최근 30일·Premium 180일). null이면 전부 */
function archiveFrom(profile: Profile, today: string): string | null {
  const days = entitlements(profile).archiveDays;
  return days === null ? null : daysBefore(today, days - 1);
}

/** 오늘을 뺀 지난 피드(최신순). 플랜이 보여 주는 기간만. today는 오늘 날짜(todayFeed와 같은 kstDate())라서 오늘 피드와 나란히 읽을 수 있다 */
async function pastDays(profile: Profile, today: string): Promise<FeedDay[]> {
  const from = archiveFrom(profile, today);
  let dayQuery = db.from('feed_days').select('date,visible,extra').eq('user_id', profile.id).neq('date', today);
  let feedQuery = db.from('feeds').select(`date,${FEED_COLS}`).eq('user_id', profile.id).neq('date', today);
  if (from) {
    dayQuery = dayQuery.gte('date', from);
    feedQuery = feedQuery.gte('date', from);
  }
  const [days, feeds] = await Promise.all([dayQuery.order('date', { ascending: false }), feedQuery.order('rank')]);
  const rowsByDate = new Map<string, FeedRow[]>();
  for (const r of must(feeds, 'feeds') as { date: string; rank: number; cluster_id: number; topic_id: string; slot: BriefingSlot }[]) {
    (rowsByDate.get(r.date) ?? rowsByDate.set(r.date, []).get(r.date)!).push({ rank: r.rank, clusterId: r.cluster_id, topicId: r.topic_id, slot: r.slot });
  }
  return (must(days, 'feed_days') as { date: string; visible: number; extra: number }[]).map((d) => ({ date: d.date, visible: d.visible, extra: d.extra, rows: rowsByDate.get(d.date) ?? [] }));
}

/** 받은 피드 전체(최신순). 오늘 것은 지금 플랜 기준, 지난 날은 플랜이 보여 주는 기간만. 오늘과 지난 피드를 나란히 읽는다(플레이리스트용. 보관함 화면은 getLibrary) */
async function allDays(profile: Profile): Promise<FeedDay[]> {
  const [today, past] = await Promise.all([todayFeed(profile), pastDays(profile, kstDate())]);
  return [today, ...past];
}

/** 받은 피드 어디에서든 이 소식을 찾는다(보여 준 것만, 플랜이 보여 주는 기간만). 오늘 것이면 같이 읽어 둔 소식 내용(info)도 준다 */
async function findRow(profile: Profile, clusterId: number): Promise<{ row: FeedRow; date: string; info?: Map<number, ClusterInfo> } | null> {
  const today = await todayFeed(profile);
  const hitToday = visibleRows(today).find((r) => r.clusterId === clusterId);
  if (hitToday) return { row: hitToday, date: today.date, info: today.info };
  const from = archiveFrom(profile, today.date);
  // 북마크한 소식은 보관 기간이 지나도 연다(2026-11-12, 보관함 library_page와 같은 규칙)
  const starred = from
    ? Boolean(((await db.from('reads').select('starred').eq('user_id', profile.id).eq('cluster_id', clusterId).maybeSingle()).data as { starred: boolean | null } | null)?.starred)
    : false;
  // 어느 브리핑 것인지도 읽는다: 빠뜨리면 모두 출근길로 봐서, 지난 날 퇴근길 글에 이슈 분석 조각이 붙지 않았다(2027-01-02)
  let query = db.from('feeds').select('date,rank,topic_id,slot').eq('user_id', profile.id).eq('cluster_id', clusterId).neq('date', today.date);
  if (from && !starred) query = query.gte('date', from);
  const rows = must(await query.order('date', { ascending: false }), 'feeds') as { date: string; rank: number; topic_id: string; slot: BriefingSlot }[];
  if (!rows.length) return null;
  // 보관함처럼 '그날 앞에서부터 visible개'로 본다(순번은 중복 합치기·채우기로 비는 칸이 있어 순번 숫자로 비교하면 안 된다).
  // 들어 있는 날들의 visible과 줄을 한 번에 읽는다(전엔 날마다 두 번씩 오갔다)
  const dates = rows.map((r) => r.date);
  const [days, shown] = await Promise.all([
    db.from('feed_days').select('date,visible').eq('user_id', profile.id).in('date', dates),
    db.from('feeds').select('date,cluster_id').eq('user_id', profile.id).in('date', dates).order('rank'),
  ]);
  const visibleOf = new Map((must(days, 'feed_days') as { date: string; visible: number }[]).map((d) => [d.date, d.visible]));
  const shownByDate = new Map<string, number[]>();
  for (const r of must(shown, 'feeds day') as { date: string; cluster_id: number }[]) (shownByDate.get(r.date) ?? shownByDate.set(r.date, []).get(r.date)!).push(r.cluster_id);
  for (const r of rows) {
    const visible = visibleOf.get(r.date);
    if (visible === undefined) continue;
    if ((shownByDate.get(r.date) ?? []).slice(0, visible).includes(clusterId)) return { row: { rank: r.rank, clusterId, topicId: r.topic_id, slot: r.slot }, date: r.date };
  }
  return null;
}

export async function isInUserFeed(profile: Profile, clusterId: number): Promise<boolean> {
  return (await findRow(profile, clusterId)) !== null;
}

// ---- 소식 내용 ----

/** 소식 여러 개를 한 번에 읽는다(네 표를 나란히). 피드 줄과 같이 받은 것(readDay withInfo)이 없을 때만 쓴다. 조립은 lib/cluster-info.ts */
async function clusterInfo(ids: number[]): Promise<Map<number, ClusterInfo>> {
  if (!ids.length) return new Map();
  const [summaries, whys, clusters, items] = await Promise.all([
    db.from('summaries').select('cluster_id,tier,title,short,body,category,author,published_at,scenes').in('cluster_id', ids).in('tier', TIERS),
    db.from('cluster_why').select('cluster_id,topic_id,tier,why').in('cluster_id', ids).in('tier', TIERS),
    db.from('clusters').select('id,rep_item_id').in('id', ids),
    db.from('items').select('id,cluster_id,canonical_url,kind,author,image_url,sources(name)').in('cluster_id', ids),
  ]);
  return assembleClusterInfo(ids, {
    summaries: must(summaries, 'summaries') as SummaryRow[],
    whys: must(whys, 'cluster_why') as WhyRow[],
    reps: must(clusters, 'clusters') as RepRow[],
    items: must(items, 'items') as unknown as ItemRow[],
  });
}

function toItem(row: FeedRow, date: string, c: ClusterInfo, now: Date, names: Map<string, string>): FeedItem {
  const topicName = names.get(row.topicId) ?? row.topicId;
  const videoId = c.kind === 'video' ? youtubeId(c.url) : null;
  return {
    rank: row.rank,
    clusterId: row.clusterId,
    token: articleToken(row.clusterId),
    feedDate: date,
    title: c.title,
    kind: c.kind,
    category: c.category,
    sourceLabel: c.sourceLabel,
    author: c.author ?? c.sourceLabel,
    publishedLabel: c.publishedAt ? publishedLabel(c.publishedAt, now) : '',
    publishedAt: c.publishedAt ?? null,
    coverage: c.coverage,
    url: c.url,
    thumbnail: videoId ? youtubeThumbnail(videoId) : null,
    photo: c.photo,
    slot: row.slot ?? 'am',
    // 화면의 분야는 소식 자신의 분류가 먼저(랭킹 토픽은 이 사람 비중에 따라 달라서 '저출생'이 경제로 보이기도 했다).
    // 2026-11-29 경제·부동산만 다루면서: 분류가 그 밖(세계·사회 등)인데 경제·부동산 관심사로 뽑혔으면 뽑힌 분야로(사용자 '맞춤 소식에 IT/과학, 세계, 사회가 보인다')
    section: focusSection(sectionOf({ category: c.category }), sectionOf({ topicIds: [row.topicId] })),
    sourceCount: c.sourceCount,
    shortSeconds: readSeconds(c.short),
    fullSeconds: readSeconds([c.title, ...c.body].join(' ')),
    // 목록 요약은 개조식(2026-12-19 사용자 '원고랑 권유 정도만 해요체이면 되지않나'). 그 전에 저장한 해요체 요약은 끝만 바꾼다(본문은 듣기 원고라 해요체)
    short: briefText(c.short, true),
    body: c.body,
    scenes: c.scenes,
    topicId: row.topicId,
    topicName,
    // why는 파이프라인이 토픽마다 만들어 둔다. 없으면 요약으로 대신한다(웹에서 LLM을 부르지 않으려고). 내 관심 링크 글은 AI 없이 고정 문구
    why: isLinkTopicId(row.topicId) ? `내 관심 링크 ${topicName}의 새 글: ${c.short}` : c.why.get(row.topicId) ?? `${whyLead(topicName)}: ${c.short}`,
  };
}

/** 화면 분야: 소식 분류가 다루는 분야면 그대로, 아니면 뽑힌 관심사의 분야가 다루는 분야일 때 그것, 둘 다 아니면 분류(예전 피드) */
export function focusSection(own: SectionId | null, viaTopic: SectionId | null): SectionId | null {
  if (own && FOCUS_SECTIONS.includes(own)) return own;
  if (viaTopic && FOCUS_SECTIONS.includes(viaTopic)) return viaTopic;
  return own ?? viaTopic;
}

/** rows의 소식을 FeedItem으로. known은 피드 줄과 같이 읽어 둔 소식 내용(readDay withInfo). 있으면 DB를 다시 오가지 않는다 */
async function itemsFor(profile: Profile, rows: FeedRow[], date: string, known?: Map<number, ClusterInfo>): Promise<FeedItem[]> {
  // 직접 입력한 관심사(사전에 없는 토픽)의 이름은 DB에서 찾는다
  const [info, names] = await Promise.all([known ?? clusterInfo(rows.map((r) => r.clusterId)), topicNames(rows.map((r) => r.topicId))]);
  const now = new Date();
  return rows.flatMap((r) => {
    const c = info.get(r.clusterId);
    return c ? [toItem(r, date, c, now, names)] : [];
  });
}

/** 보관함 플레이리스트: 받은 피드(보여 준 것)에 있는 소식만, 고른 순서대로 */
export async function playlistItems(profile: Profile, ids: number[]): Promise<FeedItem[]> {
  const want = new Set(ids);
  const byDate = new Map<string, FeedRow[]>();
  const seen = new Set<number>();
  for (const day of await allDays(profile)) {
    for (const row of visibleRows(day)) {
      if (!want.has(row.clusterId) || seen.has(row.clusterId)) continue;
      seen.add(row.clusterId);
      (byDate.get(day.date) ?? byDate.set(day.date, []).get(day.date)!).push(row);
    }
  }
  const items = (await Promise.all([...byDate].map(([date, rows]) => itemsFor(profile, rows, date)))).flat();
  const byId = new Map(items.map((i) => [i.clusterId, i]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function feedItems(profile: Profile, date = kstDate()): Promise<FeedItem[]> {
  const day = date === kstDate() ? await todayFeed(profile) : await readDay(profile.id, date, { withInfo: true });
  return itemsFor(profile, visibleRows(day), date, day?.info);
}

/** 상세 화면용. 오늘 것이 아니어도 받은 적 있는 소식이면 연다 */
export const findFeedItem = cache(async (profile: Profile, clusterId: number): Promise<{ item: FeedItem; isToday: boolean } | null> => {
  const found = await findRow(profile, clusterId);
  if (!found) return null;
  const [item] = await itemsFor(profile, [found.row], found.date, found.info);
  return item ? { item, isToday: found.date === kstDate() } : null;
});

/** 전체 글까지 다 읽는 시간. 한국어 읽기 속도를 분당 400자로 어림한다. */
function readMinutes(items: FeedItem[]): number {
  const chars = items.reduce((n, i) => n + i.body.join('').length + i.why.length, 0);
  return Math.max(1, Math.round(chars / 400));
}

async function readsAndFeedback(userId: string) {
  const [reads, feedback] = await Promise.all([
    db.from('reads').select('cluster_id,read_at,listened_at,starred').eq('user_id', userId),
    db.from('feedback').select('cluster_id,kind').eq('user_id', userId),
  ]);
  return {
    reads: must(reads, 'reads') as { cluster_id: number; read_at: string | null; listened_at: string | null; starred: boolean }[],
    feedback: must(feedback, 'feedback') as { cluster_id: number; kind: FeedbackKind }[],
  };
}

/** 알림 시각에 배송이 소식을 골라 요약하는 동안 화면이 따로 만들지 않고 기다리는 시간(같은 KST 날짜의 알림 시각부터 센다) */
const DELIVERY_GRACE_MS = 10 * 60_000;

/**
 * 알림 몇 분 전부터 '배송이 만드는 중'으로 보는지. 대신 보여 줄 지난 브리핑이 없을 때 남색 카드가 그 전엔 '다음 브리핑 n분 뒤에 와요',
 * 그 뒤엔 '브리핑을 준비하고 있어요'를 보인다
 */
const DELIVERY_LEAD_MS = 6 * 60_000;

/** 알림 6분 전보다 앞인지(배송이 아직 오늘 피드를 만들기 전) */
const beforeDelivery = (profile: Profile, now = new Date()) => beforeNotify(profile.notifyAt, now, -DELIVERY_LEAD_MS);

/**
 * 오늘 브리핑을 배송이 지급할 때까지 기다리는지(알림 시각 + 10분 전). 그동안은 화면에서 따로 만들지 않는다(오늘 소식 받기·더 받기 모두).
 * 2026-12-04 사용자 '8시 10분 전이면 퇴근시간에 받은 거 그대로 보여 줘, 지금 받기 이런 건 없어야 해': 그 전엔 지난 브리핑을 그대로 보여 준다(carriedBriefing).
 * 전에 받은 적 있는 사람만(처음 받는 사람은 바로 만든다)
 */
export async function waitingForDelivery(profile: Profile): Promise<boolean> {
  return beforeNotify(profile.notifyAt, new Date(), DELIVERY_GRACE_MS) && (await hadFeedBefore(profile.id, kstDate()));
}

/**
 * '오늘 소식 받기'가 처음 받는 사람의 소식을 넣을 날짜·브리핑. 아침 알림 시각 전이면 어제 퇴근길로 넣는다(2026-12-07 점검: 00:49에 가입하고 알림을 켠 회원의
 * 첫 소식이 그날 출근길로 들어가 08:10 배송이 '이미 받음(had)'으로 보고 첫 출근길 알림을 건너뛰었다. 7일 동안 자정~08:10 가입 셋).
 * 그러면 아침 알림 시각(12-08부터 7:10) 전엔 다른 회원처럼 지난 퇴근길로 보이고(carriedBriefing, 더 받기는 숨김), 그 시각에 새 출근길 소식과 알림을 받는다.
 * 전에 받은 적 있거나 오늘 줄이 이미 있으면 null(그대로 오늘로)
 */
export async function firstFeedTarget(profile: Profile, now = new Date()): Promise<{ date: string; slot: BriefingSlot } | null> {
  const today = kstDate(now);
  if (!beforeNotify(profile.notifyAt, now)) return null;
  const { count, error } = await db.from('feed_days').select('date', { count: 'exact', head: true }).eq('user_id', profile.id).lte('date', today);
  if (error) throw new Error(`feed_days: ${error.message}`);
  return count ? null : { date: daysBefore(today, 1), slot: 'pm' };
}

/** 오늘 브리핑 대신 보여 주는 지난 브리핑: 그날 피드(소식 내용까지)와 어느 브리핑인지 */
interface CarriedBriefing {
  day: FeedDay;
  slot: BriefingSlot;
}

/**
 * 오늘 브리핑이 오기 전(알림 시각 + 배송 기다림 10분 전)에 오늘 화면이 대신 보여 줄 지난 브리핑(2026-12-04 사용자 '8시 10분 전이면 퇴근시간에 받은 거 그대로').
 * 보여 준 소식이 있는 가장 가까운 지난 날의 퇴근길(없으면 출근길), 보관함이 보여 주는 기간 안에서만. 오늘 피드가 이미 있거나 알림 시각이 지났거나
 * 받은 브리핑이 없으면(처음 받는 사람) null. 같은 요청 안에서 오늘 화면·플레이어·듣기 권한이 같이 쓴다(react cache)
 */
const carriedBriefing = cache(async (profile: Profile): Promise<CarriedBriefing | null> => {
  const today = await todayFeed(profile);
  if (visibleRows(today).length || !beforeNotify(profile.notifyAt, new Date(), DELIVERY_GRACE_MS)) return null;
  const from = archiveFrom(profile, today.date);
  let dayQuery = db.from('feed_days').select('date').eq('user_id', profile.id).lt('date', today.date).gt('visible', 0);
  if (from) dayQuery = dayQuery.gte('date', from);
  const last = must(await dayQuery.order('date', { ascending: false }).limit(1).maybeSingle(), 'feed_days carried') as { date: string } | null;
  const day = last && (await readDay(profile.id, last.date, { withInfo: true }));
  if (!day) return null;
  const slot: BriefingSlot = visibleRows(day).some((r) => r.slot === 'pm') ? 'pm' : 'am';
  return carriedIds({ day, slot }).length ? { day, slot } : null;
});

/** 지난 브리핑의 소식(보여 준 것만, 피드 차례) */
const carriedIds = (c: CarriedBriefing) => visibleRows(c.day).filter((r) => (r.slot ?? 'am') === c.slot).map((r) => r.clusterId);

/** 오늘 화면 브리핑의 날짜: 오늘, 오늘 브리핑이 오기 전이면 대신 보여 주는 지난 브리핑의 날. 플레이어 '전체 듣기'가 이 날 소식으로 만든다 */
export async function briefingDate(profile: Profile): Promise<string> {
  return (await carriedBriefing(profile))?.day.date ?? kstDate();
}

/**
 * 오늘 받은 가장 새 브리핑의 키('2026-12-29|am', lib/briefing-when.ts briefingKey와 같은 글자). 아직 없으면 null.
 * 앱을 다시 열 때 지금 보는 것이 최신인지 묻는 데만 쓴다(api/feed/latest, 2026-12-29): 줄 하나만 읽고 아무것도 만들지 않는다
 */
export async function latestBriefingKey(profile: Profile): Promise<string | null> {
  const date = kstDate();
  const { data, error } = await db.from('feeds').select('slot').eq('user_id', profile.id).eq('date', date).order('slot', { ascending: false, nullsFirst: false }).limit(1);
  if (error) throw new Error(`feeds latest: ${error.message}`);
  const rows = (data ?? []) as Pick<FeedRow, 'slot'>[];
  return rows.length ? briefingKey({ date, slot: displaySlot(rows) }) : null;
}

/** 오늘 날짜로 배치가 성공한 적이 있는지(없으면 아직 오늘 소식을 고르기 전) */
async function batchRanToday(date: string): Promise<boolean> {
  const { count } = await db.from('pipeline_runs').select('id', { count: 'exact', head: true }).eq('date', date).eq('ok', true);
  return (count ?? 0) > 0;
}

/** 맨 위로 올릴 수 있는 소식: 그 브리핑의 가장 새 소식보다 이만큼(시간) 넘게 앞선 것은 뺀다(앞 브리핑 몫, 2026-12-25) */
const HEADLINE_FRESH_HOURS = 16;

/**
 * 받은 소식 중 가장 많은 언론이 다룬 것(2곳 이상)을 맨 위로(2026-11-10 사용자 '받은 이슈 중에 가장 헤드라인이 될 수 있는 게 가장 상위로').
 * 앞 브리핑 전에 나온 소식은 다룬 언론이 많아도 올리지 않는다(2026-12-25 사용자 '지난 소식이 다시 나오는 문제도 수정해': 하루 지난 상장 소식이 출근길 맨 위였다).
 * 나머지 차례는 그대로. 플레이어도 이 차례로 듣는다
 */
function headlineFirst(items: FeedItem[]): FeedItem[] {
  const times = items.map((it) => (it.publishedAt ? Date.parse(it.publishedAt) : NaN));
  const newest = Math.max(...times.filter((t) => Number.isFinite(t)));
  const fresh = (i: number) => !Number.isFinite(times[i]!) || !Number.isFinite(newest) || newest - times[i]! <= HEADLINE_FRESH_HOURS * 3600_000;
  let best = -1;
  items.forEach((it, i) => {
    if (fresh(i) && (it.sourceCount ?? 0) >= 2 && (best === -1 || (it.sourceCount ?? 0) > (items[best]!.sourceCount ?? 0))) best = i;
  });
  return best <= 0 ? items : [items[best]!, ...items.slice(0, best), ...items.slice(best + 1)];
}

/**
 * 가입 7일 안 회원(signupGift). 기능 안내·알림 권유 순서는 이것으로 '새 회원'을 가리고(IssueBoard·AppPushOffer·ListenWidget),
 * 가입 축하 '7일 무료 체험' 팝업은 offer일 때만 띄운다: 구독한 적 없는 Free만(2026-12-12 결제 점검: 이미 Premium이거나 체험을 쓴 사람에게도
 * '7일 무료로 써 보세요'가 떴다. 체험은 첫 구독만이라 다시 구독하면 바로 결제다, lib/server/billing.ts hadSubscription)
 */
async function signupGiftFor(profile: Profile): Promise<TodayData['signupGift']> {
  const gift = await recentSignupGift(profile.id, profile.createdAt);
  if (!gift) return null;
  return { ...gift, offer: profile.plan === 'free' && !(await hadSubscription(profile.id)) };
}

export async function getTodayData(profile: Profile): Promise<TodayData> {
  const [today, carried] = await Promise.all([todayFeed(profile), carriedBriefing(profile)]);
  // 오늘 브리핑이 오기 전이면 가장 최근에 받은 지난 브리핑을 그대로 보여 준다(2026-12-04 사용자)
  const day = carried?.day ?? today;
  // 가입 선물(가입 7일 안만 DB를 읽는다, wallet.ts recentSignupGift)
  const [allItems, { reads, feedback }, signupGift] = await Promise.all([
    itemsFor(profile, visibleRows(day), day.date, day.info),
    readsAndFeedback(profile.id),
    signupGiftFor(profile),
  ]);
  // 지금 브리핑(출근길·퇴근길)의 소식만 보여 준다. 다른 브리핑 소식은 보관함에 있다
  const slot = carried?.slot ?? displaySlot(day.rows);
  // 공통 브리핑은 배송이 차례를 정한다(줄기: 출근길 뉴욕 마감 → 큰 지표 → 오늘 국내 증시, 퇴근길 오늘 마감 → 환율·금리, core/feed/lineup.ts).
  // 여기서 가장 많이 다룬 소식을 맨 위로 올리면 그 차례가 깨진다(2026-12-25 미장·국장 엮기를 메인에 합치며)
  const slotItems = allItems.filter((i) => (i.slot ?? 'am') === slot);
  const items = COMMON_BRIEFING ? slotItems : headlineFirst(slotItems);
  // 지난 브리핑의 소식이 다 사라졌으면(묶음이 합쳐지거나 지워짐) 대신 보여 주지 않고 오늘 화면을 비운다
  const shown = carried && items.length ? carried : null;
  const date = shown ? shown.day.date : today.date;
  // 오늘 들을 수 있는 브리핑(출근길·퇴근길 따로). 지난 브리핑을 보여 주는 동안은 그 브리핑만.
  // Free는 그날 먼저 듣기 시작한 하나만 끝까지 듣는다(lib/listen-free.ts, 2026-12-05 하루 한 번)
  const groups: BriefingGroup[] = shown ? [{ key: `${shown.day.date}|${shown.slot}`, ids: carriedIds(shown) }] : slotGroups(today);
  const briefing = new Set(groups.flatMap((g) => g.ids));
  const listenedTodayRows = reads.filter((r) => r.listened_at && kstDate(new Date(r.listened_at)) === kstDate());
  const freeBriefing = freeBriefingKey(groups, listenedTodayRows.map((r) => ({ id: r.cluster_id, at: r.listened_at! })));
  const freeIds = new Set(groups.find((g) => g.key === freeBriefing)?.ids ?? []);
  const dailyLimit = entitlements(profile).dailyItems;
  // 비었는데 '오늘 소식 받기'가 돌고 있으면(다른 탭·기기, 만드는 중에 화면을 옮겼다 돌아옴) 받기 버튼 대신 만드는 중으로
  const emptyReason = items.length
    ? null
    : (await instantBuilding(profile.id))
      ? 'building'
      : !(await hadFeedBefore(profile.id, today.date))
        ? 'first'
        : beforeDelivery(profile)
          ? 'scheduled'
          : beforeNotify(profile.notifyAt, new Date(), DELIVERY_GRACE_MS)
            ? 'arriving'
            : (await batchRanToday(today.date))
              ? 'exhausted'
              : 'waiting';
  const topicNames = [...new Set(items.map((i) => i.topicName))].slice(0, 3);
  return {
    date,
    signature: `${date}:${items.map((i) => i.clusterId).join(',')}`,
    ...(shown ? { carried: { day: kstDateLabel(shown.day.date), nextAt: notifyTimeMs(profile.notifyAt) } } : {}),
    greetingDate: kstGreetingDate(),
    topicNames,
    readMinutes: readMinutes(items),
    notifyLabel: notifyTimeLabel(profile.notifyAt),
    dailyLimit,
    emptyReason,
    signupGift,
    items,
    read: reads.filter((r) => r.read_at).map((r) => r.cluster_id),
    listened: reads.filter((r) => r.listened_at).map((r) => r.cluster_id),
    briefingIds: [...briefing],
    briefingGroups: groups,
    freeBriefing,
    // Free 하루 몫('이 글 듣기')에는 무료로 듣는 브리핑(그날 먼저 들은 하나)의 소식은 세지 않는다
    listenedToday: listenedTodayRows.filter((r) => !freeIds.has(r.cluster_id)).map((r) => r.cluster_id),
    feedback: Object.fromEntries(feedback.map((f) => [f.cluster_id, f.kind])),
    bookmarks: reads.filter((r) => r.starred).map((r) => r.cluster_id),
    slot,
  };
}

/**
 * 오늘 화면에 보여 줄 브리핑 줄이 하나라도 있는지(오늘 피드, 오늘 브리핑이 오기 전이면 대신 보여 주는 지난 브리핑). 오늘 화면이 비었을 때만 읽는 곁가지('기다리는 동안' 칸)가 먼저 본다.
 * 오늘 피드는 레이아웃이 이미 읽었고(todayFeed·carriedBriefing 캐시) 같은 요청 안에서는 다시 읽지 않는다
 */
export async function todayHasBriefing(profile: Profile): Promise<boolean> {
  return visibleRows(await todayFeed(profile)).length > 0 || (await carriedBriefing(profile)) !== null;
}

/**
 * 오늘(KST) 받은 브리핑 소식(출근길·퇴근길, 보여 준 것만). 오늘 브리핑이 오기 전이면 오늘 화면이 대신 보여 주는 지난 브리핑의 소식(2026-12-04).
 * 11-26~12-04엔 Free도 이 소식은 제한 없이 들었다. 2026-12-05부터 브리핑 듣기는 Premium만(Free는 하루 듣기 몫 plans.daily_listens 안에서, lib/server/listen-access.ts)
 */
export async function todayBriefingIds(profile: Profile): Promise<Set<number>> {
  return new Set((await todayBriefingGroups(profile)).flatMap((g) => g.ids));
}

/**
 * 오늘 들을 수 있는 브리핑(출근길·퇴근길 따로, 보여 준 소식만). 오늘 브리핑이 오기 전이면 대신 보여 주는 지난 브리핑 하나.
 * Free는 이 중 그날 먼저 듣기 시작한 하나만 끝까지 듣는다(lib/listen-free.ts, 2026-12-05)
 */
export async function todayBriefingGroups(profile: Profile): Promise<BriefingGroup[]> {
  const carried = await carriedBriefing(profile);
  return carried ? [{ key: `${carried.day.date}|${carried.slot}`, ids: carriedIds(carried) }] : slotGroups(await todayFeed(profile));
}

/** 그날 피드를 출근길·퇴근길 묶음으로(보여 준 소식만, 빈 묶음은 뺀다) */
function slotGroups(day: FeedDay): BriefingGroup[] {
  const rows = visibleRows(day);
  return (['am', 'pm'] as const)
    .map((slot) => ({ key: `${day.date}|${slot}`, ids: rows.filter((r) => (r.slot ?? 'am') === slot).map((r) => r.clusterId) }))
    .filter((g) => g.ids.length > 0);
}

/** 오늘 바로 앞에 받은 브리핑(출근길·퇴근길 한 번). 다시 듣기 줄이 쓴다 */
export interface LastBriefing {
  /** 받은 날 'YYYY-MM-DD' */
  date: string;
  slot: BriefingSlot;
  /** 그 브리핑의 소식(보여 준 것만, 차례대로) */
  ids: number[];
  /** 그때 만든 오늘의 인사이트 제목. 없으면 null */
  headline: string | null;
}

/**
 * 오늘 앞의 가장 최근 브리핑: 보여 준 소식이 있는 가장 가까운 지난 날의 퇴근길(없으면 출근길).
 * 보관함이 보여 주는 기간 안에서만, 줄과 그날 인사이트 제목만 가볍게 읽는다(소식 내용은 읽지 않는다)
 */
export async function lastBriefing(profile: Profile): Promise<LastBriefing | null> {
  const today = kstDate();
  const from = archiveFrom(profile, today);
  let dayQuery = db.from('feed_days').select('date,visible').eq('user_id', profile.id).lt('date', today).gt('visible', 0);
  if (from) dayQuery = dayQuery.gte('date', from);
  const day = must(await dayQuery.order('date', { ascending: false }).limit(1).maybeSingle(), 'feed_days last') as { date: string; visible: number } | null;
  if (!day) return null;
  const rows = must(await db.from('feeds').select('cluster_id,slot').eq('user_id', profile.id).eq('date', day.date).order('rank'), 'feeds last') as { cluster_id: number; slot: BriefingSlot | null }[];
  // 보이는 칸은 그날 앞에서부터 visible개(보관함·오늘 화면과 같다)
  const shown = rows.slice(0, day.visible);
  const slot: BriefingSlot = shown.some((r) => r.slot === 'pm') ? 'pm' : 'am';
  const ids = shown.filter((r) => (r.slot ?? 'am') === slot).map((r) => r.cluster_id);
  if (!ids.length) return null;
  const { data: insight } = await db.from('briefing_insights').select('headline:data->>headline').eq('user_id', profile.id).eq('date', day.date).eq('slot', slot).maybeSingle();
  const headline = (insight as { headline?: unknown } | null)?.headline;
  return { date: day.date, slot, ids, headline: typeof headline === 'string' && headline.trim() ? headline.trim() : null };
}

/** 홈 화면 위젯이 보이는 오늘 소식 한 줄 */
export interface WidgetItem {
  id: number;
  title: string;
  category: CategoryId;
  read: boolean;
}

/**
 * 홈 화면 위젯(/api/widget)의 오늘 소식. 읽기만 한다: 오늘 화면(todayFeed)과 달리 모자란 소식을 채우거나 새로 만들지 않는다
 * (위젯은 한 시간마다 불러서 그때마다 피드를 바꾸면 안 된다). 아직 피드가 없으면 빈 목록과 알림 시각을 준다
 */
export async function widgetToday(profile: Profile): Promise<{ date: string; notifyLabel: string; items: WidgetItem[] }> {
  const date = kstDate();
  const notifyLabel = notifyTimeLabel(profile.notifyAt);
  const day = await readDay(profile.id, date, { withInfo: true });
  if (!day) return { date, notifyLabel, items: [] };
  const rows = visibleRows({ ...day, visible: shownCount(day, entitlements(profile).dailyItems) });
  const [items, { reads }] = await Promise.all([itemsFor(profile, rows, date, day.info), readsAndFeedback(profile.id)]);
  const consumed = new Set(reads.filter((r) => r.read_at || r.listened_at).map((r) => r.cluster_id));
  return { date, notifyLabel, items: items.map((i) => ({ id: i.clusterId, title: i.title, category: i.category, read: consumed.has(i.clusterId) })) };
}

export const LIBRARY_PAGE_SIZE = 10;

/** 보관함 소식의 원문 대표 사진(대표 글의 것이 먼저, 없으면 같은 소식 다른 글). 못 읽으면 빈 표 */
export async function storyPhotos(ids: number[]): Promise<Map<number, { url: string; source: string }>> {
  const out = new Map<number, { url: string; source: string }>();
  if (!ids.length) return out;
  const [{ data: reps }, { data: items }] = await Promise.all([
    db.from('clusters').select('id,rep_item_id').in('id', ids),
    db.from('items').select('id,cluster_id,image_url,sources(name)').in('cluster_id', ids).not('image_url', 'is', null),
  ]);
  const rep = new Map((reps ?? []).map((c) => [c.id as number, c.rep_item_id as number | null]));
  const rows = (items ?? []) as unknown as { id: number; cluster_id: number; image_url: string; sources: { name: string } | null }[];
  rows.sort((a, b) => Number(b.id === rep.get(b.cluster_id)) - Number(a.id === rep.get(a.cluster_id)));
  for (const it of rows) if (!out.has(it.cluster_id) && !isNotPhoto(it.image_url)) out.set(it.cluster_id, { url: it.image_url, source: pressName(it.sources?.name ?? '') });
  return out;
}

/** library_page(DB 함수)가 돌려주는 값 */
interface LibraryPageRow {
  total: number;
  matched_total: number;
  category_counts: Record<string, number>;
  section_counts: Record<string, number>;
  in_category: number;
  consumed: number;
  bookmarked: number;
  filtered_total: number;
  page: number;
  page_count: number;
  pick_ids: number[];
  entries: {
    date: string;
    rank: number;
    cluster_id: number;
    title: string;
    short: string;
    category: string;
    section: string | null;
    author: string | null;
    published_at: string | null;
    kind: 'article' | 'video';
    url: string;
    source: string;
    read: boolean;
    listened: boolean;
    bookmarked: boolean;
  }[];
}

/**
 * 보관함: 지금까지 받은 피드 전체(최신순)를 분야·읽음·북마크·검색어로 거르고 쪽으로 나눈다.
 * 분야(2026-11-10)는 DB가 글 종류로 정한다(오늘 화면과 같은 규칙, 20261110150000_sports_category_library_sections.sql). 들은 것도 읽음으로 친다.
 * 거르기·개수 세기·쪽 나누기는 DB(library_page, 20261019120000_library_page.sql)가 하고 요청한 쪽만 받는다
 * (2026-10-19 사용자 결정: 전체를 읽어 메모리에서 거르지 않는다)
 */
export async function getLibrary(
  profile: Profile,
  {
    page,
    section,
    read,
    bookmark = false,
    query = null,
    overlap = 0,
    syncToday = true,
  }: {
    page: number;
    section: SectionId | null;
    read: LibraryReadFilter | null;
    /** 북마크한 소식만 */
    bookmark?: boolean;
    query?: string | null;
    /** 이 쪽 앞의 소식을 이만큼 겹쳐 준다(앱 이어 붙이기: 받는 사이 목록이 줄어도 건너뛰는 소식이 없게, 겹친 건 화면이 거른다) */
    overlap?: number;
    /**
     * 오늘 피드를 먼저 읽어 오늘 보여 줄 개수(feed_days.visible)를 맞춘다(플랜이 바뀌었거나 모자란 걸 채운 뒤). 화면(1쪽)은 늘 맞추고,
     * 앱이 이어 붙이는 쪽(/api/library)은 1쪽을 그릴 때 맞췄으니 건너뛴다(오늘 소식 본문까지 읽는 조회라 쪽마다 DB를 한 번 더 오갔다)
     */
    syncToday?: boolean;
  },
): Promise<LibraryData> {
  const now = new Date();
  const today = syncToday ? (await todayFeed(profile)).date : kstDate();
  const r = must(
    await db.rpc('library_page', {
      p_user: profile.id,
      p_today: today,
      p_from: archiveFrom(profile, today),
      p_category: null,
      p_section: section,
      p_unread: read === 'unread',
      p_terms: libraryTerms(query),
      p_page: page,
      p_size: LIBRARY_PAGE_SIZE,
      p_overlap: overlap,
      p_bookmarked: bookmark,
    }),
    'library_page',
  ) as unknown as LibraryPageRow;

  // 썸네일: 소식마다 원문 대표 사진 하나(대표 글이 먼저, 2026-11-10). 숫자 줄: 그날 브리핑 이슈 분석의 큰 숫자(보관함 시안 M2 소식 탭, 2026-12-05)
  const [photos, figures] = await Promise.all([storyPhotos(r.entries.map((e) => e.cluster_id)), issueFigures(profile.id, [...new Set(r.entries.map((e) => e.date))])]);
  const groups: LibraryData['groups'] = [];
  for (const e of r.entries) {
    const category = isCategory(e.category) ? e.category : 'etc';
    const entry: LibraryEntry = {
      clusterId: e.cluster_id,
      token: articleToken(e.cluster_id),
      feedDate: e.date,
      title: tidyAmount(e.title),
      short: briefText(e.short, true),
      kind: e.kind,
      category: isCategory(e.category) ? e.category : 'etc',
      sourceLabel: pressName(e.source),
      author: e.author ?? pressName(e.source),
      publishedLabel: e.published_at ? publishedLabel(e.published_at, now) : '',
      read: e.read,
      listened: e.listened,
      photo: photos.get(e.cluster_id) ?? null,
      section: e.section && isSection(e.section) ? e.section : sectionOf({ category }),
      figure: figures.get(e.cluster_id) ?? null,
    };
    const last = groups.at(-1);
    if (last?.date === e.date) last.entries.push(entry);
    else groups.push({ date: e.date, label: kstDayLabel(e.date, now), entries: [entry] });
  }

  return {
    total: r.total,
    filteredTotal: r.filtered_total,
    page: r.page,
    pageCount: r.page_count,
    section,
    readFilter: read,
    bookmark,
    query,
    matchedTotal: r.matched_total,
    readCounts: { all: r.in_category, unread: r.in_category - r.consumed },
    bookmarkCount: r.bookmarked,
    pickIds: r.pick_ids,
    // 분야 칩은 다루는 분야(경제·부동산)만(2026-11-29 사용자 '보관함에 IT/과학, 세계, 사회가 보인다'). 그 전에 받은 다른 분야 소식은 '전체'에만 남고 14일이 지나면 빠진다
    sections: SECTIONS.filter((s) => FOCUS_SECTIONS.includes(s.id) && r.section_counts?.[s.id]).map((s) => ({ id: s.id, label: s.label, count: r.section_counts[s.id]! })),
    groups,
  };
}

/**
 * 보관함 소식의 숫자 줄(2026-12-05 시안 M2 소식 탭): 그날 브리핑 이슈 분석(briefing_insights, 이미 만든 것만)의 흐름마다
 * 큰 숫자(figure)를 그 흐름의 첫 소식에만 붙인다(같은 숫자가 여러 줄에 되풀이되지 않게). 못 읽으면 빈 표
 */
async function issueFigures(userId: string, dates: string[]): Promise<Map<number, { value: string; label: string }>> {
  const out = new Map<number, { value: string; label: string }>();
  if (!dates.length) return out;
  const { data, error } = await db.from('briefing_insights').select('flows:data->flows').eq('user_id', userId).in('date', dates);
  if (error) {
    console.error('[library] 이슈 숫자 읽기 실패', error.message);
    return out;
  }
  for (const row of (data ?? []) as { flows: { ids?: number[]; figure?: { value?: string; label?: string } }[] | null }[]) {
    for (const f of row.flows ?? []) {
      const id = f.ids?.[0];
      if (id !== undefined && f.figure?.value && !out.has(id)) out.set(id, { value: f.figure.value, label: f.figure.label ?? '' });
    }
  }
  return out;
}

/** 보관함 '브리핑' 탭의 브리핑 한 편(2026-12-05 시안 P2: 가로 썸네일 + 그날의 한 줄 + 핵심 이슈) */
export interface ArchivedBriefing {
  date: string;
  slot: BriefingSlot;
  /** 그 브리핑의 소식(보여 준 것만, 차례대로). 다시 듣기는 이 차례로 플레이어에 올린다 */
  ids: number[];
  /** 그날 그 브리핑의 이슈 분석 제목. 없으면 첫 소식 제목 */
  headline: string;
  /** 핵심 이슈 이름(분석의 흐름 이름, 없으면 소식 제목) 셋까지 */
  issues: string[];
  /** 썸네일: 소식 차례에서 처음 나온 원문 사진 */
  photo: { url: string; source: string } | null;
  /** 듣는 데 걸리는 시간(분, 어림값: 소식 글자 수 기준) */
  minutes: number;
  /**
   * 펼치면 보이는 소식(제목·글 화면 토큰·읽었거나 들었는지·들었는지). ids와 같은 차례.
   * 들은 수는 화면이 heard에 이 화면에서 들은 것을 겹쳐 센다(components/library/BriefingArchive.tsx heardOf)
   */
  items: { token: string; title: string; done: boolean; heard: boolean }[];
}

export interface BriefingArchive {
  groups: { date: string; label: string; briefings: ArchivedBriefing[] }[];
  /** 오늘 퇴근길 브리핑이 아직 안 왔으면 그 알림 시각('오후 5시 10분'), 아니면 null */
  pendingPm: string | null;
}

/** 보관함 브리핑 탭이 보여 주는 날 수(보관 기간은 플랜이 더 짧으면 그만큼) */
const ARCHIVE_DAYS = 14;

/**
 * 보관함 '브리핑' 탭(2026-12-05 사용자 'P2 구현 시작해'): 받은 브리핑(날짜 × 출근길·퇴근길)을 최신순으로.
 * 보이는 칸은 그날 앞에서부터 visible개(보관함·오늘 화면과 같다). 오늘 화면을 새로 맞추지는 않는다(읽기만)
 */
export async function briefingArchive(profile: Profile): Promise<BriefingArchive> {
  const now = new Date();
  const today = kstDate(now);
  const from = archiveFrom(profile, today);
  let dayQuery = db.from('feed_days').select('date,visible').eq('user_id', profile.id).lte('date', today).gt('visible', 0);
  if (from) dayQuery = dayQuery.gte('date', from);
  const days = must(await dayQuery.order('date', { ascending: false }).limit(ARCHIVE_DAYS), 'feed_days archive') as { date: string; visible: number }[];
  const pendingPm = (has: boolean) => (!has && beforeNotify(profile.notifyAtPm, now) ? notifyTimeLabel(profile.notifyAtPm) : null);
  if (!days.length) return { groups: [], pendingPm: null };
  const dates = days.map((d) => d.date);
  const [feedRes, insightRes] = await Promise.all([
    db.from('feeds').select('date,cluster_id,slot,rank').eq('user_id', profile.id).in('date', dates).order('rank'),
    db.from('briefing_insights').select('date,slot,headline:data->>headline,flows:data->flows').eq('user_id', profile.id).in('date', dates),
  ]);
  const feedRows = must(feedRes, 'feeds archive') as { date: string; cluster_id: number; slot: BriefingSlot | null; rank: number }[];
  if (insightRes.error) console.error('[library] 브리핑 분석 읽기 실패', insightRes.error.message);
  const insights = new Map(
    ((insightRes.data ?? []) as { date: string; slot: BriefingSlot; headline: string | null; flows: { title?: string }[] | null }[]).map((r) => [`${r.date}|${r.slot}`, r]),
  );

  // 날짜 × 출근길·퇴근길 → 소식(그날 보이는 칸만)
  const shown = new Map<string, number[]>();
  for (const d of days) {
    for (const row of feedRows.filter((x) => x.date === d.date).slice(0, d.visible)) {
      const key = `${d.date}|${row.slot ?? 'am'}`;
      shown.set(key, [...(shown.get(key) ?? []), row.cluster_id]);
    }
  }
  const allIds = [...new Set([...shown.values()].flat())];
  const [sums, readRes, photos] = await Promise.all([
    allIds.length ? db.from('summaries').select('cluster_id,title,short,body').eq('tier', 'basic').in('cluster_id', allIds) : Promise.resolve({ data: [], error: null }),
    allIds.length ? db.from('reads').select('cluster_id,read_at,listened_at').eq('user_id', profile.id).in('cluster_id', allIds) : Promise.resolve({ data: [], error: null }),
    storyPhotos(allIds),
  ]);
  const sum = new Map(((sums.data ?? []) as { cluster_id: number; title: string; short: string | null; body: string[] | null }[]).map((r) => [r.cluster_id, { ...r, title: tidyAmount(r.title) }]));
  const reads = new Map(((readRes.data ?? []) as { cluster_id: number; read_at: string | null; listened_at: string | null }[]).map((r) => [r.cluster_id, r]));

  const groups: BriefingArchive['groups'] = [];
  for (const d of days) {
    const briefings: ArchivedBriefing[] = [];
    // 퇴근길(늦게 온 것)이 위
    for (const slot of ['pm', 'am'] as const) {
      const ids = (shown.get(`${d.date}|${slot}`) ?? []).filter((id) => sum.has(id));
      if (!ids.length) continue;
      const insight = insights.get(`${d.date}|${slot}`);
      const titles = ids.map((id) => sum.get(id)!.title);
      const flowTitles = (insight?.flows ?? []).map((f) => f.title?.trim() ?? '').filter(Boolean);
      const photoId = ids.find((id) => photos.has(id));
      briefings.push({
        date: d.date,
        slot,
        ids,
        headline: insight?.headline?.trim() || titles[0]!,
        issues: (flowTitles.length ? flowTitles : titles).slice(0, 3),
        photo: photoId !== undefined ? photos.get(photoId)! : null,
        minutes: Math.max(1, Math.round(ids.reduce((n, id) => {
          const s = sum.get(id)!;
          return n + readSeconds([s.title, ...(s.body?.length ? s.body : [s.short ?? ''])].join(' '));
        }, 0) / 60)),
        items: ids.map((id) => ({
          token: articleToken(id),
          title: sum.get(id)!.title,
          done: !!(reads.get(id)?.read_at || reads.get(id)?.listened_at),
          heard: !!reads.get(id)?.listened_at,
        })),
      });
    }
    if (briefings.length) groups.push({ date: d.date, label: kstDayLabel(d.date, now), briefings });
  }
  const todayGroup = groups.find((g) => g.date === today);
  return { groups, pendingPm: todayGroup ? pendingPm(todayGroup.briefings.some((b) => b.slot === 'pm')) : null };
}

/**
 * 보관함 브리핑을 누르면 뜨는 이슈 상세(2026-12-05 사용자 '브리핑 누르면 이렇게 상세 페이지 뜨잖아, 똑같이 해'): 그날 그 브리핑의 소식(보여 준 것, 차례대로)을
 * 오늘 화면과 같은 FeedItem으로(이슈 시트의 근거 소식·이 이슈부터 듣기가 쓴다). 보관 기간 밖·앞날·없는 브리핑이면 null
 */
export async function pastBriefingItems(profile: Profile, date: string, slot: BriefingSlot): Promise<FeedItem[] | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== 'am' && slot !== 'pm')) return null;
  const today = kstDate();
  const from = archiveFrom(profile, today);
  if (date > today || (from && date < from)) return null;
  const day = await readDay(profile.id, date, { withInfo: true });
  if (!day) return null;
  const rows = day.rows.slice(0, day.visible).filter((r) => (r.slot ?? 'am') === slot);
  if (!rows.length) return null;
  return itemsFor(profile, rows, date, day.info);
}

// ---- 플레이리스트(담아 둔 소식, Premium) ----

/** 플레이리스트에 담긴 소식(담은 순서). 요약이 없어진 소식(중복 합침 등)은 뺀다 */
export async function getPlaylist(profile: Profile): Promise<LibraryEntry[]> {
  const now = new Date();
  const rows = must(await db.from('playlist_items').select('cluster_id').eq('user_id', profile.id).order('position'), 'playlist_items') as { cluster_id: number }[];
  const ids = rows.map((r) => r.cluster_id);
  if (!ids.length) return [];
  const [info, { reads }] = await Promise.all([clusterInfo(ids), readsAndFeedback(profile.id)]);
  const readMap = new Map(reads.map((r) => [r.cluster_id, r]));
  return ids.flatMap((id) => {
    const c = info.get(id);
    if (!c) return [];
    return [{
      clusterId: id,
      token: articleToken(id),
      feedDate: '',
      title: c.title,
      short: briefText(c.short, true),
      kind: c.kind,
      category: c.category,
      sourceLabel: c.sourceLabel,
      author: c.author ?? c.sourceLabel,
      publishedLabel: c.publishedAt ? publishedLabel(c.publishedAt, now) : '',
      read: !!readMap.get(id)?.read_at,
      listened: !!readMap.get(id)?.listened_at,
    }];
  });
}

/** 담기: 받은 소식만, 이미 있는 건 건너뛰고 뒤에 붙인다(개수 제한 없음). 담긴 수를 돌려준다 */
export async function addToPlaylist(profile: Profile, ids: number[], max = Infinity): Promise<number> {
  const rows = must(await db.from('playlist_items').select('cluster_id,position').eq('user_id', profile.id), 'playlist_items') as { cluster_id: number; position: number }[];
  const have = new Set(rows.map((r) => r.cluster_id));
  let pos = rows.reduce((m, r) => Math.max(m, r.position), 0);
  const fresh: number[] = [];
  const wanted = [...new Set(ids)].filter((id) => !have.has(id));
  // 여럿이면(비우기 되돌리기 등) 받은 피드를 한 번만 읽어 본다(소식마다 따로 찾으면 그만큼 DB를 오간다)
  let received: Set<number> | null = null;
  if (wanted.length > 3) {
    received = new Set<number>();
    for (const day of await allDays(profile)) for (const row of visibleRows(day)) received.add(row.clusterId);
  }
  for (const id of wanted) {
    if (have.size + fresh.length >= max) break;
    if (!(received ? received.has(id) : await isInUserFeed(profile, id))) continue;
    fresh.push(id);
  }
  if (fresh.length) {
    must(await db.from('playlist_items').insert(fresh.map((cluster_id) => ({ user_id: profile.id, cluster_id, position: ++pos }))), 'playlist_items insert');
  }
  return have.size + fresh.length;
}

export async function removeFromPlaylist(profile: Profile, clusterId: number): Promise<void> {
  must(await db.from('playlist_items').delete().eq('user_id', profile.id).eq('cluster_id', clusterId), 'playlist_items delete');
}

export async function clearPlaylist(profile: Profile): Promise<void> {
  must(await db.from('playlist_items').delete().eq('user_id', profile.id), 'playlist_items clear');
}

/** 끌어서 바꾼 순서를 그대로 저장한다(목록에 없는 id는 무시, 빠진 것은 뒤에 원래 순서로) */
export async function reorderPlaylist(profile: Profile, ids: number[]): Promise<void> {
  const rows = must(await db.from('playlist_items').select('cluster_id').eq('user_id', profile.id).order('position'), 'playlist_items') as { cluster_id: number }[];
  const have = rows.map((r) => r.cluster_id);
  const set = new Set(have);
  const ordered = [...new Set(ids.filter((id) => set.has(id)))];
  const rest = have.filter((id) => !ordered.includes(id));
  const all = [...ordered, ...rest];
  if (!all.length) return;
  must(
    await db.from('playlist_items').upsert(all.map((cluster_id, i) => ({ user_id: profile.id, cluster_id, position: i + 1 })), { onConflict: 'user_id,cluster_id' }),
    'playlist_items reorder',
  );
}

export function toProfileView(p: Profile): ProfileView {
  return {
    id: p.id,
    displayName: p.displayName,
    provider: p.provider,
    email: p.email,
    avatarUrl: p.avatarUrl,
    demo: p.demo,
    plan: p.plan,
    audio: entitlements(p).audio,
    dailyListens: entitlements(p).dailyListens,
    dailyItems: entitlements(p).dailyItems,
    canBuyMaengo: entitlements(p).canBuyMaengo,
    persona: p.persona,
    voice: p.voice,
    autoNext: p.autoNext,
    skipRead: p.skipRead,
    playbackRate: p.playbackRate,
    aiProvider: ai.provider,
    admin: isAdmin(p),
    firstDay: firstDayOf(p.createdAt),
  };
}

/** 피드백 저장과 토픽 가중치 갱신(PLAN.md 6.3). kind가 null이면 피드백을 지운다. */
export async function setFeedback(profile: Profile, clusterId: number, kind: FeedbackKind | null) {
  const clamp = (w: number) => Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, w));
  const weights = await weightsOf(profile.id);
  const prev = must(
    await db.from('feedback').select('topic_id,delta').eq('user_id', profile.id).eq('cluster_id', clusterId).maybeSingle(),
    'feedback',
  ) as { topic_id: string | null; delta: number } | null;
  const updates = new Map<string, number>();
  if (prev) {
    if (prev.topic_id && weights[prev.topic_id] !== undefined) {
      weights[prev.topic_id] = clamp(weights[prev.topic_id]! - prev.delta);
      updates.set(prev.topic_id, weights[prev.topic_id]!);
    }
    must(await db.from('feedback').delete().eq('user_id', profile.id).eq('cluster_id', clusterId), 'feedback delete');
  }
  if (kind) {
    const topicId = (await findRow(profile, clusterId))?.row.topicId ?? null;
    // 관심 토픽에서 이미 뺀 토픽이면 가중치는 건드리지 않는다
    const current = topicId ? weights[topicId] : undefined;
    const delta = current === undefined ? 0 : feedbackDelta(kind, current);
    if (topicId && current !== undefined) updates.set(topicId, current + delta);
    must(await db.from('feedback').insert({ user_id: profile.id, cluster_id: clusterId, kind, topic_id: topicId, delta }), 'feedback insert');
  }
  for (const [topicId, weight] of updates) {
    must(await db.from('user_topics').update({ weight }).eq('user_id', profile.id).eq('topic_id', topicId), 'user_topics weight');
  }
}

/**
 * 북마크(reads.starred) 켜고 끄기. 읽음·들음 시각은 건드리지 않는다(upsert가 보낸 칸만 고친다).
 * 보관 기간은 보관함과 같다: 소식이 보관함에서 빠지면(prune_archive가 reads를 지운다) 북마크도 같이 사라진다
 */
export async function setBookmark(profile: Profile, clusterId: number, on: boolean) {
  const { data: prev } = await db.from('reads').select('starred').eq('user_id', profile.id).eq('cluster_id', clusterId).maybeSingle();
  const was = Boolean((prev as { starred: boolean | null } | null)?.starred);
  must(
    await db.from('reads').upsert({ user_id: profile.id, cluster_id: clusterId, starred: on }, { onConflict: 'user_id,cluster_id' }),
    'reads bookmark',
  );
  if (on !== was) await nudgeSection(profile, clusterId, on ? NUDGE.bookmark : -NUDGE.bookmark);
}

/**
 * 행동으로 분야 비중 맞추기(2026-11-10 사용자: 키워드를 고르게 하지 않고 맹고가 알아서). 분야로 고르는 사람만:
 * 글을 처음 열면 +0.05, 처음 끝까지 들으면 +0.08, 북마크 +0.1(풀면 되돌림). 덜 받기·더 받기는 setFeedback이 대표 토픽(분야)에 준다.
 * 비중은 WEIGHT_MIN~WEIGHT_MAX 안에서만 움직인다. 실패해도 읽음·북마크 기록은 그대로 둔다
 */
const NUDGE = { read: 0.05, listen: 0.08, bookmark: 0.1 } as const;

async function nudgeSection(profile: Profile, clusterId: number, delta: number): Promise<void> {
  try {
    const weights = await weightsOf(profile.id);
    if (!Object.keys(weights).some(isSection)) return;
    const topicId = (await findRow(profile, clusterId))?.row.topicId ?? null;
    let section = topicId ? sectionOfTopic(topicId) : null;
    if (!section) {
      const { data } = await db.from('summaries').select('category').eq('cluster_id', clusterId).eq('tier', 'basic').maybeSingle();
      const cat = (data as { category: string } | null)?.category;
      section = cat && isCategory(cat) ? sectionOf({ category: cat }) : null;
    }
    if (!section || weights[section] === undefined) return;
    const next = Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, weights[section]! + delta));
    if (next === weights[section]) return;
    await db.from('user_topics').update({ weight: Math.round(next * 1000) / 1000, source: 'feedback' }).eq('user_id', profile.id).eq('topic_id', section);
  } catch (e) {
    console.error('nudgeSection', (e as Error).message);
  }
}

/** 읽음·들음 기록 */
export async function markRead(profile: Profile, clusterId: number, { read, listened }: { read?: boolean; listened?: boolean }): Promise<void> {
  const now = new Date().toISOString();
  const cur = must(
    await db.from('reads').select('read_at,listened_at').eq('user_id', profile.id).eq('cluster_id', clusterId).maybeSingle(),
    'reads',
  ) as { read_at: string | null; listened_at: string | null } | null;
  must(
    await db.from('reads').upsert(
      {
        user_id: profile.id,
        cluster_id: clusterId,
        read_at: cur?.read_at ?? (read ? now : null),
        listened_at: cur?.listened_at ?? (listened ? now : null),
      },
      { onConflict: 'user_id,cluster_id' },
    ),
    'reads upsert',
  );
  // 처음 들은 소식이면 핫부스터 신호(브리핑을 3번 넘게 들었는지, lib/server/booster.ts). 답을 보낸 뒤에 센다(기다리지 않되, 서버가 답을 보내고 일을 끊지 않게 after)
  if (listened && !cur?.listened_at) after(() => noteBoosterSignal(profile, 'listen'));
  // 처음 연 것·처음 들은 것만 분야 비중을 올린다(같은 소식을 다시 열어도 한 번만)
  const delta = (read && !cur?.read_at ? NUDGE.read : 0) + (listened && !cur?.listened_at ? NUDGE.listen : 0);
  if (delta) await nudgeSection(profile, clusterId, delta);
}
