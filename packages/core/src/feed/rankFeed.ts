import { usesSections, withSectionTopics } from '../sections';
import { isLinkTopicId } from '../topics/links';
import type { FeedbackKind } from '../types';
import { impactBoost, impactOf, MAJOR_FIRST_HOURS, type Impact } from './impact';
import { isStaleMarketQuote } from './market';
import { langBoost } from './quality';
import { sameStory, type SimilarityKey } from './similar';

// PLAN.md 6.3 랭킹 공식. 순수 함수라 웹(첫 피드)과 파이프라인(rank 단계)이 같이 쓴다.
// 내 관심 링크(토픽 's-…')의 글은 관련도 1이라 늘 위로 가므로, 하루 소식의 절반까지만 고른다(maxLinks, 2026-10-15 D19). 모자라면 제약을 풀어 채운다.
// 큰 소식(새 AI 모델 출시·보안 위협처럼 일·돈·안전에 바로 영향을 주는 것, impact.ts)은 점수를 더 주고 이틀 안이면 맨 앞에 놓는다(2026-10-27).
// 후보에 묶음 중심 벡터가 있으면 이미 고른 소식과 같은 사건인 소식(similar.ts)은 뒤로 미룬다(2026-10-28). 벡터는 무거워서 rankDistinct가 추린 후보에만 채운다.

export interface RankCandidate {
  id: number;
  ageHours: number;
  sourceWeight: number;
  /** 같은 소식을 다룬 출처 수 */
  size: number;
  /** 대표 글의 인기 배수(조회수·점수, quality.ts). 없으면 1 */
  popularity?: number;
  isVideo: boolean;
  topics: { topicId: string; relevance: number }[];
  /** 대표 글 제목(요약이 있으면 요약 제목). 이틀 지난 시세 기사를 빼는 데 쓴다(market.ts). 없으면 빼지 않는다 */
  title?: string | null;
  /** 대표 글 출처의 언어. 한국어면 점수를 더 준다(quality.ts langBoost). 없으면 배수 1 */
  lang?: string | null;
  /** 요약할 때 AI가 매긴 소식의 무게(summaries.impact). 없으면 제목으로 본다(impact.ts impactOf) */
  impact?: Impact | null;
  /** 묶음 중심 벡터. 있으면 이미 고른 소식과 같은 사건인지 본다(similar.ts). 없으면 견주지 않는다 */
  centroid?: number[] | null;
  /** 부르는 쪽이 더하는 점수 배수(공통 브리핑의 증시 영향 순위, driver.ts). 없으면 1 */
  boost?: number;
}

export interface RankOptions {
  limit?: number;
  /** 이 사람이 실제로 받는 수(하루 소식). limit에 여분을 더해 고를 때 넘긴다. 관심사별 몫(perTopicShare)을 이 수로 나눈다. 없으면 limit */
  visible?: number;
  maxPerTopic?: number;
  /** 하루 영상 상한. 기본 3(내 관심 링크 3칸이 모두 유튜브 채널이어도 채널마다 1편씩 받게, 2026-11-08 2→3) */
  maxVideos?: number;
  /** 대표 토픽이 내 관심 링크인 소식의 상한. 없으면 제한 없음 */
  maxLinks?: number;
  /** 피드 날짜(KST 'YYYY-MM-DD'). 관심사가 받는 수보다 많으면 이 날짜로 돌아가며 먼저 줄 관심사를 고른다(todaysTopics). 없으면 돌리지 않는다 */
  day?: string;
  /** 이미 받은 소식(오늘 피드에 있는 것). 이것과 같은 사건인 소식도 뒤로 미룬다. 개수 제약에는 세지 않는다 */
  prior?: SimilarityKey[];
}

/**
 * 이보다 관련도가 낮은 분류는 랭킹에서 없는 셈 친다. 임베딩 분류(tag 단계)는 관련도 0.5 이상이면 89%, 0.4 이상 82%가 맞고
 * 그 아래는 '김천 고물상 매몰 → 코스피(0.06)' 같은 잡음이었다(2026-10-23, 요약된 묶음 109개의 AI 분류와 비교). AI 분류는 곁가지도 0.4 이상이다
 */
export const MIN_RELEVANCE = 0.4;

/**
 * 관심사가 하루 받는 수보다 많을 때 오늘 먼저 한 자리씩 줄 관심사: 이름순으로 늘어놓고 날마다 한 칸씩 밀어 visible개.
 * 점수로만 고르면 늘 같은 관심사가 빠졌다(무료 3개에 관심사 4개 → 반도체·로봇이 매일 빠짐, 2026-10-23). 관심사가 받는 수 이하면 null
 */
export function todaysTopics(weights: Record<string, number>, visible: number, day: string): string[] | null {
  const interests = Object.keys(weights).filter((t) => !isLinkTopicId(t) && (weights[t] ?? 0) > 0).sort();
  if (interests.length <= visible) return null;
  const start = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % interests.length;
  const rotated = Array.from({ length: interests.length }, (_, i) => interests[(start + i) % interests.length]!);
  // 분야로 고르는 사람(2026-11-10)이고 비중이 다르면 큰 비중부터 자리를 주고, 같은 비중끼리만 날마다 돌린다
  if (usesSections(weights) && !equalWeights(weights, interests)) rotated.sort((a, b) => weights[b]! - weights[a]!);
  return rotated.slice(0, visible);
}

function equalWeights(weights: Record<string, number>, interests: string[]): boolean {
  return interests.every((t) => weights[t] === weights[interests[0]!]);
}

/** 분야로 고르는 사람이면 소식의 토픽에 분야를 덧붙인다(sections.ts withSectionTopics). 아니면 그대로 */
function topicsFor(topics: RankCandidate['topics'], weights: Record<string, number>): RankCandidate['topics'] {
  return usesSections(weights) ? withSectionTopics(topics) : topics;
}

/** 하루 소식 중 내 관심 링크 글의 상한: 절반(올림). Premium 10개면 5개 */
export function linkCap(dailyItems: number): number {
  return Math.ceil(dailyItems / 2);
}

export interface RankedItem {
  clusterId: number;
  /** why 문구를 고를 대표 토픽 */
  topicId: string;
  score: number;
}

/**
 * 새로움: 나이(묶음이 처음 보인 때부터)에 따라 점수가 줄어드는 폭. 브리핑은 하루 두 번이라 하루 지난 소식은 이미 앞 브리핑 몫이다.
 * 2026-12-25 사용자 '지난 소식이 다시 나오는 문제도 수정해': 36시간이라 전날 09:25 큰 소식(22시간, ×0.54×3)이 방금 나온 소식보다 앞섰다 → 18시간(×0.29×3).
 * 전날 퇴근길 뒤 저녁 큰 소식(14시간, ×0.46×3)은 여전히 아침의 보통 소식보다 앞선다
 */
const FRESHNESS_HOURS = 18;

export function baseScore(c: RankCandidate): number {
  const freshness = Math.exp(-Math.max(0, c.ageHours) / FRESHNESS_HOURS);
  return freshness * c.sourceWeight * langBoost(c.lang) * impactBoost(impactOf(c)) * (c.popularity ?? 1) * (c.boost ?? 1) * (1 + 0.3 * Math.log(Math.max(1, c.size)));
}

/**
 * 이 사람 관심사 중 이 소식의 대표 토픽(가중치 × 관련도가 가장 큰 것). 없으면 null.
 * 요약하면 AI가 분류를 다시 정하므로(summarizeCluster), 요약 뒤에 다시 불러 관심사가 남았는지 본다
 */
export function bestTopic(topics: RankCandidate['topics'], weights: Record<string, number>): string | null {
  let best = { topicId: '', value: 0 };
  for (const t of topicsFor(topics, weights)) {
    if (t.relevance < MIN_RELEVANCE) continue;
    const value = (weights[t.topicId] ?? 0) * t.relevance;
    if (value > best.value) best = { topicId: t.topicId, value };
  }
  return best.topicId || null;
}

/**
 * 관심사 하나가 하루 소식에서 먼저 차지할 수 있는 수: 하루 소식 수를 고른 관심사 수로 나눈 몫(올림).
 * 전에는 늘 2개라 무료(하루 3개)로 관심사 셋을 고르면 한 관심사가 2개를 가져가 하나는 못 받았다(2026-10-23)
 */
export function perTopicShare(limit: number, weights: Record<string, number>): number {
  const interests = Object.keys(weights).filter((t) => !isLinkTopicId(t) && (weights[t] ?? 0) > 0).length;
  return Math.max(1, Math.ceil(limit / Math.max(1, interests)));
}

/**
 * 관심사별 몫. 예전 사람들(분야가 아닌 관심사)과 비중이 모두 같으면 perTopicShare 그대로. 분야로 고르는 사람이고 비중이 다르면 비중에 비례해 나눈다(올림, 적어도 1).
 * 경제 1.2·IT/과학 1·나머지 0.3이면 하루 5개 중 경제·IT/과학은 2개까지, 나머지 분야는 1개까지
 */
export function topicShares(limit: number, weights: Record<string, number>): (topicId: string) => number {
  const interests = Object.keys(weights).filter((t) => !isLinkTopicId(t) && (weights[t] ?? 0) > 0);
  const even = perTopicShare(limit, weights);
  if (!interests.length || !usesSections(weights) || equalWeights(weights, interests)) return () => even;
  const sum = interests.reduce((a, t) => a + weights[t]!, 0);
  return (topicId) => (isLinkTopicId(topicId) ? even : Math.max(1, Math.ceil((limit * (weights[topicId] ?? 0)) / sum)));
}

export function rankFeed(
  candidates: RankCandidate[],
  weights: Record<string, number>,
  exclude: ReadonlySet<number>,
  { limit = 5, visible = limit, maxPerTopic, maxVideos = 3, maxLinks = Infinity, day, prior = [] }: RankOptions = {},
): RankedItem[] {
  const shareOf = maxPerTopic !== undefined ? () => maxPerTopic : topicShares(visible, weights);
  const scored: (RankedItem & SimilarityKey & { isVideo: boolean; major: boolean })[] = [];
  for (const c of candidates) {
    if (exclude.has(c.id) || isStaleMarketQuote(c)) continue;
    let relevance = 0;
    for (const t of topicsFor(c.topics, weights)) if (t.relevance >= MIN_RELEVANCE) relevance += (weights[t.topicId] ?? 0) * t.relevance;
    const topicId = bestTopic(c.topics, weights);
    if (relevance <= 0 || !topicId) continue;
    const major = impactOf(c) === 'major' && c.ageHours <= MAJOR_FIRST_HOURS && (c.boost ?? 1) >= 1;
    scored.push({ clusterId: c.id, topicId, score: relevance * baseScore(c), isVideo: c.isVideo, major, centroid: c.centroid, ageHours: c.ageHours });
  }
  scored.sort((a, b) => b.score - a.score || a.clusterId - b.clusterId);

  // 다양성 제약을 지키며 고르고, 모자라면 제약을 차례로 풀어 채운다: 토픽당 개수를 먼저, 영상·링크 상한은 맨 나중에(콜드 스타트).
  // 전에는 한 번에 다 풀었다: 관심사가 하나뿐이면 토픽당 2개 다음이 바로 '제약 없음'이라 인기 높은 유튜브 영상이 자리를 다 차지했고,
  // 배송은 영상을 요약하지 않아(예산 0) Premium이 하루 3개만 받았다(2026-10-20).
  // 같은 사건 빼기는 맨 나중에 푼다: 모자라면 같은 사건이라도 하루 소식 수를 채운다(맨 뒤에 붙는다)
  const picked: typeof scored = [];
  const taken = new Set<number>();
  const perTopic = new Map<string, number>();
  let videos = 0;
  let links = 0;
  let majors = 0;
  const underCaps = (s: (typeof scored)[number]) => !(s.isVideo && videos >= maxVideos) && !(isLinkTopicId(s.topicId) && links >= maxLinks);
  // 벡터 비교라 다른 조건을 다 지난 뒤에 본다
  const distinct = (s: (typeof scored)[number]) => !picked.some((p) => sameStory(s, p)) && !prior.some((p) => sameStory(s, p));
  const fill = (ok: (s: (typeof scored)[number]) => boolean) => {
    for (const s of scored) {
      if (picked.length === limit) break;
      if (taken.has(s.clusterId) || !ok(s)) continue;
      picked.push(s);
      taken.add(s.clusterId);
      perTopic.set(s.topicId, (perTopic.get(s.topicId) ?? 0) + 1);
      if (s.isVideo) videos++;
      if (isLinkTopicId(s.topicId)) links++;
      if (s.major) majors++;
    }
  };
  // 고른 차례대로 돌려준다(각 단계 안은 점수순). 부르는 쪽은 여분까지 고른 뒤 앞에서부터 하루 소식만큼 쓰므로,
  // 전체를 점수순으로 다시 섞으면 제약을 풀어 채운 같은 관심사 소식이 앞으로 와서 관심사별 몫이 깨진다(2026-10-23)
  // 큰 소식을 맨 먼저: 관심사 차례보다 앞서지만 관심사별 몫은 지키고, 하루 소식의 절반(올림)까지만
  const maxMajors = Math.ceil(visible / 2);
  fill((s) => s.major && majors < maxMajors && (perTopic.get(s.topicId) ?? 0) < shareOf(s.topicId) && underCaps(s) && distinct(s));
  // 관심사가 받는 수보다 많으면 오늘 차례인 관심사에 먼저 하나씩(점수순)
  const todays = day ? new Set(todaysTopics(weights, visible, day)) : null;
  if (todays?.size) fill((s) => todays.has(s.topicId) && !perTopic.has(s.topicId) && underCaps(s) && distinct(s));
  fill((s) => (perTopic.get(s.topicId) ?? 0) < shareOf(s.topicId) && underCaps(s) && distinct(s));
  fill((s) => underCaps(s) && distinct(s));
  fill(distinct);
  fill(() => true);
  return picked.map(({ clusterId, topicId, score }) => ({ clusterId, topicId, score }));
}

/**
 * 이미 고른 소식의 차례만 점수로 다시 매긴다(요약한 뒤 무게·분류가 바뀌어서). 하나도 빼지 않는다.
 * 점수를 매길 수 없는 소식(후보에 없거나 관심사가 안 붙은 것)은 고를 때 자리를 지킨다: 전엔 맨 뒤로 보내서, 경제 분류가 없는 국제·IT 면 헤드라인
 * (12-25·26 '트럼프 칩통제법 서명')이 고를 땐 앞자리였다가 늘 목록 끝(9번째)으로 갔다(2026-12-27)
 */
export function reorderPicked(got: readonly RankedItem[], pool: readonly RankCandidate[], weights: Record<string, number>, options: RankOptions): RankedItem[] {
  const mine = new Set(got.map((r) => r.clusterId));
  const out = rankFeed(
    pool.filter((c) => mine.has(c.id)),
    weights,
    new Set(),
    { ...options, limit: got.length },
  );
  const placed = new Set(out.map((r) => r.clusterId));
  got.forEach((r, i) => {
    if (!placed.has(r.clusterId)) out.splice(Math.min(i, out.length), 0, r);
  });
  return out;
}

/** rankDistinct가 먼저 추리는 후보 수(limit의 배수). 같은 사건으로 빠질 몫까지 넉넉히 */
const SHORTLIST = 3;

/**
 * 같은 사건 빼기까지 해서 고른다. 묶음 중심 벡터는 묶음당 9KB 남짓이라(72시간 후보 1,300개면 12MB) 후보 전체에 읽지 않고,
 * 벡터 없이 limit의 SHORTLIST배를 먼저 추린 뒤 그 후보에만 벡터를 채워(fillCentroids, 후보의 centroid를 채운다) 다시 고른다.
 * prior의 벡터는 부르는 쪽이 채워 넘긴다
 */
export async function rankDistinct<C extends RankCandidate>(
  candidates: readonly C[],
  weights: Record<string, number>,
  exclude: ReadonlySet<number>,
  options: RankOptions,
  fillCentroids: (candidates: C[]) => Promise<void>,
): Promise<RankedItem[]> {
  const limit = options.limit ?? 5;
  const short = new Set(rankFeed(candidates as C[], weights, exclude, { ...options, visible: options.visible ?? limit, limit: limit * SHORTLIST }).map((r) => r.clusterId));
  const pool = candidates.filter((c) => short.has(c.id));
  await fillCentroids(pool);
  return rankFeed(pool, weights, exclude, options);
}

export const WEIGHT_MIN = 0.1;
export const WEIGHT_MAX = 1.5;

/** 피드백 하나가 토픽 가중치를 얼마나 바꾸는지. known은 가중치 대신 비슷한 소식을 뺀다. */
export function feedbackDelta(kind: FeedbackKind, current: number): number {
  if (kind === 'more') return Math.min(WEIGHT_MAX, current + 0.1) - current;
  if (kind === 'skip') return Math.max(WEIGHT_MIN, current - 0.15) - current;
  return 0;
}

/** 이 피드백을 준 소식은 다음 피드에서 뺀다. */
export function excludesCluster(kind: FeedbackKind): boolean {
  return kind === 'known' || kind === 'skip';
}
