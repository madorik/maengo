import { bestTopic, CARRY_CAP, CHANGE_COSINE, CHANGE_HOURS, COIN_CAP, cosine, developments, DRIVER_CAP, driverBoost, eventOutlets, HEADLINE_CAP, HEADLINE_OUTLETS, headlineBoost, isMarketHeadline, marketDriver, nextBatch, isBoardItem, isCoin, inScope, isMarketQuote, isMarketShock, isOldDecision, isOldIntraday, isPromo, isSideStory, linkCap, mayBeStale, mayChange, missedCandidates, rankDistinct, REOPEN_CAP, reopenCandidates, reorderPicked, sameStory, SIDE_CAP, spineCandidates, staleBy, type CarryNote, type EarlierStory, type RankedItem, type SimilarityKey } from '@maengo/core/feed';
import { createGeminiAi } from '@maengo/core/gemini';
import { addDays, isMarketClosedDate, isPushDay, kstDate, lastTradingDay } from '@maengo/core/kst';
import { shownCheck, type OddsCheck } from '@maengo/core/market-call';
import { weekStart } from '@maengo/core/report';
import { briefingPushPath, COMMON_BRIEFING, COMMON_WEIGHTS, slotName } from '@maengo/core/sections';
import { summarizeCluster } from './jobs/summarize';
import { aiBlockedReason, guardAi, isAiBlocked } from './lib/ai-guard';
import { clusterTopics, fillCentroids, loadAudience, loadCandidates, loadTopicCandidates, summarizable, summaryMeta, withSimilarExcluded, type Audience, type Candidate } from './lib/audience';
import { isTwin, TWIN_COSINE } from './lib/assign';
import { readCommonFeed, recentCommonFeeds, saveCommonFeed, type CommonItem } from './lib/common-feed';
import { HOUR, type Ctx } from './lib/ctx';
import { check, db, fromVector, inChunks, selectAll } from './lib/db';
import { env } from './lib/env';
import type { PushMessage } from './lib/fcm';
import { outletOf } from './lib/headline';
import { mapLimit } from './lib/limit';
import { pushToUser, rememberNotification } from './lib/push';
import { gatherInsights, insightKey, morningCheck, pushCopy, pushTitle, sameDayShock, type InsightFetcher, type PushInsight, type Slot } from './lib/push-copy';
import { DELIVERY_BUILT_BY, existingFeedResult, isInactive, pushDeadline, SEND_RETRY_MINUTES, sendRetryAt } from './lib/retry';
import { hadTimeToSee, seenJobKeys, seenKey, type SeenFeed, type SeenListen, type SeenRead } from './lib/seen';
import { untoldSince } from '@maengo/core/result';
import { leadNight, nightNews, overnightResults, tellsResult, type NightNews } from './lib/result-news';
import { flushUsage, recordUsage } from './lib/usage';
import { outlookOf } from './reports';

// 알림 시각에 소식을 지급하고 알린다(2026-10-15 사용자 결정: 소식 만들기와 따로, 요약은 이때 만든다).
// Supabase pg_cron이 5분마다 보고 할 일이 있을 때와 매시 정각에만 /api/cron/deliveries를 부른다(runDeliveryTick,
// 2026-12-04 20261204191100_cron_deliveries_only_when_due.sql: 아래 1~4의 조건을 DB에서 먼저 본다. 여기서 차례를 고치면 그 파일도 같이).
// 서버 스케줄러는 하루 두 번(06:00·15:00 KST) 수집·임베딩·묶기·태그만 해 둔다.
// 할 일은 delivery_jobs 표(사람·날짜마다 한 줄):
//   1. 오늘 줄 채우기(plan_deliveries) — 만들 시각 = 브리핑 시각(모두 07:10·17:10), 알림 시각 = 회원이 고른 시각(2026-12-08, 10분 단위·브리핑 시각부터).
//      알림 시각을 바꿨으면 아직 안 보낸 줄의 알림 시각도 옮긴다(이미 지난 시각이면 그날은 원래대로)
//   2. 10분 넘게 멈춘 줄 되돌리기(reclaim_stuck_deliveries). 날짜가 지난 대기·보낼 차례 줄은 접는다(failed)
//   3. 알림 시각이 된(지난) 줄 중 오늘 소식을 못 받은 사람만, 그 사람 관심사에 맞는 소식을 골라 요약이 없으면 지금 요약해 오늘 피드를 만든다 → ready
//      공통 브리핑(core/sections COMMON_BRIEFING, 2026-12-24)이면 브리핑마다 한 번만 골라(briefing_common) 모두에게 같은 목록을 넣는다(commonFeed)
//      고를 게 모자라면 기간을 넓혀(사흘 → 일주일 → 14일) 찾는다. 같은 소식은 여러 사람에게 한 번만 요약한다
//      이미 오늘 소식을 받았으면 had(다시 알리지 않음), 14일 안에도 맞는 게 없으면 한 시간 뒤 다시(그날 세 번까지) → empty
//      AI가 막혔으면(크레딧 소진·지출 상한) 이미 요약된 소식으로만, 그것도 없으면 30분 뒤 다시. 시간 안에 못 한 사람은 다음 실행이 잇는다
//      일주일 넘게 앱을 안 연 사람은 새로 요약하지 않고 이미 요약된 소식으로만 만든다(알림은 보내 다시 부른다)
//      한 사람이 실패하면(DB 오류 등) 그 사람만 5분 뒤 다시(세 번까지). 배송이 만든 피드(built_by 'delivery')가 이미 있으면 지난 실행이 멈춘 것이라 이어서 알린다
//   4. 알림 시각이 된 ready 줄을 FCM으로 보낸다 → sent / no_device / muted(알림 꺼 둠) / seen(알림 시각 전에 그 브리핑을 이미 봄, 2026-12-08)
//      / weekend(알림 켠 사람의 토·일·공휴일 브리핑은 보내지 않음, 2026-12-13·공휴일은 12-25. 브리핑은 열리고 종에도 남는다).
//      알림 시각이 브리핑 시각과 같으면(고르지 않은 사람) 만든 그 실행에서 바로 보낸다
//      본문은 뉴스 제목이 아니라 그 사람 사정에 닿는 오늘의 흐름 큰 제목(또는 확인할 것)으로(2026-11-19, lib/push-copy.ts). 흐름이 없거나 시간을 넘기면 첫 소식 제목
//      FCM이 잠깐 실패하면(429·5xx·인증) 1분 → 5분 → 15분 뒤 다시 보낸다(그날 안에서만)
// 서버가 잠깐 멈췄어도 그날 안이면 다음 실행이 알림 시각이 지난 사람을 이어서 챙긴다.

const BUILD_BATCH = 100;
const SEND_BATCH = 200;
/**
 * 고를 소식을 찾는 기간(시간): 사흘 → 일주일 → 14일. 14일 지난 묶음은 벡터·행을 정리한다(prune_storage).
 * 2026-12-04 사용자 '보관기간 14일이야': 한 달 → 14일(20261204210000_retention_two_weeks.sql, 보관함·오늘 피드 채우기와 같은 기간)
 */
const WINDOWS_H = [72, 7 * 24, 14 * 24];
/** 요약이 '소식 아님'으로 빠질 때를 대비해 하루 소식보다 더 골라 둔다 */
const SPARE = 3;
/** 한 실행에서 새 요약을 시작하는 마감(Vercel 300초 안, 보내기 시간을 남긴다) */
const BUILD_BUDGET_MS = 200_000;
/**
 * Gemini가 429·5xx로 실패했을 때 다시 해 보는 마감과 횟수(처음 + 다시 두 번). 기본(429면 65초씩 네 번)대로 기다리면
 * 300초 실행을 넘겨 줄이 building에 멈췄다가 failed가 됐다. 이 시각을 넘겨 기다려야 하면 다시 하지 않는다.
 * 응답도 이 시각까지만 기다린다(요청마다 남은 시간만큼, core/ai/gemini.ts deadline). 그 뒤 1분은 상태 기록과 보내기 몫
 */
const AI_RETRY_BUDGET_MS = 240_000;
const AI_MAX_ATTEMPTS = 3;
/** 동시에 돌리는 요약 수(모든 사람을 통틀어) */
// 2026-12-27 요약마다 근거 확인(약 5초, jobs/summarize groundOnArticles)이 붙어 4 → 6: 다 만드는 시간은 그대로다
const SUMMARY_CONCURRENCY = 6;
/** AI가 막혀 못 만들었을 때 다시 해 볼 간격 */
const BLOCKED_RETRY_MS = 30 * 60_000;
/** 14일 안에도 맞는 소식이 없을 때 다시 해 볼 간격과 횟수(새 글은 하루 한 번 06:00에 들어온다) */
const EMPTY_RETRY_MS = HOUR;
const EMPTY_TRIES = 3;
/** 한 사람을 만들다 실패했을 때(DB 오류 등) 다시 해 볼 간격과 횟수(reclaim_stuck_deliveries도 세 번이면 failed) */
const FAILED_RETRY_MS = 5 * 60_000;
const BUILD_TRIES = 3;
/**
 * 알림 직전에 오늘의 흐름을 읽거나 만드는 시간(2026-11-19). 이미 만들어 둔 것은 바로 읽고, 없으면 한 사람에 5~15초쯤 걸린다.
 * 사람당·전체 상한을 넘으면 그 사람은 첫 소식 제목으로 보낸다(알림이 늦어지는 것보다 낫다). 전체는 300초 함수 안에서 보내기 시간을 남기도록 INSIGHT_UNTIL_MS 앞에서 끊는다
 */
// 2026-12-04 점검: 20초·60초·동시 3명이면 60초에 10명쯤이 한계라 12-03~04 알림 67건 중 30건(45%)이 AI 한 줄 대신 첫 소식 제목·잘린 요약으로 나갔다.
// 사람당 30초(이슈 분석 한 번 40초 안쪽), 전체 150초(300초 함수 안, 보내기 시간을 남긴다), 동시 8명
const INSIGHT_PER_USER_MS = 30_000;
const INSIGHT_TOTAL_MS = 150_000;
const INSIGHT_UNTIL_MS = 250_000;
const INSIGHT_CONCURRENCY = 8;
/** 공통 브리핑이면 브리핑마다 첫 사람의 분석(모두가 옮겨 쓸 하나)을 이만큼까지 기다린다(push-copy gatherInsights leadMs) */
const INSIGHT_LEAD_MS = 70_000;
/** 1분마다 도는데 한 번이 길어져도 겹치지 않게(이보다 오래 붙잡고 있으면 죽은 것으로 보고 넘겨받는다) */
const TICK_STALE_MS = 5 * 60_000;
const STALE_NOTE = '날짜가 지나 만들거나 보내지 않음';

/** delivery_jobs 한 줄. attempts는 만들기를 가져간 횟수, ready부터는 보내기가 잠깐 실패한 횟수 */
type JobRow = { user_id: string; date: string; attempts: number; slot: Slot; built_at?: string | null; notify_at?: string | null };
/** 하루 두 번 브리핑(2026-11-10): 오전 출근길, 오후 퇴근길(Slot 'am' | 'pm', lib/push-copy.ts). 오후 것은 같은 날짜 피드 뒤에 이어 붙인다 */
export type { PushInsight, Slot } from './lib/push-copy';

/** 웹 쪽에서 넘기는 것. 흐름은 웹 코드(lib/server/briefing-insight.ts)라 pipeline이 직접 부르지 못해 콜백으로 받는다(scheduler의 recheckPremium과 같은 방식) */
export interface DeliveryHooks {
  /** 알림 직전에 그 사람의 오늘의 흐름을 읽거나 만든다. 없거나 null을 돌려주면 첫 소식 제목으로 보낸다 */
  insightFor?: InsightFetcher;
}

export interface DeliveryResult {
  planned: number;
  reclaimed: number;
  /** 날짜가 지나 접은 줄 */
  expired: number;
  built: number;
  /** 이미 오늘 소식이 있던 사람(알리지 않음) */
  had: number;
  empty: number;
  /** AI가 막혀 못 만들어 나중에 다시 할 사람 */
  blocked: number;
  /** 이번 실행 시간 안에 못 해 다음 실행으로 넘긴 사람 */
  later: number;
  summarized: number;
  failed: number;
  sent: number;
  noDevice: number;
  /** 알림을 꺼 둬서 보내지 않음 */
  muted: number;
  /** 알림 시각 전에 그 브리핑을 이미 봐서 보내지 않음(2026-12-08) */
  seen: number;
  /** 알림은 켰지만 토·일·공휴일 브리핑이라 보내지 않음(2026-12-13, 공휴일은 2026-12-25, core/kst isPushDay). 상태 이름은 그대로 'weekend' */
  weekend: number;
  /** 푸시가 잠깐 실패해 잠시 뒤 다시 보낼 사람 */
  retried: number;
  /** 첫 소식 제목이 아니라 오늘의 흐름(큰 제목·확인할 것)으로 문구를 쓴 알림 수 */
  insightPush: number;
}

function makeCtx(now: Date, aiUntil: number): Ctx {
  const log = (m: string) => console.log(`[deliveries] ${m}`);
  return {
    date: kstDate(now),
    now,
    ai: guardAi(
      createGeminiAi({ apiKey: env.geminiKey, fallbackModel: env.geminiFallback, onUsage: recordUsage, log, maxAttempts: AI_MAX_ATTEMPTS, retryUntil: aiUntil, deadline: aiUntil }),
    ),
    log,
    stats: {},
    force: false,
    windowHours: 72,
  };
}

type BuildResult = 'built' | 'empty' | 'had' | 'blocked' | 'later' | 'failed';

/** 마지막으로 앱을 연 지 일주일이 넘은 사람. 열(last_seen_at)이 없으면(마이그레이션 20261018192100 전) 모두 활동 중으로 본다 */
async function inactiveUsers(ids: string[], now: Date): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await db.from('profiles').select('id,last_seen_at,created_at').in('id', ids);
  if (error) {
    console.error('[deliveries] profiles last_seen_at', error.message);
    return new Set();
  }
  const rows = (data ?? []) as { id: string; last_seen_at: string | null; created_at: string | null }[];
  return new Set(rows.filter((p) => isInactive(p.last_seen_at, p.created_at, now)).map((p) => p.id));
}

/**
 * 고른 소식을 오늘 피드로 넣는다. 그사이 웹에서 먼저 받았으면 그쪽을 둔다(이미 있는 피드는 lib/retry.ts existingFeedResult로 본다).
 * 순번이 겹치는데 오늘 피드(feed_days)가 없으면 지난 시도가 피드 줄만 넣고 멈춘 것이라 지우고 다시 넣는다.
 * attempts = 이 줄을 가져간 횟수(이번 포함)
 */
async function saveFeed(a: Audience, date: string, got: RankedItem[], want: number, attempts: number, slot: Slot = 'am'): Promise<BuildResult> {
  if (slot === 'pm') return savePmFeed(a, date, got, want);
  const dayOf = async () => check(await db.from('feed_days').select('built_by').eq('user_id', a.id).eq('date', date).maybeSingle(), 'feed_days') as { built_by: string } | null;
  const already = await dayOf();
  if (already) return existingFeedResult(already.built_by, attempts);
  const rows = got.map((r, i) => ({ user_id: a.id, date, rank: i + 1, cluster_id: r.clusterId, topic_id: r.topicId }));
  let { error } = await db.from('feeds').insert(rows);
  if (error?.code === '23505') {
    const day = await dayOf();
    if (day) return existingFeedResult(day.built_by, attempts);
    check(await db.from('feeds').delete().eq('user_id', a.id).eq('date', date), 'feeds clear');
    ({ error } = await db.from('feeds').insert(rows));
  }
  if (error) throw new Error(`feeds insert: ${error.message}`);
  // 배송이 만든 것으로 표시한다(멈춘 뒤 다음 실행이 알아보고 이어서 알리게). 표시를 허용하는 마이그레이션(20261018201000) 전이면 거절(23514)되니 열 기본값('pipeline')으로 넣는다
  const day = { user_id: a.id, date, visible: Math.min(got.length, want) };
  let { error: dayError } = await db.from('feed_days').insert({ ...day, built_by: DELIVERY_BUILT_BY });
  if (dayError?.code === '23514') ({ error: dayError } = await db.from('feed_days').insert(day));
  if (dayError?.code === '23505') return 'had';
  if (dayError) throw new Error(`feed_days insert: ${dayError.message}`);
  return 'built';
}

/**
 * 오후(퇴근길) 소식을 그날 피드 뒤에 이어 붙인다. 이미 오후 소식이 있으면 had. 오전 피드가 없으면(오후에 처음 온 사람) 1번부터 넣고 그날 피드를 만든다
 */
async function savePmFeed(a: Audience, date: string, got: RankedItem[], want: number): Promise<BuildResult> {
  const hasPm = check(await db.from('feeds').select('rank').eq('user_id', a.id).eq('date', date).eq('slot', 'pm').limit(1), 'feeds pm') as { rank: number }[];
  if (hasPm.length) return 'had';
  const last = check(await db.from('feeds').select('rank').eq('user_id', a.id).eq('date', date).order('rank', { ascending: false }).limit(1), 'feeds last') as { rank: number }[];
  const start = last[0]?.rank ?? 0;
  const take = got.slice(0, want);
  const { error } = await db.from('feeds').insert(take.map((r, i) => ({ user_id: a.id, date, rank: start + i + 1, cluster_id: r.clusterId, topic_id: r.topicId, slot: 'pm' })));
  if (error?.code === '23505') return 'had';
  if (error) throw new Error(`feeds pm insert: ${error.message}`);
  const day = check(await db.from('feed_days').select('visible').eq('user_id', a.id).eq('date', date).maybeSingle(), 'feed_days pm') as { visible: number } | null;
  if (day) check(await db.from('feed_days').update({ visible: start + take.length }).eq('user_id', a.id).eq('date', date), 'feed_days pm visible');
  else check(await db.from('feed_days').insert({ user_id: a.id, date, visible: take.length, built_by: DELIVERY_BUILT_BY }), 'feed_days pm insert');
  return 'built';
}

/**
 * 모은 소식을 요약한 뒤의 무게(AI가 매긴 impact)와 분류로 다시 줄 세운다. 요약 전엔 제목으로만 큰 소식을 가려서,
 * 큰 소식으로 나온 것이 뒤에 있거나 아니라고 나온 것이 맨 앞에 있을 수 있다. 고른 소식은 그대로, 차례만 바꾼다
 */
function reorder(got: RankedItem[], a: Audience, opts: { visible: number; maxLinks: number; day: string }, seen: ReadonlyMap<number, Candidate>): RankedItem[] {
  const pool = got.map((r) => seen.get(r.clusterId)).filter((c): c is Candidate => !!c);
  return reorderPicked(got, pool, a.weights, opts);
}

/**
 * 이 사람들의 오늘 피드를 만든다. 사람마다 관심사로 소식을 골라(모자라면 기간을 넓혀 14일까지), 위에서부터 요약해 하루 소식만큼 모은다.
 * 요약이 없는 소식은 지금 요약한다(같은 소식은 한 번만, 동시에 SUMMARY_CONCURRENCY개). deadline이 지나면 새 요약을 시작하지 않는다.
 * 한 사람의 실패는 그 사람만 failed로 두고(errors에 이유) 나머지는 계속한다. 사용량은 끝나면(실패해도) 마저 남긴다.
 * attempts = 사람마다 이 줄을 가져간 횟수(이번 포함). 이미 있는 피드가 멈춘 배송의 것인지 볼 때 쓴다(없으면 처음으로 본다)
 */
export async function buildFeedsFor(
  ctx: Ctx,
  userIds: string[],
  deadline: number,
  attempts: ReadonlyMap<string, number> = new Map(),
  slot: Slot = 'am',
): Promise<{ result: Map<string, BuildResult>; errors: Map<string, string>; summarized: number }> {
  const result = new Map<string, BuildResult>();
  const errors = new Map<string, string>();
  let summarized = 0;
  const triesOf = (id: string) => attempts.get(id) ?? 1;
  try {
    // 오전: 그날 피드가 이미 있으면 그대로. 오후: 오후 소식이 이미 있으면 had(오전 소식은 빼고 고른다, 아래 todayIds)
    if (slot === 'am') {
      const today = check(await db.from('feed_days').select('user_id,built_by').eq('date', ctx.date).in('user_id', userIds), 'feed_days today') as { user_id: string; built_by: string }[];
      for (const r of today) result.set(r.user_id, existingFeedResult(r.built_by, triesOf(r.user_id)));
      // 퇴근길이 그날 피드를 먼저 만든 사람(출근길 알림 시각이 퇴근길보다 늦다, 예: 출근길 19:00·퇴근길 18:00)은 출근길로 알릴 소식이 없다: had.
      // 전엔 배송이 만든 피드라 'built'로 보고 알리려다 출근길 소식이 없어 매일 '보낼 소식이 없음' 실패로 남았다(2026-11-20~26 한 사람).
      // 알리려는 사람(built, 멈춘 배송 이어 하기·퇴근길 먼저)만 본다(드물다)
      const toNotify = today.filter((r) => result.get(r.user_id) === 'built').map((r) => r.user_id);
      await mapLimit(toNotify, 5, async (id) => {
        const am = check(await db.from('feeds').select('rank').eq('user_id', id).eq('date', ctx.date).eq('slot', 'am').limit(1), 'feeds am today') as { rank: number }[];
        if (!am.length) result.set(id, 'had');
      });
    } else {
      const pm = check(await db.from('feeds').select('user_id').eq('date', ctx.date).eq('slot', 'pm').in('user_id', userIds), 'feeds pm today') as { user_id: string }[];
      for (const r of pm) result.set(r.user_id, 'had');
    }
    const todayIds = new Map<string, number[]>();
    if (slot === 'pm') {
      const rows = check(await db.from('feeds').select('user_id,cluster_id').eq('date', ctx.date).in('user_id', userIds), 'feeds today') as { user_id: string; cluster_id: number }[];
      for (const r of rows) (todayIds.get(r.user_id) ?? todayIds.set(r.user_id, []).get(r.user_id)!).push(r.cluster_id);
    }
    const audience = await loadAudience(ctx, userIds.filter((id) => !result.has(id)));
    // 관심사가 하나도 없는 사람은 만들 게 없다
    for (const id of userIds) if (!result.has(id) && !audience.some((a) => a.id === id)) result.set(id, 'empty');
    if (!audience.length) return { result, errors, summarized };
    const inactive = await inactiveUsers(audience.map((a) => a.id), ctx.now);
    const recent = await recentlyReceived(audience.map((a) => a.id), ctx);
    if (inactive.size) ctx.log(`일주일 넘게 앱을 안 연 사람 ${inactive.size}명은 이미 요약된 소식으로만`);

    let aiBlocked = (await aiBlockedReason()) !== null;
    const base = await loadCandidates(ctx, { centroids: audience.some((a) => a.known.length > 0), sinceHours: WINDOWS_H[0], freshHours: WINDOWS_H[0] });
    /** 지금까지 본 후보(넓힌 기간에서 찾은 것까지). 요약을 마치면 summarized를 켠다 */
    const seen = new Map<number, Candidate>(base.map((c) => [c.id, c]));

    // 요약: 같은 소식은 한 번만, 모든 사람을 통틀어 동시에 SUMMARY_CONCURRENCY개
    let active = 0;
    const waiting: (() => void)[] = [];
    const acquire = () => (active < SUMMARY_CONCURRENCY ? (active++, Promise.resolve()) : new Promise<void>((r) => waiting.push(() => (active++, r()))));
    const release = () => {
      active--;
      waiting.shift()?.();
    };
    const once = new Map<number, Promise<boolean>>();
    const ensureSummary = (id: number): Promise<boolean> => {
      if (seen.get(id)?.summarized) return Promise.resolve(true);
      let p = once.get(id);
      if (!p) {
        p = (async () => {
          await acquire();
          try {
            if (aiBlocked || Date.now() > deadline) return false;
            const r = await summarizeCluster(ctx, id, 'basic', { videos: 0 });
            if (r !== 'ok') return false;
            summarized++;
            const c = seen.get(id);
            if (c) {
              c.summarized = true;
              c.topics = await clusterTopics(id);
              const meta = await summaryMeta(id);
              c.impact = meta.impact;
              c.category = meta.category;
            }
            return true;
          } catch (e) {
            if (isAiBlocked(e)) aiBlocked = true;
            ctx.log(`요약 실패 #${id}: ${String((e as Error).message ?? e).slice(0, 160)}`);
            return false;
          } finally {
            release();
          }
        })();
        once.set(id, p);
      }
      return p;
    };

    // 공통 브리핑(2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘'): 브리핑마다 한 번만 골라 모두에게 같은 목록을 넣는다.
    // 표가 없으면(마이그레이션 전, undefined) 아래 회원마다 고르는 예전 방식으로 간다
    if (COMMON_BRIEFING) {
      const common = await commonFeed(ctx, slot, audience, deadline, seen, ensureSummary, () => aiBlocked);
      if (common !== undefined) {
        await mapLimit(audience, 4, async (a) => {
          try {
            result.set(a.id, Array.isArray(common) ? await saveFeed(a, ctx.date, common, a.dailyItems, triesOf(a.id), slot) : common);
          } catch (e) {
            const msg = String((e as Error).message ?? e).slice(0, 300);
            ctx.log(`${a.id.slice(0, 8)} 공통 목록 넣기 실패: ${msg}`);
            result.set(a.id, 'failed');
            errors.set(a.id, msg);
          }
        });
        return { result, errors, summarized };
      }
    }

    const buildOne = async (a: Audience): Promise<BuildResult> => {
      if (Date.now() > deadline) return 'later';
      const exclude = await withSimilarExcluded(a, base);
      for (const id of todayIds.get(a.id) ?? []) exclude.add(id);
      const want = a.dailyItems;
      const mayMake = !inactive.has(a.id);
      // AI가 막혔거나 오래 안 온 사람이면 이미 요약된 것만 고른다. 요약 안 된 영상은 여기서 요약하지 않으니(videos: 0) 뺀다(summarizable).
      // 고른 관심사에 맞는 것만 고른다. 모자라도 큰 분류로 넓히지 않는다(코스피만 골랐으면 주식 전체는 주지 않는다, 2026-10-22 사용자 결정)
      // 내 관심 링크 글은 하루 소식의 절반까지(D19). 여분(SPARE)에도 같은 상한을 둔다. 같은 사건을 다룬 소식은 뒤로 미룬다(rankDistinct, 2026-10-28)
      // 앞서 받은 소식과 같은 사건(2026-12-04 점검: 12-02·03에 받은 공공매입임대 소식이 12-04 아침에 형제 묶음으로 또 갔다): 같은 날 받은 것은
      // 같은 사건 기준(core/feed sameStory)으로 뒤로 미루고, 지난 사흘에 받은 것은 거의 같은 소식(PAST_SAME_COSINE)만 뺀다(어제 급등·오늘 급락처럼 이어지는 시장 소식은 두다)
      const mine = recent.get(a.id) ?? { today: [], past: [], told: [] };
      const opts = { limit: want + SPARE, visible: want, maxLinks: linkCap(want), day: ctx.date, prior: mine.today };
      const pick = async (): Promise<RankedItem[]> => {
        const pool = [...seen.values()].filter((c) => summarizable(c) && (c.summarized || (mayMake && !aiBlocked)));
        if (mine.past.length) {
          await fillCentroids(pool);
          for (const c of pool) if (sameAsPast(c, mine.past, ctx.now)) exclude.add(c.id);
        }
        return rankDistinct(pool, a.weights, exclude, opts, fillCentroids);
      };
      let ranked = await pick();
      // 모자라면 이 사람 관심사의 더 오래된 소식을 구간별로 더 찾는다(사흘~일주일 → 일주일~14일)
      for (let w = 1; w < WINDOWS_H.length && ranked.length < want; w++) {
        for (const c of await loadTopicCandidates(ctx, Object.keys(a.weights), { sinceHours: WINDOWS_H[w]!, untilHours: WINDOWS_H[w - 1]! })) if (!seen.has(c.id)) seen.set(c.id, c);
        ranked = await pick();
      }
      // 위에서부터 요약해 하루 소식만큼 모은다. '소식 아님'으로 빠지면 다음 것으로 채운다
      const got: RankedItem[] = [];
      for (let i = 0; i < ranked.length && got.length < want; ) {
        const batch = ranked.slice(i, i + (want - got.length));
        i += batch.length;
        const ok = await Promise.all(batch.map((r) => ensureSummary(r.clusterId)));
        // 요약하면서 분류가 바뀌었으면(ensureSummary가 topics를 새로 읽는다) 이 사람 관심사가 남았는지 다시 보고, 없으면 다음 것으로 채운다
        batch.forEach((r, k) => {
          const topicId = ok[k] ? bestTopic(seen.get(r.clusterId)?.topics ?? [], a.weights) : null;
          if (topicId) got.push({ ...r, topicId });
        });
        if (Date.now() > deadline) break;
      }
      if (!got.length) return Date.now() > deadline ? 'later' : aiBlocked ? 'blocked' : 'empty';
      return saveFeed(a, ctx.date, reorder(got, a, opts, seen), want, triesOf(a.id), slot);
    };

    await mapLimit(audience, 4, async (a) => {
      try {
        result.set(a.id, await buildOne(a));
      } catch (e) {
        // 한 사람의 실패(순번 충돌, 잠깐의 DB 오류 등)가 같이 가져간 사람 모두를 되돌리지 않게 그 사람만 실패로 둔다
        const msg = String((e as Error).message ?? e).slice(0, 300);
        ctx.log(`${a.id.slice(0, 8)} 만들기 실패: ${msg}`);
        result.set(a.id, 'failed');
        errors.set(a.id, msg);
      }
    });
    return { result, errors, summarized };
  } finally {
    await flushUsage();
  }
}

/**
 * 출근길: 밤사이 결과가 나온 리포트 일정마다 그 결과 기사(묶음) 하나(많아야 둘, 2026-12-26, lib/result-news).
 * 결과 알림이 근거로 쓴 기사가 든 묶음 → 없으면 검색어와 결과 말이 제목에 든 후보. 같은 결과를 알리는 다른 후보는 exclude에 넣어 되풀이하지 않는다. 읽지 못하면 빈 목록.
 * given은 이미 전해서 뺄 것: 보통은 exclude, 쉬는 날 뒤 첫 출근길이면 마지막 거래일까지 전한 것만(쉬는 날 브리핑은 거의 읽히지 않는다)
 */
async function nightResultItems(ctx: Ctx, seen: Map<number, Candidate>, exclude: Set<number>, given: Set<number>, weights: Audience['weights'], usable: () => Candidate[], ensureSummary: (id: number) => Promise<boolean>, deadline: number): Promise<RankedItem[]> {
  const week = weekStart(ctx.date);
  const outlooks = (await Promise.all([week, addDays(week, -7)].map((w) => outlookOf(w)))).filter((o) => !!o);
  const out: RankedItem[] = [];
  const maxHours = (ctx.now.getTime() - untoldSince(ctx.date)) / HOUR;
  for (const r of overnightResults(outlooks, ctx.date, ctx.now)) {
    const rows = r.urls.length ? (check(await db.from('items').select('cluster_id').in('canonical_url', r.urls), 'result items') as { cluster_id: number | null }[]) : [];
    const cited = new Set(rows.map((x) => x.cluster_id));
    const same = usable().filter((c) => !given.has(c.id) && (cited.has(c.id) || tellsResult(r, c.title, c.ageHours, maxHours)));
    same.sort((a, b) => Number(cited.has(b.id)) - Number(cited.has(a.id)) || b.size - a.size);
    for (const c of same) {
      if (Date.now() > deadline || !(await ensureSummary(c.id))) continue;
      const topicId = bestTopic(seen.get(c.id)?.topics ?? [], weights);
      if (!topicId) continue;
      out.push({ clusterId: c.id, topicId, score: 0 });
      break;
    }
    for (const c of same) {
      exclude.add(c.id);
      given.add(c.id);
    }
    if (!same.length) ctx.log(`밤사이 결과 '${r.title}'의 기사를 소식에서 못 찾음`);
  }
  return out;
}

/** 묶음마다 다룬 언론사(기사 주소의 도메인으로 본다). 못 읽으면 빈 것(헤드라인 배수 없이 고른다). asOf를 주면 그때까지 받은 글만 센다 */
async function outletSets(ids: number[], asOf?: Date): Promise<Map<number, Set<string>>> {
  const sets = new Map<number, Set<string>>();
  try {
    await inChunks(ids, 100, async (chunk) => {
      // 한 번에 1,000줄까지만 온다(supabase max_rows). 기사가 많은 날엔 큰 사건의 언론사 수가 적게 세어졌다(2027-01-02)
      const rows = await selectAll<{ cluster_id: number; canonical_url: string }>((f, t) => {
        const query = db.from('items').select('cluster_id,canonical_url').in('cluster_id', chunk).order('id').range(f, t);
        return asOf ? query.lte('fetched_at', asOf.toISOString()) : query;
      });
      for (const r of rows) {
        const o = outletOf(r.canonical_url);
        if (o) (sets.get(r.cluster_id) ?? sets.set(r.cluster_id, new Set()).get(r.cluster_id)!).add(o);
      }
    });
  } catch (e) {
    console.warn('[common] 언론사 수 세기 실패', String((e as Error)?.message ?? e).slice(0, 120));
  }
  return sets;
}

/** 사건 단위로 언론사를 셀 때 보는 묶음 크기(기사 한 건짜리는 빼서 읽는 양을 줄인다) */
const EVENT_MIN_SIZE = 2;
/** 이만큼의 언론사가 다룬 증시 소식이 브리핑에 하나도 없으면 억지로라도 넣는다(headlineGuard) */
const HEADLINE_MUST = 6;
const HEADLINE_FLAG = 'headline_missed';

/** 못 넣은 큰 소식을 하루 동안 관리자 종에 남긴다(웹 lib/server/admin-alerts.ts). 기록이 실패해도 브리핑은 그대로 */
async function flagMissedHeadlines(ctx: Ctx, slot: Slot, missed: readonly string[]): Promise<void> {
  if (!missed.length) return;
  ctx.log(`큰 소식을 못 넣음: ${missed.join(' / ')}`);
  const { error } = await db
    .from('service_flags')
    .upsert({ key: HEADLINE_FLAG, until: new Date(ctx.now.getTime() + 24 * HOUR).toISOString(), note: `${ctx.date} ${slotName(slot, ctx.date)}: ${missed.join(' / ')}`.slice(0, 300) }, { onConflict: 'key' });
  if (error) console.error('service_flags headline_missed', error.message);
}

const MISSED_FLAG = 'morning_missed';

/**
 * 출근길이 놓친 큰 소식을 퇴근길에 넣었으면 무엇을 왜 놓쳤는지 관리자 종에 하루 남긴다(2026-12-28, 놓치는 까닭을 보고 고르기를 고치게). 까닭은 출근길 자료를 모은 때(07:00)의 언론사 수로 본다.
 * 기록이 실패해도 브리핑은 그대로
 */
async function flagMorningMissed(ctx: Ctx, missed: readonly Candidate[], putIds: ReadonlySet<number>): Promise<void> {
  if (!missed.length) return;
  const cut = new Date(`${ctx.date}T07:05:00+09:00`);
  const then = await outletSets(missed.map((c) => c.id), cut);
  const lines = missed.map((c) => {
    const firstSeen = new Date(ctx.now.getTime() - c.ageHours * HOUR);
    const n = then.get(c.id)?.size ?? 0;
    const why = firstSeen >= cut || !n ? '출근길 자료를 모은 뒤 나옴' : n < HEADLINE_OUTLETS ? `그때는 언론사 ${n}곳` : `언론사 ${n}곳인데 순위에서 밀림`;
    return `${c.title ?? c.id}(${firstSeen.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })}, ${why})${putIds.has(c.id) ? '' : ' — 퇴근길에도 못 넣음'}`;
  });
  ctx.log(`출근길이 놓친 큰 소식: ${lines.join(' / ')}`);
  const { error } = await db
    .from('service_flags')
    .upsert({ key: MISSED_FLAG, until: new Date(ctx.now.getTime() + 24 * HOUR).toISOString(), note: `${ctx.date} ${lines.join(' / ')}`.slice(0, 400) }, { onConflict: 'key' });
  if (error) console.error('service_flags morning_missed', error.message);
}

/**
 * 공통 브리핑의 그날 그 브리핑 소식 목록(core/sections COMMON_BRIEFING). 이미 적어 둔 것이 있으면 그것, 없으면 지금 골라 적는다.
 * 고르기는 회원 한 사람 몫과 같은 규칙(관심사에 맞는 것만·같은 사건은 뒤로·요약하며 '소식 아님'이면 다음 것)인데, 관심사는 COMMON_WEIGHTS,
 * 빼는 것은 지난 14일 공통 목록(오후면 그날 오전 것도)과 지난 사흘 받은 것과 같은 사건. 회원마다 읽은 것·알아요·맞춤 정보는 보지 않는다.
 * 시간 안에 하루 소식만큼 못 모으면 적지 않고 'later'(다음 실행이 이어서, 이미 요약한 것은 그대로 쓴다). 표가 없으면 undefined
 */
export async function commonFeed(
  ctx: Ctx,
  slot: Slot,
  audience: Audience[],
  deadline: number,
  seen: Map<number, Candidate>,
  ensureSummary: (id: number) => Promise<boolean>,
  blocked: () => boolean,
  /** 시험: 저장된 목록을 보지 않고 저장도 하지 않는다. boost=false면 증시 영향 순위 없이(예전 방식) */
  trial?: { boost: boolean },
): Promise<RankedItem[] | 'later' | 'blocked' | 'empty' | undefined> {
  const saved = trial ? null : await readCommonFeed(ctx.date, slot);
  if (saved === undefined) return undefined;
  const asRanked = (items: CommonItem[]): RankedItem[] => items.map((x) => ({ clusterId: x.clusterId, topicId: x.topicId, score: 0 }));
  if (saved) return asRanked(saved);
  if (Date.now() > deadline) return 'later';
  const history = await recentCommonFeeds(ctx.date, 14);
  const given = (h: { date: string; slot: Slot }) => h.date < ctx.date || (slot === 'pm' && h.slot === 'am');
  const exclude = new Set<number>();
  for (const h of history) if (given(h)) for (const x of h.items) exclude.add(x.clusterId);
  const want = Math.max(...audience.map((a) => a.dailyItems));
  const a: Audience = { id: 'common', plan: 'plus', dailyItems: want, weights: { ...COMMON_WEIGHTS }, exclude, known: [], notifyAt: audience[0]?.notifyAt ?? '07:10' };
  // 오늘 받은 것(오후면 오전 목록, 같은 사건 키)과 지난 사흘 받은 것(거의 같은 소식)은 회원 몫과 같은 규칙으로 거른다
  const receivedFrom = async (list: typeof history): Promise<RecentOf> => {
    const rows = list
      .filter((h) => h.date >= addDays(ctx.date, -PAST_DAYS) && given(h))
      .flatMap((h) => h.items.map((x) => ({ user_id: a.id, cluster_id: x.clusterId, topic_id: x.topicId, date: h.date })));
    return (await recentFrom(rows, ctx, new Map()).catch(() => new Map<string, RecentOf>())).get(a.id) ?? { today: [], past: [], told: [] };
  };
  const mine = await receivedFrom(history);
  // 쉬는 날(주말·휴장) 뒤 첫 출근길(2026-12-27): 쉬는 날 브리핑은 알림이 없어 거의 읽히지 않으므로, 국내 증시가 멈춘 사이의 뉴욕 마감과 큰 소식은
  // 쉬는 날 브리핑에 나왔어도 다시 고를 수 있게 한다(core/feed/lineup.ts reopenCandidates). 국내 증시가 멈춘 때부터의 시간(시간 단위)
  const lastOpen = lastTradingDay(ctx.date);
  const reopen = slot === 'am' && !isMarketClosedDate(ctx.date) && lastOpen < addDays(ctx.date, -1);
  const closedHours = (ctx.now.getTime() - Date.parse(`${lastOpen}T15:30:00+09:00`)) / HOUR;
  if (reopen && closedHours > WINDOWS_H[0]!) {
    // 연휴가 길면 기본 후보(사흘)보다 앞선 것까지
    const sinceHours = Math.ceil(closedHours);
    for (const c of await loadCandidates(ctx, { centroids: false, sinceHours, freshHours: sinceHours })) if (!seen.has(c.id) && c.ageHours >= 0) seen.set(c.id, c);
  }
  const usable = () => [...seen.values()].filter((c) => summarizable(c) && (c.summarized || !blocked()));
  // 홍보 글(기부·수상·인증·협약)은 고르지 않는다(core/feed/lineup.ts isPromo)
  // 증시를 움직이는 힘의 순위를 점수에 곱한다(core/feed/driver.ts, 2026-12-26). 여러 언론사가 다룬 헤드라인은 더 올리고,
  // 국제·IT 면 기사라 경제 분류가 없는 큰 증시 소식도 후보에 넣는다(isMarketHeadline).
  // 언론사 수는 사건 단위로 센다(core/feed/events.ts, 2026-12-27): 큰 사건일수록 묶음 여럿으로 갈라져 묶음마다 세면 작아 보인다
  const outlets = new Map<number, number>();
  const outletsBy = new Map<number, Set<string>>();
  const countOutlets = async () => {
    const pool = usable().filter((c) => c.size >= EVENT_MIN_SIZE && marketDriver(c.title));
    const need = pool.filter((c) => !outletsBy.has(c.id));
    for (const [id, set] of await outletSets(need.map((c) => c.id), trial ? ctx.now : undefined)) outletsBy.set(id, set);
    await fillCentroids(pool);
    for (const [id, n] of eventOutlets(pool.map((c) => ({ id: c.id, ageHours: c.ageHours, centroid: c.centroid, outlets: outletsBy.get(c.id) ?? new Set<string>() })))) outlets.set(id, n);
  };
  const outletsOf = (id: number) => outlets.get(id) ?? 0;
  const isExtra = (c: Candidate) => trial?.boost !== false && isMarketHeadline(c.title, outletsOf(c.id));
  /** 헤드라인으로 넣은 소식인지(원래 분류로는 후보가 아닌 것) */
  const extra = new Set<number>();
  // 요약하면 AI가 분류를 다시 정하므로 고른 뒤에도 부른다
  const topicOf = (c: Candidate | undefined): string | null => {
    if (!c) return null;
    const own = bestTopic(c.topics, a.weights);
    return own ?? (isExtra(c) ? 'economy' : null);
  };
  /** 증시 헤드라인(지수 마감·기업 하나의 소식은 뺀다) */
  const isExtraOrOwn = (c: Candidate) => isMarketHeadline(c.title, outletsOf(c.id)) && marketDriver(c.title) !== 'index';
  /** 경제·증시·코인 밖 소식. 수집에서 거르지만(core/feed/scope), 거르기 전에 받은 글까지 여기서 한 번 더(어느 면인지 모르니 넓은 기준으로) */
  const offTopic = (title: string | null | undefined) => !!title && !inScope(title, 'market');
  const unfit = (c: Candidate) => isPromo(c.title) || offTopic(c.title) || isBoardItem(c.title, slot) || isOldIntraday(c, slot) || isOldDecision(c.title, ctx.now);
  const dropPromo = () => {
    for (const c of seen.values()) {
      if (isPromo(c.title) || offTopic(c.title) || (trial?.boost !== false && (isBoardItem(c.title, slot) || isOldIntraday(c, slot) || isOldDecision(c.title, ctx.now)))) exclude.add(c.id);
      if (trial?.boost !== false) c.boost = driverBoost(c.title) * headlineBoost(c.title, outletsOf(c.id));
      if (!extra.has(c.id) && !bestTopic(c.topics, a.weights) && isExtra(c)) extra.add(c.id);
    }
  };
  // 배송은 후보 객체를 회원끼리 나눠 쓰므로 분류는 고치지 않고, 고를 때만 경제 분류를 붙인 사본을 쓴다.
  // 요약한 뒤 차례를 다시 매길 때도 같은 사본이어야 한다: 요약하면 분류가 새로 정해져 그때 경제 분류가 빠진 것도 본다(2026-12-27)
  const asPool = (pool: Candidate[]) =>
    pool.map((c) => (extra.has(c.id) || (!bestTopic(c.topics, a.weights) && isExtra(c)) ? { ...c, topics: [...c.topics, { topicId: 'economy', relevance: 0.8 }] } : c));
  await countOutlets();
  dropPromo();
  // 앞서 전했거나 이미 큰 사건이 '바뀐' 소식(2026-12-28, core/feed/develop.ts). '되풀이'로 빼는 dropPast보다 먼저 본다: 벡터로는 되풀이와 뒤집힌 소식이 같아 보인다.
  // 언론사가 한 곳이어도, 경제 분류가 약해도 자리를 주고, 그 소식으로 틀린 말이 된 앞 묶음('서명 방침')은 뺀다
  const notes = new Map<number, CarryNote>();
  /** 바뀐 소식으로 틀린 말이 됐거나 같은 바뀜을 되풀이한 묶음 */
  const outdated = new Set<number>();
  const carried: RankedItem[] = [];
  const takeChanged = async (): Promise<void> => {
    if (trial?.boost === false) return;
    const pool = usable().filter((c) => c.ageHours <= CHANGE_HOURS && !exclude.has(c.id) && mayChange(c.title));
    if (!pool.length) return;
    const big = usable().filter((c) => outletsOf(c.id) >= HEADLINE_OUTLETS);
    await fillCentroids([...pool, ...big]);
    const earlier: EarlierStory[] = [...mine.told, ...big.map((c) => ({ id: c.id, title: c.title ?? '', centroid: c.centroid, ageHours: c.ageHours }))];
    const found = developments([...new Set([...pool, ...big])], earlier, { outletsOf, exclude });
    for (const d of found) {
      // 앞에 고른 바뀜으로 틀린 말이 된 묶음은 되살리지 않는다
      const options = [d.item, ...d.twins].filter((c) => !outdated.has(c.id));
      if (options[0]?.id !== d.item.id) continue;
      const suspects = usable().filter((c) => mayBeStale(d, c.title));
      await fillCentroids(suspects);
      const stale = staleBy(d, suspects);
      for (const id of [...stale, ...d.twins.map((t) => t.id)]) {
        exclude.add(id);
        outdated.add(id);
      }
      if (carried.length >= CARRY_CAP) continue;
      let put: Candidate | undefined;
      for (const c of options) if (Date.now() <= deadline && (await ensureSummary(c.id))) { put = c; break; }
      const what = `${d.before.told ? '앞서 전한' : '이미 큰'} '${d.before.title}' → '${d.item.title}'(${d.change.act} ${d.change.how === 'reversed' ? '뒤집힘' : '진행'}, 언론사 ${Math.max(1, outletsOf(d.item.id))}곳)`;
      if (!put) {
        missedChange.push(d.item.title ?? String(d.item.id));
        ctx.log(`바뀐 소식인데 요약하지 못함: ${what}`);
        continue;
      }
      ctx.log(`바뀐 소식: ${what}${stale.length ? `, 틀린 말이 된 앞 묶음 ${stale.length}개 뺌` : ''}`);
      carried.push({ clusterId: put.id, topicId: topicOf(seen.get(put.id)) ?? 'economy', score: 0 });
      notes.set(put.id, { kind: 'changed', ...(d.before.told && d.same ? { before: d.before.title, told: d.before.told } : {}) });
      exclude.add(put.id);
    }
  };
  const missedChange: string[] = [];
  await takeChanged().catch((e: unknown) => ctx.log(`바뀐 소식 고르기 실패: ${String((e as Error)?.message ?? e).slice(0, 160)}`));
  // 지난 사흘 받은 것과 거의 같은 소식은 뺀다(후보가 늘 때마다 다시 본다)
  const dropPast = async (pool: Candidate[]) => {
    if (!mine.past.length) return;
    await fillCentroids(pool);
    for (const c of pool) if (sameAsPast(c, mine.past, ctx.now) || retold(c, mine.past, outletsOf(c.id))) exclude.add(c.id);
  };
  await dropPast(usable());
  const keyOf = (r: RankedItem): SimilarityKey => ({ centroid: seen.get(r.clusterId)?.centroid ?? null, topicId: r.topicId, ageHours: seen.get(r.clusterId)?.ageHours ?? 0 });
  // 앞자리(줄기, core/feed/lineup.ts): 출근길 ① 밤사이 뉴욕 마감 ② 큰 지표 ③ 오늘 국내 증시, 퇴근길(장이 열린 날) ① 오늘 코스피·코스닥 마감 ② 환율·금리.
  // 자리마다 좋은 후보부터 요약해 되는 것 하나만. 없으면 그 자리는 비우고 점수로 채운다
  // 쉬는 날 뒤 첫 출근길은 마지막 거래일까지의 브리핑에 나온 것만 뺀다(쉬는 날 브리핑에 나온 것은 다시 쓴다)
  const openGiven = history.filter((h) => h.date <= lastOpen && given(h));
  const openExclude = new Set<number>([...openGiven.flatMap((h) => h.items.map((x) => x.clusterId)), ...carried.map((r) => r.clusterId), ...outdated]);
  // 출근길엔 밤사이 나온 리포트 일정 결과를 먼저 챙긴다(뉴욕 마감 다음 자리)
  const night =
    slot === 'am'
      ? await nightResultItems(ctx, seen, exclude, reopen ? openExclude : exclude, a.weights, usable, ensureSummary, deadline).catch((e: unknown) => {
          ctx.log(`밤사이 결과 소식 고르기 실패: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
          return [];
        })
      : [];
  // 쉬는 날 뒤 첫 출근길: 쉬는 사이 큰 소식을 많아야 REOPEN_CAP개
  for (const r of night) openExclude.add(r.clusterId);
  const reopened: RankedItem[] = [];
  if (reopen) {
    const past = (await receivedFrom(openGiven)).past;
    for (const c of usable()) if (unfit(c)) openExclude.add(c.id);
    const picks = reopenCandidates(usable(), { sinceHours: closedHours, outletsOf, exclude: openExclude });
    await fillCentroids(picks);
    for (const c of picks) {
      // 바뀐 소식이 있으면 한 자리는 그것이 쓴다
      if (reopened.length >= REOPEN_CAP - Math.min(1, carried.length)) break;
      const topicId = topicOf(c) ?? 'economy';
      if (past.length && (sameAsPast(c, past, ctx.now) || retold(c, past, outletsOf(c.id)))) continue;
      if ([...night, ...carried, ...reopened].some((r) => sameStory(keyOf(r), { centroid: c.centroid, topicId, ageHours: c.ageHours }))) continue;
      if (Date.now() > deadline || !(await ensureSummary(c.id))) continue;
      reopened.push({ clusterId: c.id, topicId, score: 0 });
      exclude.add(c.id);
      openExclude.add(c.id);
    }
  }
  const spine: RankedItem[] = [];
  const marketOpen = !isMarketClosedDate(ctx.date);
  const slots = spineCandidates(usable(), slot, { date: ctx.date, now: ctx.now, marketOpen, exclude });
  if (reopen) {
    // 뉴욕 마감은 국내 증시가 멈춘 뒤의 것이면 쉬는 날 브리핑에 나왔어도 맨 앞에 다시 쓴다(가장 최근 것부터)
    const us = spineCandidates(usable(), slot, { date: ctx.date, now: ctx.now, marketOpen, exclude: openExclude, usCloseHours: closedHours }).find((x) => x.kind === 'us-close');
    const at = slots.findIndex((x) => x.kind === 'us-close');
    if (us && at >= 0) slots[at] = us;
  }
  let closeFirst = false;
  for (const { kind, picks } of slots) {
    for (const c of picks) {
      if (Date.now() > deadline || !(await ensureSummary(c.id))) continue;
      const topicId = bestTopic(seen.get(c.id)?.topics ?? [], a.weights);
      if (!topicId || isCoin(seen.get(c.id) ?? c)) continue;
      // 지수 마감은 까닭으로 든 사건('무역휴전 연장에 코스피 상승')과 벡터가 가까워도 다른 소식이다(12-24 퇴근길 연습에서 마감 기사가 빠졌다)
      if (kind !== 'us-close' && kind !== 'kr-close' && (reopened.length || carried.length)) {
        await fillCentroids([c]);
        if ([...carried, ...reopened].some((r) => sameStory(keyOf(r), { centroid: c.centroid, topicId, ageHours: c.ageHours }))) continue;
      }
      spine.push({ clusterId: c.id, topicId, score: 0 });
      exclude.add(c.id);
      if (kind === 'us-close' || kind === 'kr-close') closeFirst = true;
      break;
    }
  }
  // 퇴근길: 출근길이 놓친 큰 소식(2026-12-28 사용자 '오전에 놓친 중요한 내용들은 오후 브리핑에 들어가도록 하면 어떨까?', core/feed/develop.ts missedCandidates). 장이 열린 날만, 바뀐 소식과 합쳐 CARRY_CAP개
  const missedAll: Candidate[] = [];
  if (slot === 'pm' && marketOpen && trial?.boost !== false) {
    const skip = new Set<number>([...exclude, ...usable().filter(unfit).map((c) => c.id)]);
    const picks = missedCandidates(usable(), { outletsOf, exclude: skip });
    await fillCentroids(picks);
    for (const c of picks) {
      if (missedAll.length >= CARRY_CAP) break;
      if (!c.centroid) continue;
      const topicId = topicOf(c) ?? 'economy';
      const key = { centroid: c.centroid, topicId, ageHours: c.ageHours };
      // 오늘 출근길이 같은 사건을 전했거나, 지난 사흘 전한 소식의 되풀이면 놓친 것이 아니다
      const listed = [...spine.filter((r) => marketDriver(seen.get(r.clusterId)?.title) !== 'index'), ...carried, ...missedAll.map((m) => ({ clusterId: m.id, topicId, score: 0 }))];
      if ([...mine.today, ...listed.map(keyOf)].some((k) => sameStory(k, key))) continue;
      if (mine.past.some((x) => cosine(c.centroid!, x.centroid) >= CHANGE_COSINE)) continue;
      missedAll.push(c);
      if (carried.length >= CARRY_CAP || Date.now() > deadline || !(await ensureSummary(c.id))) continue;
      carried.push({ clusterId: c.id, topicId: topicOf(seen.get(c.id)) ?? 'economy', score: 0 });
      ctx.log(`출근길이 놓친 큰 소식을 넣음: ${c.title ?? c.id}(언론사 ${outletsOf(c.id)}곳, ${c.ageHours.toFixed(0)}시간 전)`);
      notes.set(c.id, { kind: 'missed' });
      exclude.add(c.id);
    }
  }
  spine.splice(closeFirst || !(reopened.length || carried.length) ? 1 : 0, 0, ...night, ...carried, ...reopened);
  await fillCentroids(spine.map((r) => seen.get(r.clusterId)).filter((c): c is Candidate => !!c));
  const rest = Math.max(0, want - spine.length);
  // 코인을 하나만 넣으니(COIN_CAP) 빠질 몫까지 넉넉히 고른다
  const opts = {
    limit: rest * 2 + SPARE,
    visible: rest,
    maxLinks: linkCap(want),
    day: ctx.date,
    // 줄기와 같은 사건도 뒤로 미룬다(뉴욕 마감 기사 둘이 앞뒤로 들어가지 않게)
    prior: [...mine.today, ...spine.map(keyOf)],
  };
  const pick = async (): Promise<RankedItem[]> => {
    const pool = usable();
    await dropPast(pool);
    return rankDistinct(asPool(pool), a.weights, exclude, opts, fillCentroids);
  };
  let ranked = await pick();
  for (let w = 1; w < WINDOWS_H.length && ranked.length < rest; w++) {
    for (const c of await loadTopicCandidates(ctx, Object.keys(a.weights), { sinceHours: WINDOWS_H[w]!, untilHours: WINDOWS_H[w - 1]! })) if (!seen.has(c.id)) seen.set(c.id, c);
    await countOutlets();
    dropPromo();
    ranked = await pick();
  }
  /**
   * 마지막 확인(2026-12-27): 언론사 HEADLINE_MUST곳 넘게 다룬 증시 소식이 목록에도, 이미 준 소식에도 없으면 맨 끝 소식 대신 줄기 바로 뒤에 넣는다.
   * 고르는 규칙이 또 어긋나도 그날 가장 큰 소식이 통째로 빠지지는 않게. 요약이 안 돼 못 넣은 것은 관리자 종에 남긴다
   */
  const headlineGuard = async (list: RankedItem[], head: number): Promise<{ items: RankedItem[]; missed: string[] }> => {
    const maxAge = reopen ? closedHours : 24;
    const big = usable()
      .filter((c) => outletsOf(c.id) >= HEADLINE_MUST && c.ageHours <= maxAge && isExtraOrOwn(c) && !exclude.has(c.id) && !unfit(c) && !isCoin(c) && !isSideStory(c) && !list.some((r) => r.clusterId === c.id))
      .sort((x, y) => outletsOf(y.id) - outletsOf(x.id) || y.size - x.size);
    await fillCentroids([...big, ...list.map((r) => seen.get(r.clusterId)).filter((c): c is Candidate => !!c)]);
    const items = [...list];
    const missed: string[] = [];
    let put = 0;
    for (const c of big) {
      if (put >= 2) break;
      const kind = marketDriver(c.title);
      const topicId = topicOf(c) ?? 'economy';
      const key = { centroid: c.centroid, topicId, ageHours: c.ageHours };
      if ([...mine.today, ...items.map(keyOf)].some((k) => sameStory(k, key))) continue;
      // 같은 갈래가 이미 몫(HEADLINE_CAP)을 채웠으면 그 갈래의 큰 이야기는 전해진다
      if (items.filter((r) => marketDriver(seen.get(r.clusterId)?.title) === kind).length >= HEADLINE_CAP) continue;
      if (Date.now() > deadline || !(await ensureSummary(c.id))) {
        missed.push(`${c.title ?? c.id}(언론사 ${outletsOf(c.id)}곳)`);
        continue;
      }
      if (items.length >= want) items.pop();
      items.splice(Math.min(head + put, items.length), 0, { clusterId: c.id, topicId, score: 0 });
      put++;
      ctx.log(`큰 소식이 빠져 있어 넣음: ${c.title ?? c.id}(언론사 ${outletsOf(c.id)}곳)`);
    }
    return { items, missed };
  };
  const got: RankedItem[] = [];
  /** 증시와 먼 소식(생활 제도·보안 사고·읽을거리, core/feed/lineup isSideStory): 따로 모아 SIDE_CAP개까지 맨 뒤에 */
  const side: RankedItem[] = [];
  /** 한 갈래가 DRIVER_CAP을 넘은 소식(반도체 기사 넷째부터). 자리가 남을 때만 */
  const over: RankedItem[] = [];
  const kinds = new Map<string, number>();
  /** 앞에 넣은 소식과 같은 소식인지. 같은 사건은 고를 때 뒤로 미루기만 해서, 12-28 퇴근길엔 같은 속보의 두 묶음(0.98)이 함께 나갔다(2027-01-02) */
  const isListed = (c: Candidate): boolean => {
    const at = (x: Candidate) => ({ title: x.title ?? '', at: ctx.now.getTime() - x.ageHours * HOUR });
    return [...spine, ...got, ...side, ...over].some((r) => {
      const x = seen.get(r.clusterId);
      return !!x?.centroid && !!c.centroid && isTwin(at(c), at(x), cosine(c.centroid, x.centroid), TWIN_COSINE);
    });
  };
  let coins = 0;
  let i = 0;
  while (i < ranked.length && got.length < rest) {
    // 어차피 못 넣을 코인은 요약하지 않는다(제목으로 먼저 안다)
    const { batch, next } = nextBatch(ranked, i, rest - got.length, (r) => { const c = seen.get(r.clusterId); return !!c && isCoin(c); }, COIN_CAP - coins);
    i = next;
    const ok = await Promise.all(batch.map((r) => ensureSummary(r.clusterId)));
    await fillCentroids(batch.map((r) => seen.get(r.clusterId)).filter((c): c is Candidate => !!c));
    batch.forEach((r, k) => {
      const c = seen.get(r.clusterId);
      const topicId = ok[k] ? topicOf(c) : null;
      if (!topicId || got.length >= rest || (c && isListed(c))) return;
      // 코인은 브리핑 하나에 하나까지(2026-12-24 사용자 '코인은 1개로'). 요약 뒤 분류로 다시 본다
      if (c && isCoin(c)) {
        if (coins >= COIN_CAP) return;
        coins++;
      }
      if (c && isSideStory(c)) {
        side.push({ ...r, topicId });
        return;
      }
      const kind = trial?.boost === false ? null : marketDriver(c?.title);
      if (kind) {
        if ((kinds.get(kind) ?? 0) >= (extra.has(r.clusterId) ? HEADLINE_CAP : DRIVER_CAP)) {
          over.push({ ...r, topicId });
          return;
        }
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      }
      got.push({ ...r, topicId });
    });
    if (Date.now() > deadline) break;
  }
  got.push(...over.slice(0, Math.max(0, rest - got.length)));
  if (!got.length && !side.length && !spine.length) return Date.now() > deadline ? 'later' : blocked() ? 'blocked' : 'empty';
  // 시간이 모자라 덜 모았으면 적지 않는다(모두가 덜 받은 목록으로 굳지 않게). 후보가 더 없어서 모자란 것은 그대로 적는다
  if (got.length < rest && i < ranked.length && Date.now() > deadline) return 'later';
  // 줄기는 앞에 그대로, 나머지만 점수·큰 소식 차례로
  // 먼 소식은 맨 뒤에 SIDE_CAP개까지(자리가 모자라면 증시 소식이 먼저). 증시 소식이 모자란 날(휴일)은 남는 자리만큼 더 채운다
  const tail = side.slice(0, Math.max(SIDE_CAP, rest - got.length));
  const market = got.slice(0, Math.max(0, rest - Math.min(tail.length, SIDE_CAP)));
  // 요약하며 무게·분류가 바뀌었으니 다시 매긴다. 헤드라인으로 넣은 소식은 고를 때와 같은 사본(asPool)으로 견준다
  const again = asPool(market.map((r) => seen.get(r.clusterId)).filter((c): c is Candidate => !!c));
  const sorted = market.length ? reorderPicked(market, again, a.weights, { ...opts, visible: rest }) : [];
  const listed = [...spine, ...sorted, ...tail].slice(0, want);
  const guard = trial?.boost === false ? { items: listed, missed: [] } : await headlineGuard(listed, spine.length);
  const ordered = guard.items;
  if (trial) return ordered;
  await flagMissedHeadlines(ctx, slot, [...missedChange, ...guard.missed]);
  await flagMorningMissed(ctx, missedAll, new Set(ordered.map((r) => r.clusterId))).catch((e: unknown) => ctx.log(`놓친 소식 기록 실패: ${String((e as Error)?.message ?? e).slice(0, 120)}`));
  const stored = await saveCommonFeed(ctx.date, slot, ordered.map((r) => ({ clusterId: r.clusterId, topicId: r.topicId, ...(notes.has(r.clusterId) ? { carry: notes.get(r.clusterId)! } : {}) })));
  ctx.log(`공통 목록 ${ctx.date} ${slot} ${stored.length}개(앞자리 ${spine.length}개·밤사이 결과 ${night.length}개·쉬는 사이 큰 소식 ${reopened.length}개·바뀐 소식과 놓친 소식 ${carried.length}개·코인 ${coins}개·먼 소식 ${Math.min(side.length, tail.length)}개, 회원 ${audience.length}명)`);
  return asRanked(stored);
}

const jobKey = (j: JobRow) => seenKey(j.user_id, j.date, j.slot);

/** 알림 시각 전에 그 브리핑을 이미 본 줄(lib/seen.ts). 사람 100명씩 앵커 듣기·받은 소식·읽음을 읽어 온다 */
async function seenBriefings(jobs: JobRow[]): Promise<Set<string>> {
  const late = jobs.filter(hadTimeToSee);
  const out = new Set<string>();
  if (!late.length) return out;
  const dates = [...new Set(late.map((j) => j.date))];
  await inChunks([...new Set(late.map((j) => j.user_id))], 100, async (ids) => {
    const listens = check(await db.from('anchor_listens').select('user_id,date,slot').in('user_id', ids).in('date', dates), 'anchor_listens seen') as SeenListen[];
    const feeds = check(await db.from('feeds').select('user_id,date,slot,cluster_id').in('user_id', ids).in('date', dates), 'feeds seen') as SeenFeed[];
    const reads: SeenRead[] = [];
    await inChunks([...new Set(feeds.map((f) => f.cluster_id))], 200, async (clusters) => {
      reads.push(
        ...(check(
          await db.from('reads').select('user_id,cluster_id,read_at,listened_at').in('user_id', ids).in('cluster_id', clusters).or('read_at.not.is.null,listened_at.not.is.null'),
          'reads seen',
        ) as SeenRead[]),
      );
    });
    const mine = new Set(ids);
    for (const key of seenJobKeys(late.filter((j) => mine.has(j.user_id)), listens, feeds, reads)) out.add(key);
  });
  return out;
}

/**
 * 알림 문구(2026-11-27 사용자: 소식 몇 개·출근길 브리핑 같은 말 말고 핵심 이슈만). 제목(잠금 화면 굵은 첫 줄)은 오늘의 핵심 이슈를 사건 그대로,
 * 본문은 같은 사건의 사실 한 줄(lib/push-copy.ts pushCopy). 흐름이 없으면 그 브리핑 첫 소식 제목과 한 줄 요약. 보여 줄 소식이 없으면 null(빈 알림을 보내지 않는다)
 */
async function messageFor(userId: string, date: string, slot: Slot = 'am', insight: PushInsight | null = null): Promise<PushMessage | null> {
  const day = check(await db.from('feed_days').select('visible').eq('user_id', userId).eq('date', date).maybeSingle(), 'feed_days visible') as { visible: number } | null;
  if (!day?.visible) return null;
  const rows = check(await db.from('feeds').select('cluster_id,rank').eq('user_id', userId).eq('date', date).eq('slot', slot).lte('rank', day.visible).order('rank'), 'feeds slot') as { cluster_id: number }[];
  if (!rows.length) return null;
  // 흐름이 있으면 첫 소식은 필요 없다
  const first = pushTitle(insight)
    ? null
    : ((await db.from('summaries').select('title,short').eq('cluster_id', rows[0]!.cluster_id).eq('tier', 'basic').maybeSingle()).data as { title: string; short: string | null } | null);
  // 알림 제목은 보통 핵심 이슈 한 줄. 없을 때만 '출근길 소식 도착'(주말이면 '오전 소식 도착', 2026-12-06. 2026-12-19 존댓말 뺌)
  const base = pushCopy(insight, first) ?? { title: `${slotName(slot, date)} 소식 도착`, body: '' };
  // 오늘 1분 긴급 브리핑이 같은 국내 장 급변을 이미 알렸으면 퇴근길 알림은 다른 사건으로(같은 사건은 하루 한 번)
  const shifted = slot === 'pm' ? sameDayShock(base, insight, await urgentSent(date)) : null;
  // 그대로 코스피 이야기면 둘째 줄은 아침 예상이 맞았는지. 이때는 이슈 시트를 열지 않는다(채점 줄이 오늘 화면 맨 위 '오늘 장 마감'에 있다)
  const checked = slot === 'pm' && !shifted ? morningCheck(base, insight) : null;
  // 출근길: 밤사이 나온 큰 일정 결과가 있으면 제목은 그 결과, 본문은 원래 제목(lib/result-news leadNight). 그 결과를 이미 푸시로 받은 Premium은 원래 제목 그대로
  const night = slot === 'am' ? await nightOf(date) : null;
  const led = night?.news.length ? leadNight(base, night.news, { premium: night.premium.has(userId), flows: insight?.flows }) : null;
  const copy = led ?? shifted ?? checked ?? base;
  const issue = led ? led.issue : shifted ? 1 : !checked && pushTitle(insight) ? 0 : null;
  // 누르면 그 브리핑, 알림 제목이 핵심 이슈(흐름 한 줄)였으면 그 이슈 시트까지 연다(웹 IssueBoard ?issue=, 2026-12-04 점검). 열기 기록도 slot을 주소에서 읽는다
  // 4시간 안에 못 전하면 버리고(다음 브리핑과 겹치지 않게), 같은 브리핑 알림은 하나만 남긴다
  return { title: copy.title, body: copy.body, path: `${briefingPushPath(date, slot)}${issue === null ? '' : `&issue=${issue}`}`, ttlSeconds: 4 * 3600, collapse: `briefing-${date}-${slot}` };
}

/** 아침 알림 제목으로 올릴 밤사이 결과와 Premium 회원(결과를 먼저 받은 사람). 한 실행 안에서 날짜마다 한 번만 읽고, 못 읽으면 원래 제목으로 보낸다 */
const nights = new Map<string, Promise<{ news: NightNews[]; premium: Set<string> }>>();
function nightOf(date: string): Promise<{ news: NightNews[]; premium: Set<string> }> {
  let hit = nights.get(date);
  if (!hit) {
    const week = weekStart(date);
    hit = (async () => {
      const outlooks = (await Promise.all([week, addDays(week, -7)].map((w) => outlookOf(w)))).filter((o) => !!o);
      const news = nightNews(outlooks, date);
      if (!news.length) return { news, premium: new Set<string>() };
      const rows = await selectAll<{ id: string; premium_until: string | null }>((f, t) => db.from('profiles').select('id,premium_until').eq('plan', 'plus').order('id').range(f, t));
      console.log(`[deliveries] ${date} 아침 알림 제목으로 올릴 밤사이 결과: ${news.map((n) => n.title).join(' / ')}`);
      return { news, premium: new Set(rows.filter((r) => !r.premium_until || Date.parse(r.premium_until) > Date.now()).map((r) => r.id)) };
    })().catch((e: unknown) => {
      console.warn('[deliveries] 밤사이 결과를 못 읽음', String((e as Error)?.message ?? e).slice(0, 120));
      return { news: [], premium: new Set<string>() };
    });
    nights.set(date, hit);
    setTimeout(() => nights.delete(date), 10 * 60_000).unref?.();
  }
  return hit;
}

/** 그날 1분 긴급 브리핑(장중 급변) 알림이 나갔는지(breaking_alerts 하루 한 줄). 한 실행 안에서 날짜마다 한 번만 읽는다 */
const urgentDays = new Map<string, Promise<boolean>>();
function urgentSent(date: string): Promise<boolean> {
  let hit = urgentDays.get(date);
  if (!hit) {
    hit = Promise.resolve(db.from('breaking_alerts').select('date').eq('date', date).maybeSingle()).then(
      (r) => !r.error && !!r.data,
      () => false,
    );
    urgentDays.set(date, hit);
    setTimeout(() => urgentDays.delete(date), 10 * 60_000).unref?.();
  }
  return hit;
}

const setStatus = (job: JobRow, patch: Record<string, unknown>) =>
  db.from('delivery_jobs').update({ ...patch, updated_at: new Date().toISOString() }).eq('user_id', job.user_id).eq('date', job.date).eq('slot', job.slot ?? 'am');

/**
 * 날짜가 지난 대기·보낼 차례 줄을 접는다. 어제 줄을 자정 넘어 만들면 오늘 날짜로 피드를 만들어
 * 알림은 어제 날짜(빈 소식 '0개')를 가리키고, 오늘 줄은 그 피드를 보고 had가 되어 알림이 안 갔다.
 * 다만 이미 만든(ready) 어제 줄 중 알림 시각이 자정 뒤인 것(퇴근길 24시 알림과 그 다시 보내기, 2026-12-09)은 알림 끝(0시 30분)까지 둔다
 */
async function expireStale(today: string, now: Date): Promise<number> {
  const fold = () => db.from('delivery_jobs').update({ status: 'failed', last_error: STALE_NOTE, updated_at: new Date().toISOString() });
  const yesterday = addDays(today, -1);
  const lateOpen = now.getTime() < pushDeadline(yesterday).getTime();
  const midnight = new Date(`${today}T00:00:00+09:00`).toISOString();
  const pending = check(await fold().lt('date', today).eq('status', 'pending').select('user_id'), 'delivery_jobs expire pending') as unknown[];
  const ready = check(await fold().lt('date', lateOpen ? yesterday : today).eq('status', 'ready').select('user_id'), 'delivery_jobs expire ready') as unknown[];
  const early = lateOpen ? (check(await fold().eq('date', yesterday).eq('status', 'ready').lt('notify_at', midnight).select('user_id'), 'delivery_jobs expire early') as unknown[]) : [];
  return pending.length + ready.length + early.length;
}

export async function runDeliveries(now = new Date(), hooks: DeliveryHooks = {}): Promise<DeliveryResult> {
  const started = Date.now();
  const ctx = makeCtx(now, started + AI_RETRY_BUDGET_MS);
  const out: DeliveryResult = { planned: 0, reclaimed: 0, expired: 0, built: 0, had: 0, empty: 0, blocked: 0, later: 0, summarized: 0, failed: 0, sent: 0, noDevice: 0, muted: 0, seen: 0, weekend: 0, retried: 0, insightPush: 0 };
  const deadline = started + BUILD_BUDGET_MS;
  out.planned = Number(check(await db.rpc('plan_deliveries', { p_date: ctx.date }), 'plan_deliveries') ?? 0);
  out.reclaimed = Number(check(await db.rpc('reclaim_stuck_deliveries'), 'reclaim') ?? 0);
  out.expired = await expireStale(ctx.date, now);

  // 만들기: 알림 시각이 된(지난) 사람 중 아직 못 받은 사람만. 자정 즈음 가져간 어제 줄(드물다)도 같은 이유로 접는다
  const claimed = (check(await db.rpc('claim_build_jobs', { p_now: now.toISOString(), p_limit: BUILD_BATCH }), 'claim_build_jobs') ?? []) as JobRow[];
  const builds: JobRow[] = [];
  for (const job of claimed) {
    if (job.date === ctx.date) builds.push(job);
    else {
      out.expired++;
      await setStatus(job, { status: 'failed', last_error: STALE_NOTE });
    }
  }
  /** 이번 실행에서 브리핑을 만든 줄(받은 알림 목록에 지금 남긴다) */
  const madeNow: JobRow[] = [];
  // 출근길(am)·퇴근길(pm)을 따로 만든다. 같은 사람이 두 줄 다 가져가졌어도(오전 줄이 늦어진 경우) 오전 것을 먼저 만든다
  for (const slot of ['am', 'pm'] as const) {
    const group = builds.filter((j) => (j.slot ?? 'am') === slot);
    if (!group.length) continue;
    ctx.log(`${slot === 'pm' ? '퇴근길' : '출근길'} 알림 시각이 된 사람 ${group.length}명`);
    try {
      const { result, errors, summarized } = await buildFeedsFor(ctx, group.map((j) => j.user_id), deadline, new Map(group.map((j) => [j.user_id, j.attempts])), slot);
      out.summarized += summarized;
      for (const job of group) {
        const r = result.get(job.user_id) ?? 'empty';
        if (r === 'later') {
          // 이번 실행 시간 안에 못 했다: 다음 실행(1분 뒤)이 잇는다(시도 횟수는 세지 않는다)
          out.later++;
          await setStatus(job, { status: 'pending', attempts: Math.max(0, job.attempts - 1) });
        } else if (r === 'blocked') {
          // AI가 막혀 고를 게 없었다: 그날 안이면 30분 뒤 다시, 날이 넘어가면 failed
          out.blocked++;
          const retryAt = new Date(Date.now() + BLOCKED_RETRY_MS);
          await setStatus(
            job,
            kstDate(retryAt) === job.date
              ? { status: 'pending', build_at: retryAt.toISOString(), last_error: 'AI가 막혀 다시 시도' }
              : { status: 'failed', last_error: 'AI가 막혀 그날 만들지 못함' },
          );
        } else if (r === 'had') {
          out.had++;
          await setStatus(job, { status: 'had', last_error: null });
        } else if (r === 'empty') {
          // 14일 안에도 이 사람 관심사에 맞는 소식이 없다: 그날 안이면 한 시간 뒤 다시(새 글은 하루 한 번 06:00에 들어온다)
          out.empty++;
          const retryAt = new Date(Date.now() + EMPTY_RETRY_MS);
          await setStatus(
            job,
            job.attempts < EMPTY_TRIES && kstDate(retryAt) === job.date
              ? { status: 'pending', build_at: retryAt.toISOString(), last_error: '맞는 소식이 없어 다시 시도' }
              : { status: 'empty', last_error: null },
          );
        } else if (r === 'failed') {
          // 이 사람만 실패했다(DB 오류 등): 그날 안이면 5분 뒤 다시, 세 번이면 failed
          out.failed++;
          const msg = errors.get(job.user_id) ?? '만들기 실패';
          const retryAt = new Date(Date.now() + FAILED_RETRY_MS);
          await setStatus(
            job,
            job.attempts < BUILD_TRIES && kstDate(retryAt) === job.date
              ? { status: 'pending', build_at: retryAt.toISOString(), last_error: msg }
              : { status: 'failed', last_error: msg },
          );
        } else {
          out.built++;
          madeNow.push(job);
          // 여기서부터 attempts는 보내기가 잠깐 실패한 횟수
          await setStatus(job, { status: 'ready', built_at: new Date().toISOString(), attempts: 0, last_error: null });
        }
      }
    } catch (e) {
      // 같이 가져간 사람 모두에 걸린 실패(후보를 못 읽음 등). 그새 만든 사람은 다음 실행이 배송 피드를 보고 이어서 알린다
      const msg = String((e as Error).message ?? e).slice(0, 300);
      ctx.log(`만들기 실패: ${msg}`);
      for (const job of group) {
        out.failed++;
        await setStatus(job, { status: job.attempts >= BUILD_TRIES ? 'failed' : 'pending', last_error: msg });
      }
    }
  }
  // 보내기
  const sends = (check(await db.rpc('claim_send_jobs', { p_now: now.toISOString(), p_limit: SEND_BATCH }), 'claim_send_jobs') ?? []) as JobRow[];
  // 알림을 꺼 둔 사람은 보내지 않는다(보낼 때 다시 읽어 직전에 끈 것도 지킨다). 이번에 브리핑을 만든 사람도 같이 읽는다(아래 흐름 모으기)
  // (보낼 사람 200명 + 만든 사람 100명이 한 주소에 다 들어가지 않게 100명씩)
  const pushOn = new Set<string>();
  await inChunks([...new Set([...sends, ...madeNow].map((j) => j.user_id))], 100, async (ids) => {
    const rows = check(await db.from('profiles').select('id').in('id', ids).eq('push_enabled', true), 'profiles push_enabled') as { id: string }[];
    for (const p of rows) pushOn.add(p.id);
  });
  // 알림 시각 전에 그 브리핑을 이미 본 사람은 알리지 않는다(2026-12-08 사용자 '미리 들어와서 오전/오후 브리핑 읽거나 들었으면 알림 안보내도돼')
  const seen = await seenBriefings(sends.filter((j) => pushOn.has(j.user_id) && isPushDay(j.date)));
  // 알림 문구에 쓸 오늘의 흐름을 사람마다 모은다: 지금 보낼 사람과, 이번에 만들고 나중 시각에 보낼 사람(알림 켠 사람만).
  // 받은 알림 목록에 지금 남기는 문구가 그때 가는 푸시와 같게(그때는 저장된 흐름을 읽는다). 못 모으면 첫 소식 제목으로
  const insightJobs = new Map<string, { userId: string; slot: Slot }>();
  for (const j of [...sends.filter((j) => !seen.has(jobKey(j)) && isPushDay(j.date)), ...madeNow]) {
    const slot = (j.slot ?? 'am') as Slot;
    if (pushOn.has(j.user_id)) insightJobs.set(insightKey(j.user_id, slot), { userId: j.user_id, slot });
  }
  const insights = hooks.insightFor
    ? await gatherInsights([...insightJobs.values()], hooks.insightFor, {
        totalMs: Math.max(0, Math.min(INSIGHT_TOTAL_MS, started + INSIGHT_UNTIL_MS - Date.now())),
        perUserMs: INSIGHT_PER_USER_MS,
        concurrency: INSIGHT_CONCURRENCY,
        ...(COMMON_BRIEFING ? { leadMs: INSIGHT_LEAD_MS } : {}),
      })
    : new Map();
  /** 그 브리핑의 알림 문구와 쓴 흐름. 받은 알림 목록에 남길 때 만든 것을 같은 실행의 푸시가 다시 쓴다 */
  const composed = new Map<string, { insight: PushInsight | null; msg: PushMessage | null }>();
  const compose = async (job: JobRow) => {
    const had = composed.get(jobKey(job));
    if (had) return had;
    const slot = (job.slot ?? 'am') as Slot;
    // 기다리는 시간 안에 못 받았어도 보내기 직전에 그사이 저장된 것이 있으면 쓴다(12-03~04 대체 30건 중 10건은 알림 뒤에 다 만들어졌다)
    const insight = insights.get(insightKey(job.user_id, slot)) ?? (await storedPushInsight(job.user_id, job.date, slot));
    const made = { insight, msg: await messageFor(job.user_id, job.date, slot, insight) };
    composed.set(jobKey(job), made);
    return made;
  };
  // 받은 알림 목록(종)에는 브리핑이 열리는 때(07:10·17:10) 새 알림으로 남긴다. 회원이 고른 알림 시각은 푸시만 그때 보낸다
  // (2026-12-08 사용자 '종 알림에는 새알림으로 보내야해, 알림 시간 설정은 푸시만 그 시간에 하는거잖아'). 알림을 꺼 둔 사람·기기가 없는 사람도 남긴다
  for (const job of madeNow) {
    try {
      const { msg } = await compose(job);
      if (msg) await rememberNotification(job.user_id, msg, { once: briefingPushPath(job.date, (job.slot ?? 'am') as Slot) });
    } catch (e) {
      ctx.log(`받은 알림 남기기 실패 ${job.user_id.slice(0, 8)}: ${String((e as Error).message ?? e).slice(0, 160)}`);
    }
  }
  /** 잠깐의 실패: 그날 안이면 잠시 뒤 다시 보낼 차례로, 횟수를 다 쓰면 no_device */
  const retryLater = async (job: JobRow, note: string) => {
    const tries = job.attempts + 1;
    const at = sendRetryAt(tries, new Date(), job.date);
    if (at) {
      out.retried++;
      await setStatus(job, { status: 'ready', notify_at: at.toISOString(), attempts: tries, last_error: `${note} → 다시(${tries}/${SEND_RETRY_MINUTES.length})`.slice(0, 300) });
    } else {
      out.noDevice++;
      await setStatus(job, { status: 'no_device', last_error: `${note}(다시 보내기를 다 씀)`.slice(0, 300) });
    }
  };
  for (const job of sends) {
    if (!pushOn.has(job.user_id)) {
      out.muted++;
      await setStatus(job, { status: 'muted' });
      continue;
    }
    // 토·일·공휴일 브리핑은 푸시를 보내지 않는다(2026-12-13 사용자 '토일 주말에는 경제 뉴스 기사가 거의 안올라와. 토, 일은 푸시알림 보내지마', 2026-12-25 '공휴일 알림도 쉬자').
    // 받은 알림 목록(종)에는 브리핑을 만들 때 이미 남겼다. 알림을 꺼 둔 사람은 위에서 muted(주말에도 '알림 끔' 수가 그대로 읽히게)
    if (!isPushDay(job.date)) {
      out.weekend++;
      await setStatus(job, { status: 'weekend', last_error: null });
      continue;
    }
    if (seen.has(jobKey(job))) {
      out.seen++;
      await setStatus(job, { status: 'seen', last_error: null });
      continue;
    }
    try {
      const { insight, msg } = await compose(job);
      const hook = pushTitle(insight);
      if (!msg) {
        out.failed++;
        await setStatus(job, { status: 'failed', last_error: '보낼 소식이 없음' });
        continue;
      }
      // 받은 알림 목록에는 브리핑을 만들 때 이미 남겼다(아래는 그 전에 만든 줄만)
      const r = await pushToUser(job.user_id, msg, { remember: false });
      if (r.status === 'sent') {
        out.sent++;
        if (hook) out.insightPush++;
        await setStatus(job, { status: 'sent', sent_at: new Date().toISOString(), last_error: null });
        await rememberNotification(job.user_id, msg, { once: briefingPushPath(job.date, (job.slot ?? 'am') as Slot) });
        await db.from('notifications_log').upsert({ user_id: job.user_id, date: job.date, channel: job.slot === 'pm' ? 'push_pm' : 'push' }, { onConflict: 'user_id,date,channel', ignoreDuplicates: true });
      } else if (r.status === 'retry') {
        await retryLater(job, r.note);
      } else if (r.status === 'error') {
        // 다시 해도 같은 실패(APNs 인증 키 없음 등): '기기 없음'에 섞지 않고 'failed'로 남겨 관리자 실패 경보(admin-alerts)에 잡히게 한다.
        // 전엔 'no_device'로 접혀 늘 같은 수준이라 급증 경보에도 안 걸렸다(2026-11-26, iOS 알림 3주 0건)
        out.failed++;
        await setStatus(job, { status: 'failed', last_error: r.note.slice(0, 300) });
      } else {
        // 보낼 수 있는 기기가 없었다(토큰 없음·모두 죽은 토큰)
        out.noDevice++;
        await setStatus(job, { status: 'no_device', last_error: r.note });
      }
    } catch (e) {
      // DB를 못 읽는 등 예상 못 한 실패도 잠깐의 실패로 본다
      await retryLater(job, String((e as Error).message ?? e).slice(0, 160));
    }
  }
  if (builds.length || sends.length || out.expired) ctx.log(JSON.stringify(out));
  return out;
}

/**
 * 1분마다 한 번(/api/cron/deliveries). scheduler_tasks의 deliveries 줄을 잠금으로 써서 겹쳐 돌지 않게 하고 결과를 남긴다.
 * 그 줄은 enabled=false라 서버 스케줄러(ingest·daily)는 가져가지 않는다.
 */
export async function runDeliveryTick(now = new Date(), hooks: DeliveryHooks = {}): Promise<DeliveryResult | 'busy'> {
  const stale = new Date(now.getTime() - TICK_STALE_MS).toISOString();
  const claimed = check(
    await db
      .from('scheduler_tasks')
      .update({ running_since: now.toISOString(), last_started_at: now.toISOString() })
      .eq('name', 'deliveries')
      .or(`running_since.is.null,running_since.lt.${stale}`)
      .select('name'),
    'deliveries claim',
  ) as { name: string }[];
  if (!claimed.length) return 'busy';
  try {
    const out = await runDeliveries(now, hooks);
    await db.from('scheduler_tasks').update({ running_since: null, last_finished_at: new Date().toISOString(), last_status: 'ok', last_error: null, last_stats: out }).eq('name', 'deliveries');
    return out;
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 300);
    // last_status는 'ok' | 'failed'만 된다(전엔 'error'를 써서 기록이 통째로 거절돼 잠금이 5분 동안 안 풀렸다)
    const { error } = await db.from('scheduler_tasks').update({ running_since: null, last_finished_at: new Date().toISOString(), last_status: 'failed', last_error: msg }).eq('name', 'deliveries');
    if (error) console.error('[deliveries] 결과 기록 실패', error.message);
    throw e;
  }
}

/**
 * 지난 며칠에 받은 소식과 같은 소식인지: 묶음 중심 벡터가 이만큼 가깝고(PAST_SAME_COSINE) 제목 낱말도 절반 넘게 겹칠 때만.
 * 시세·급변 제목은 같은 장의 것만 본다(isTwin, 2027-01-02. 이어지는 시장 소식은 두고, 이틀 지나면 어차피 안 준다). 2026-12-04 리뷰: 벡터 0.85만 보니 '젠슨 황 랠리 일단락'과
 * 'S&P 엔비디아 신용등급 검토'처럼 이어지는 증시 소식(63%)을 막고 같은 사건 근사 중복(0.83)은 못 막았다
 */
const PAST_SAME_COSINE = 0.8;
const PAST_SAME_TITLE = 0.5;

/** 띄어쓰기·기호를 뺀 제목의 두 글자 조각 */
const titleGrams = (t: string) => {
  const s = t.replace(/[\s.,…·'"“”‘’\[\]()<>!?-]/g, '');
  const out = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};

/** 짧은 쪽 제목 조각 가운데 다른 제목에도 있는 몫 */
function titleOverlap(a: string, b: string): number {
  const x = titleGrams(a);
  const y = titleGrams(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  if (small.size < 3) return 0;
  let hit = 0;
  for (const g of small) if (big.has(g)) hit++;
  return hit / small.size;
}

function sameAsPast(c: Candidate, past: RecentOf['past'], now: Date): boolean {
  const title = c.title ?? '';
  if (!c.centroid || !title) return false;
  const at = (ageHours: number) => now.getTime() - ageHours * HOUR;
  if (past.some((p) => isTwin({ title, at: at(c.ageHours) }, { title: p.title, at: at(p.ageHours) }, cosine(c.centroid!, p.centroid)))) return true;
  if (isMarketQuote(title) || isMarketShock(title)) return false;
  return past.some((p) => cosine(c.centroid!, p.centroid) >= PAST_SAME_COSINE && titleOverlap(title, p.title) >= PAST_SAME_TITLE);
}

/**
 * 이미 준 소식을 며칠 뒤 다른 언론사가 되풀이한 글인지: 중심 벡터가 묶음 기준(jobs/cluster.ts 0.82)만큼 가까운데 언론사 HEADLINE_OUTLETS곳을 넘지 못했다.
 * 전엔 이런 글이 예전 묶음에 붙어 저절로 빠졌다. 이제 36시간이 지나면 새 묶음이 되므로(lib/assign.ts inSpan) 여기서 거르고, 여러 곳이 함께 다룬 새 전개만 통과시킨다
 */
const RETOLD_COSINE = 0.82;

function retold(c: Candidate, past: { centroid: number[]; title: string }[], outlets: number): boolean {
  const title = c.title ?? '';
  if (!c.centroid || !title || outlets >= HEADLINE_OUTLETS || isMarketQuote(title) || isMarketShock(title)) return false;
  return past.some((p) => cosine(c.centroid!, p.centroid) >= RETOLD_COSINE);
}
/** 같은 소식을 다시 주지 않으려고 견주는 지난 날 수 */
const PAST_DAYS = 3;

/**
 * 사람마다 최근 받은 소식: 오늘 받은 것(오후 배송이면 오전 것, 같은 사건 키)과 지난 PAST_DAYS일 받은 것(중심 벡터).
 * 같은 묶음 id는 loadAudience가 이미 뺀다. 여기는 다른 묶음으로 갈라진 같은 소식을 거른다(2026-12-04)
 */
async function recentlyReceived(userIds: string[], ctx: Ctx): Promise<Map<string, RecentOf>> {
  const out = new Map<string, RecentOf>();
  if (!userIds.length) return out;
  // 읽다 실패하면 거르지 않고 보낸다(배송 전체가 실패하지 않게, 2026-12-04 리뷰)
  try {
    return await readRecent(userIds, ctx, out);
  } catch (e) {
    ctx.log(`최근 받은 소식 읽기 실패(같은 소식 거르기 없이): ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    return new Map();
  }
}

/** 한 사람(공통 브리핑이면 'common')이 최근 받은 소식: 오늘 것(같은 사건 키)과 지난 날 것(중심 벡터·제목) */
type RecentOf = { today: SimilarityKey[]; past: { centroid: number[]; title: string; ageHours: number }[]; /** 오늘·지난 날 전한 소식을 제목·나이와 함께(바뀐 소식을 견줄 때) */ told: EarlierStory[] };

async function readRecent(userIds: string[], ctx: Ctx, out: Map<string, RecentOf>): Promise<Map<string, RecentOf>> {
  const since = addDays(ctx.date, -PAST_DAYS);
  const rows = await selectAll<{ user_id: string; cluster_id: number; topic_id: string; date: string }>((f, t) =>
    db.from('feeds').select('user_id,cluster_id,topic_id,date').in('user_id', userIds).gte('date', since).lte('date', ctx.date).order('user_id').order('date').order('rank').range(f, t),
  );
  return recentFrom(rows, ctx, out);
}

/** 받은 소식 줄(사람·묶음·토픽·날짜)에 중심 벡터와 제목을 붙여 사람마다 나눈다 */
async function recentFrom(rows: { user_id: string; cluster_id: number; topic_id: string; date: string }[], ctx: Ctx, out: Map<string, RecentOf>): Promise<Map<string, RecentOf>> {
  const ids = [...new Set(rows.map((r) => r.cluster_id))];
  const vec = new Map<number, { centroid: number[] | null; ageHours: number }>();
  const titles = new Map<number, string>();
  await inChunks(ids, 100, async (chunk) => {
    const got = check(await db.from('clusters').select('id,centroid,first_seen_at').in('id', chunk), 'recent centroids') as { id: number; centroid: unknown; first_seen_at: string }[];
    for (const r of got) vec.set(r.id, { centroid: fromVector(r.centroid), ageHours: (ctx.now.getTime() - Date.parse(r.first_seen_at)) / HOUR });
    const sums = check(await db.from('summaries').select('cluster_id,title').eq('tier', 'basic').in('cluster_id', chunk), 'recent titles') as { cluster_id: number; title: string }[];
    for (const r of sums) titles.set(r.cluster_id, r.title);
  });
  for (const r of rows) {
    const v = vec.get(r.cluster_id);
    if (!v?.centroid) continue;
    const m = out.get(r.user_id) ?? out.set(r.user_id, { today: [], past: [], told: [] }).get(r.user_id)!;
    if (titles.has(r.cluster_id)) m.told.push({ id: r.cluster_id, title: titles.get(r.cluster_id)!, centroid: v.centroid, ageHours: v.ageHours, told: r.date === ctx.date ? 'today' : 'past' });
    if (r.date === ctx.date) m.today.push({ centroid: v.centroid, topicId: r.topic_id, ageHours: v.ageHours });
    else if (titles.has(r.cluster_id)) m.past.push({ centroid: v.centroid, title: titles.get(r.cluster_id)!, ageHours: v.ageHours });
  }
  return out;
}

/** 저장된 오늘의 흐름에서 알림 문구 재료만(웹 pushInsightFor와 같은 모양). 없거나 읽지 못하면 null */
async function storedPushInsight(userId: string, date: string, slot: Slot): Promise<PushInsight | null> {
  const { data, error } = await db.from('briefing_insights').select('data').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  const own = error ? null : asPushInsight(data?.data);
  if (own || !COMMON_BRIEFING) return own;
  // 공통 브리핑(2026-12-24)이면 이슈 분석이 모두 같다: 그 사람 줄이 아직 없으면(알림을 꺼 둬 미리 만들지 않은 사람의 종 알림) 그 브리핑 공통 분석을 쓴다
  // (2026-12-25 사용자 '푸시 알림 제목이랑 내용이 너무 들쭉날쭉': 알림 끈 사람 종 알림은 첫 소식 제목이라 브리핑마다 두 갈래였다). AI는 부르지 않는다
  const { data: common, error: commonError } = await db
    .from('briefing_insights')
    .select('data')
    .eq('date', date)
    .eq('slot', slot)
    .like('ids', `%${COMMON_INSIGHT_MARK}`)
    .order('created_at', { ascending: true })
    .limit(1);
  return commonError ? null : asPushInsight((common as { data: unknown }[] | null)?.[0]?.data);
}

/** 공통 브리핑의 이슈 분석 표시(웹 lib/server/briefing-insight.ts COMMON_MARK와 같다: briefing_insights.ids 끝) */
const COMMON_INSIGHT_MARK = '|common';

function asPushInsight(raw: unknown): PushInsight | null {
  const made = raw as { headline?: string; lead?: { about?: string }; push?: string; pushNote?: string; flows?: { title?: string; fact?: string }[]; close?: { check?: OddsCheck } } | null | undefined;
  if (!made?.flows?.length || !made.headline) return null;
  const fact = made.flows[0]?.fact;
  const second = made.flows[1];
  return {
    headline: made.headline,
    about: made.lead?.about ?? '',
    ...(made.push ? { hook: made.push } : {}),
    ...(made.pushNote ? { note: made.pushNote } : {}),
    ...(fact ? { fact } : {}),
    ...(second?.title ? { next: { title: second.title, ...(second.fact ? { fact: second.fact } : {}) } } : {}),
    flows: made.flows.map((f) => ({ title: f.title ?? '', ...(f.fact ? { fact: f.fact } : {}) })),
    ...(shownCheck(made.close?.check) ? { check: made.close!.check! } : {}),
  };
}
