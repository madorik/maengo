import { OPENAI_MODELS } from '@maengo/core/ai';
import { fetchUsReleases, withKnownReleases, nextGate, releaseAt } from '@maengo/core/calendar';
import { cleanKeywords, DEEP_KEYWORD_SCHEMA, DEEP_KEYWORD_SYSTEM, keywordPrompt, type OutlookDeep } from '@maengo/core/deep';
import { earningsCorp, prelimText } from '@maengo/core/dart';
import { combinedEvent } from '@maengo/core/expect';
import { addDays, isPushDay, kstDate } from '@maengo/core/kst';
import { openaiChatJson, type OpenAiUsage } from '@maengo/core/openai';
import type { Outlook } from '@maengo/core/outlook';
import { weekStart } from '@maengo/core/report';
import { toldResult } from '@maengo/core/same-story';
import { reportPath } from '@maengo/core/sections';
import { marketPromptLine } from '@maengo/core/markets';
import {
  beforeRelease, cleanResult, cleanWatchResult, eventPushName, fallbackWeekLine, keywordOr, nextResultLook, resultDelivery, RESULT_SCHEMA, RESULT_SYSTEM, resultPrompt, resultPushBody, resultPushMessage, resultScore, resultTargets, titleHits,
  watchKeywordPrompt, watchResultPrompt, WATCH_KEYWORD_SYSTEM, WATCH_RESULT_SCHEMA, WATCH_RESULT_SYSTEM,
  type OutlookResult, type ResultArticle, type ResultWatch,
  cleanWeekLine,
  WEEK_LINE_SCHEMA,
  WEEK_LINE_SYSTEM,
  weekLinePrompt,
} from '@maengo/core/result';
import { check, db, selectAll } from './lib/db';
import { prelimResult } from './lib/dart';
import { env } from './lib/env';
import { extractArticle } from './lib/extract';
import { parseFeed } from './lib/feed';
import { fetchText } from './lib/http';
import { mapLimit } from './lib/limit';
import { marketsFor } from './lib/markets';
import { pushToUser, rememberNotification } from './lib/push';
import { recordOpenAiUsage } from './lib/usage';
import { pressName } from '@maengo/core/title';
import { reviewDue, weekLineIssue } from '@maengo/core/outlook-review';
import { reviewPeriods, reviewResult, type ReviewRun } from './report-review';
import { outlookOf, withExpectPrev } from './reports';

// 결과 바로 알림(2026-12-01 사용자: 결제할 이유 1번 '결과 바로 알림 + 미리 본 시나리오 가운데 무엇이 됐는지'). 규칙은 packages/core/src/result.ts.
// - 서버 스케줄러 작업 report_result(1시간마다, 밤에도. 시각이 정해진 발표는 5·10·15분 뒤에도, 2026-12-26. 처음 10분마다였다가 같은 날 사용자 '1시간에 한 번씩'): 이번 주 딥리서치가 있는 일정 가운데 일정 날(다음 날 18시까지) 결과가 아직 없는 것마다
//   ① 통신사 최신 기사 RSS(바로)와 DB 기사(수집 06·15시)에서 검색어가 든 새 기사를 찾고 ② 처음 보는 기사가 있을 때만 원문을 읽어
//   AI(gpt-6-luna)에게 결과가 사실로 나왔는지, 딥리서치 시나리오 가운데 무엇인지 묻는다 ③ 나왔으면 저장하고 Premium(알림 켠 사람)에게 바로 알린다.
//   Free에겐 남기지 않는다(2026-12-25 사용자 '작은 거 둘 다 고치고': 12-09부터 Free 종에 '결과 나왔다, Premium에서 확인'을 남겼으나 14일 동안 164줄 중 읽은 것 0.
//   2027-01-02부터 Free도 일정 화면과 오늘 화면에서 실제 결과를 그대로 본다. 나오는 순간의 알림만 Premium)
//   결과가 시장 예상과 어땠는지 한마디(call)가 있으면 Premium 제목에('…, 예상보다 높게'), core/expect
// - 같은 기사로 AI를 다시 부르지 않는다(resultWatch.seen). 기사 본문은 메모리에서만 쓴다.
// 2026-12-01 결과 알림 신청(result_follows, 사용자 '실제로 그 뉴스 기사가 수집되면 알림 보내야 해'):
// - 모든 일정이 Premium 모두 자동(끈 사람 active=false는 빼고, 2026-12-25 사용자 '프리미엄 회원 모두에게 자동으로 켜고'. 전엔 딥리서치 일정만 자동이고 나머지는 신청한 사람만).
//   딥리서치가 없는 일정은 그 일정의 '결과에 따라' 갈래를 시나리오로 견준다
// - 오늘의 이슈 분석 '다음에 확인할 것'에 신청한 확인거리(kind 'watch')도 같은 방법으로 결과 기사를 찾아 그 사람에게 보낸다(runWatchFollows)
// - 검색어는 띄어쓰기와 관계없이 찾는다(core/result titleHits·keywordOr, 2026-12-01 '젠슨황청문회'로 기사 0건)

/** 바로 읽는 통신사 RSS(수집 작업과 따로, 출처가 꺼져 있어도). 피드마다 최근 2~19시간치(연합 전체 2.1시간, 2026-12-01 재 봄)라 1시간마다 봐도 놓치지 않는다 */
const LIVE_FEEDS: { url: string; outlet: string }[] = [
  { url: 'https://www.yna.co.kr/rss/news.xml', outlet: '연합뉴스' },
  { url: 'https://www.yna.co.kr/rss/economy.xml', outlet: '연합뉴스' },
  { url: 'https://www.yna.co.kr/rss/international.xml', outlet: '연합뉴스' },
  { url: 'https://www.newsis.com/RSS/economy.xml', outlet: '뉴시스' },
  { url: 'https://www.newsis.com/RSS/politics.xml', outlet: '뉴시스' },
];
/** 한 번에 AI에게 보여 주는 기사 수와 한 건 길이 */
const ARTICLES_MAX = 5;
const ARTICLE_CHARS = 3_000;
/** 기억해 두는 본 기사 주소 수 */
const SEEN_MAX = 60;
/** 일정 하나를 볼 시간(RSS·기사 읽기 + AI 한 번 + 재검토 + 알림). 2026-12-27 재검토를 넣으며 90초 → 130초(scheduler MIN_LEFT_MS.report_result와 같이) */
const TARGET_MS = 130_000;
/** 결과 재검토를 기다리는 시간(두 번까지 합쳐서): 알림이 이만큼 늦어질 수 있다. 못 끝나면 규칙만 넘은 결과를 알리고 다음 실행이 다시 본다 */
const RESULT_REVIEW_MS = 60_000;
/** AI 재검토를 다시 하는 결과는 찾은 지 이만큼까지만 */
const RESULT_REVIEW_AGE_MS = 48 * 3600_000;

const kstHour = (now: Date) => (now.getUTCHours() + 9) % 24;

/**
 * 결과 알림을 보내지 않는 밤(한국 0시~07:30). 2026-12-26 리포트 점검 전엔 22:30부터라 밤 10:30 미국 지표 결과 일곱 중 다섯이 다음 날 07:30에 갔다
 * → 자정 전에 찾은 결과는 바로 보낸다. 0시~06:30에 찾은 일정 결과(FOMC 등)는 종에만 남기고 07:10 출근길 브리핑이 전한다(따로 아침 알림 없음),
 * 06:30 뒤에 찾은 것과 확인거리 결과는 07:30 뒤 첫 실행이 보낸다(core/result resultDelivery)
 */
export const quietHours = (now: Date): boolean => resultDelivery(now) !== 'push';
/** 묶은 지표(GDP·PCE)는 발표 뒤 이만큼까지 갈래가 가리키는 지표의 결과를 기다린다 */
const SPLIT_WAIT_MS = 3 * 3600_000;
/** 밤에 찾아 미뤄 둔 결과를 이만큼 지난 것까지만 아침에 보낸다(그보다 오래면 늦은 소식이라 보내지 않는다) */
const DEFERRED_MAX_MS = 14 * 3600_000;
/** 확인거리 결과를 한 번에 찾아보는 수 */
const WATCH_RUN_MAX = 60;
/** 알림 유효 시간: 결과 알림은 12시간 안에 못 전하면 버린다 */
const RESULT_TTL_S = 12 * 3600;
/** 같은 결과를 이만큼 안에 이미 알렸으면 다시 보내지 않는다 */
const RESULT_SAME_MS = 24 * 3600_000;

/**
 * 사람마다 최근 하루 받은 결과 알림 제목(받은 알림 목록, 푸시를 꺼 둔 사람의 목록 줄까지).
 * 2026-12-10 사용자 '유사도가 엄청 높은(이번 금리결정) 결정 알림을 여러개 걸어놨더라도 하나만 보내지게': 그날 07:30 한 사람에게
 * 같은 연준 금리 결정이 리포트 일정 'FOMC'와 확인거리 셋('다음 주 미 연준 금리 결정'·'12월 9일 연준 기준금리 발표'·…)으로 네 번 울렸다.
 * 이름이 달라도 같은 일정이면(core/same-story) 먼저 간 하나만 둔다. 읽지 못하면 막지 않는다(빈 목록)
 */
async function recentResultTitles(userIds: string[], now: Date): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!userIds.length) return out;
  const since = new Date(now.getTime() - RESULT_SAME_MS).toISOString();
  for (let i = 0; i < userIds.length; i += 100) {
    const { data, error } = await db.from('notifications').select('user_id,title').in('user_id', userIds.slice(i, i + 100)).like('path', '%from=result%').gte('created_at', since);
    if (error) {
      console.warn(`[report_result] 최근 결과 알림 읽기 실패: ${error.message.slice(0, 120)}`);
      return out;
    }
    for (const r of (data ?? []) as { user_id: string; title: string }[]) out.set(r.user_id, [...(out.get(r.user_id) ?? []), r.title]);
  }
  return out;
}

/** 이 이름의 결과를 최근에 이미 알렸는지 */
const toldAlready = (told: Map<string, string[]>, userId: string, name: string) => (told.get(userId) ?? []).some((t) => toldResult(t, name));

async function ask<T>(req: { system: string; user: string; schema: object; name: string; timeoutMs: number }, onUsage: (u: OpenAiUsage) => void): Promise<T> {
  if (!env.openaiKey) throw new Error('OpenAI 키 없음');
  return openaiChatJson<T>({ apiKey: env.openaiKey, model: OPENAI_MODELS.report, kind: 'report', ...req, onUsage });
}

type Candidate = { url: string; title: string; outlet: string; at: string };

/**
 * 검색어가 제목에 든 새 기사: 통신사 RSS(지금) + DB(수집된 것). since 뒤 기사만, 결과를 알리는 제목·최근 차례.
 * primary(딥리서치 검색어)가 든 기사를 먼저 둔다: 결과용으로 더한 말(extra)만 든 기사가 앞서 결과 기사를 밀어내지 않게(2026-12-09 예산안 시험)
 */
async function candidates(keywords: readonly string[], since: Date, primary: readonly string[] = keywords): Promise<Candidate[]> {
  const hit = (title: string) => titleHits(title, keywords);
  const out = new Map<string, Candidate>();
  const live = await mapLimit(LIVE_FEEDS, 5, async (f) => {
    try {
      return parseFeed(await fetchText(f.url, { timeoutMs: 10_000, attempts: 2 }), 'ko').map((e) => ({ e, outlet: f.outlet }));
    } catch (e) {
      console.warn(`[report_result] RSS 실패 ${f.url}: ${String((e as Error).message ?? e).slice(0, 80)}`);
      return [];
    }
  });
  for (const { e, outlet } of live.flat()) {
    if (!e.publishedAt || e.publishedAt < since || !hit(e.title)) continue;
    out.set(e.url, { url: e.url, title: e.title, outlet, at: e.publishedAt.toISOString() });
  }
  for (const kw of keywords) {
    const cond = keywordOr(kw);
    if (!cond) continue;
    const { data, error } = await db
      .from('items')
      .select('title,canonical_url,published_at,fetched_at,source:sources(name)')
      .eq('kind', 'article')
      .or(cond)
      .gte('fetched_at', since.toISOString())
      .order('fetched_at', { ascending: false })
      .limit(40);
    if (error) {
      console.warn(`[report_result] 기사 찾기 실패 '${kw}': ${error.message.slice(0, 100)}`);
      continue;
    }
    for (const r of data as unknown as { title: string; canonical_url: string; published_at: string | null; fetched_at: string; source: { name: string } | null }[]) {
      const at = r.published_at ?? r.fetched_at;
      if (Date.parse(at) < since.getTime() || out.has(r.canonical_url)) continue;
      out.set(r.canonical_url, { url: r.canonical_url, title: r.title, outlet: pressName(r.source?.name ?? '') || '기사', at });
    }
  }
  const first = (title: string) => (titleHits(title, primary) ? 1 : 0);
  return [...out.values()].sort((a, b) => first(b.title) - first(a.title) || resultScore(b.title) - resultScore(a.title) || b.at.localeCompare(a.at));
}

export interface ResultTrace {
  keywords?: string[];
  candidates?: Candidate[];
  prompt?: string;
  raw?: unknown;
  /** 재검토 전 결과 */
  draft?: OutlookResult;
  usage: OpenAiUsage[];
}

/**
 * 일정 하나(Outlook.events[k])의 결과를 찾는다(저장·알림 없이, 시험할 때도 이것만 부른다). 결과가 아직이면 result null.
 * watch는 이번에 본 기사까지 더한 새 기록. record=false면 사용량을 DB에 남기지 않는다.
 * 찾은 결과는 알리기 전에 재검토한다(2026-12-27, core/outlook-review): 아직 결과가 아니거나 결과 한 줄을 바로잡을 수 없으면 null이고, 까닭을 watch.blocked에 적는다(새 기사가 나오면 다시 찾는다)
 */
export async function findResult(
  outlook: Outlook,
  k: number,
  now = new Date(),
  opts: { record?: boolean; trace?: ResultTrace; review?: ReviewRun } = {},
): Promise<{ result: OutlookResult | null; watch: ResultWatch }> {
  const e = outlook.events[k];
  if (!e) throw new Error(`일정 ${k} 없음`);
  // 딥리서치가 없으면(신청으로 찾는 일정) 리포트의 '결과에 따라' 갈래와 볼 숫자로 견준다
  const deep: Pick<OutlookDeep, 'scenarios' | 'checks' | 'keywords'> = (outlook.deep?.[String(k)] as OutlookDeep | undefined) ?? {
    scenarios: e.paths ?? [],
    checks: e.watch ? [{ what: e.watch.label, now: e.watch.value, why: '' }] : [],
  };
  const logs: Promise<void>[] = [];
  const onUsage = (u: OpenAiUsage) => {
    opts.trace?.usage.push(u);
    if (opts.record !== false) logs.push(recordOpenAiUsage(u));
  };
  try {
    const old = outlook.resultWatch?.[String(k)];
    let keywords = deep.keywords?.length ? deep.keywords : (old?.keywords ?? []);
    if (!keywords.length) {
      keywords = cleanKeywords(await ask({ system: DEEP_KEYWORD_SYSTEM, user: keywordPrompt(e), schema: DEEP_KEYWORD_SCHEMA, name: 'deep_keywords', timeoutMs: 20_000 }, onUsage));
    }
    // 결과 기사 제목에 나올 말을 더한다(일정마다 한 번, 2026-12-09: 딥리서치 검색어 '고용보고서'·'비농업고용'으로는 12-04 미국 고용 결과 기사
    // '美 11월 고용 예상 밖 6천명 감소'를 못 찾아 결과 알림이 나가지 않았다). 못 부르면 빈 목록으로 두고 다음 실행에서 다시 부른다.
    // 제목의 관점('코스피 5,000선 회복 가를 숫자')은 주지 않는다: '코스피'가 검색어가 되어 그날 증시 기사가 결과 후보를 다 채웠다(같은 날 시험)
    let extra = old?.extra;
    if (!extra) {
      extra = cleanKeywords(
        await ask({ system: WATCH_KEYWORD_SYSTEM, user: watchKeywordPrompt(eventPushName(e), e.date), schema: DEEP_KEYWORD_SCHEMA, name: 'result_keywords', timeoutMs: 20_000 }, onUsage).catch(
          () => null,
        ),
      );
    }
    const words = [...new Set([...keywords, ...extra])];
    if (opts.trace) opts.trace.keywords = words;
    const seen = new Set(old?.seen ?? []);
    const watch = (urls: string[]): ResultWatch => ({
      keywords,
      ...(extra.length ? { extra } : {}),
      seen: [...new Set([...urls, ...seen])].slice(0, SEEN_MAX),
      checkedAt: now.toISOString(),
    });
    if (!words.length) return { result: null, watch: watch([]) };

    // 일정 날 0시(KST)부터 나온 기사. 결과는 그날 이후에 나온다
    const since = new Date(`${e.date}T00:00:00+09:00`);
    const found = (await candidates(words, since, keywords)).slice(0, 12);
    if (opts.trace) opts.trace.candidates = found;
    const fresh = found.filter((c) => !seen.has(c.url));
    // 처음 보는 기사가 없거나, 결과를 알리는 제목이 하나도 없으면 AI를 부르지 않는다
    // 큰 기업 실적이면 회사가 전자공시에 낸 숫자를 첫 근거로(2026-12-26). 처음 보는 공시면 기사가 없어도 묻는다
    const corp = earningsCorp(e.title);
    const filing = corp && (await prelimResult(env.dartKey, corp, e.date, addDays(e.date, 1)));
    const newFiling = !!filing && !seen.has(filing.url);
    if (!newFiling && (!fresh.length || !found.some((c) => resultScore(c.title) > 0))) return { result: null, watch: watch(fresh.map((c) => c.url)) };

    const read = await mapLimit(found.slice(0, ARTICLES_MAX + 2), 4, async (c) => ({ c, text: (await extractArticle(c.url, 6000)).slice(0, ARTICLE_CHARS) }));
    const own = corp && filing ? [{ outlet: '전자공시', title: `${corp.name} ${filing.prelim.period} 잠정실적 발표`, url: filing.url, at: now.toISOString(), text: prelimText(corp.name, filing.prelim) }] : [];
    const articles: ResultArticle[] = [...own, ...read.filter((x) => x.text.length >= 200).map(({ c, text }) => ({ outlet: c.outlet, title: c.title, url: c.url, at: c.at, text }))]
      .slice(0, ARTICLES_MAX)
      .map((a, i) => ({ ref: `N${i + 1}`, ...a }));
    if (!articles.length) return { result: null, watch: watch(fresh.map((c) => c.url)) };
    // 화면 '수치로 보면'의 숫자: 결과로 바뀐 것을 돌려받는다(2026-12-26: 금리를 올린 뒤에도 '한미 금리 차 2.50~2.75%p'가 그대로였다)
    const figures = shownFigures(e, outlook.deep?.[String(k)] as OutlookDeep | undefined);
    const combined = combinedEvent(e.title);
    const splitBy = combined && now.getTime() < (releaseAt(e)?.getTime() ?? 0) + SPLIT_WAIT_MS;
    const prompt = resultPrompt(e, deep, articles, now.toISOString(), { figures, splitBy });
    if (opts.trace) opts.trace.prompt = prompt;
    const raw = await ask({ system: RESULT_SYSTEM, user: prompt, schema: RESULT_SCHEMA, name: 'week_result', timeoutMs: 60_000 }, onUsage);
    if (opts.trace) opts.trace.raw = raw;
    const cleaned = cleanResult(raw, { source: prompt, articles, scenarios: deep.scenarios.length, model: OPENAI_MODELS.report, at: now.toISOString(), expect: e.expect, expectPrev: e.expectPrev, combined, figures, title: e.title });
    // 일정에 예상이 없어 결과 기사에서 예상을 찾았으면 그 직전 값도(미국 지표면 FRED, 일정 하루 전 시점 값, 2026-12-24)
    const [fred] = cleaned?.expected && !e.expect ? await withExpectPrev([{ title: e.title, date: e.date, expect: cleaned.expected, expectPrev: cleaned.expectedPrev }], kstDate(now)) : [];
    let result = cleaned;
    if (cleaned && fred) {
      const { expected: _x, expectedPrev: _p, ...bare } = cleaned;
      // 기준 모르는 숫자 하나면 예상째 뺀다(withExpectPrev가 expect를 지웠다)
      result = fred.expect ? { ...bare, expected: fred.expect, ...(fred.expectPrev ? { expectedPrev: fred.expectPrev } : {}) } : bare;
    }
    if (result) {
      if (opts.trace) opts.trace.draft = result;
      const checked = await reviewResult(result, { source: prompt, event: e, scenarios: deep.scenarios }, { until: Date.now() + RESULT_REVIEW_MS, callMs: 40_000, record: opts.record, ...opts.review });
      if (!checked.value) {
        console.warn(`[report_result] 재검토가 결과를 막음 '${e.title.slice(0, 24)}': ${result.headline} (${checked.blocked?.problem})`);
        return { result: null, watch: { ...watch([...own, ...found].map((c) => c.url)), blocked: checked.blocked } };
      }
      result = checked.value;
    }
    // 묶은 일정에서 아직 다른 지표뿐이라 비었으면 본 기사를 남기지 않는다(기다림이 끝난 뒤 새 기사가 없어도 다시 묻게)
    return { result, watch: watch(splitBy && !result ? [] : [...own, ...found].map((c) => c.url)) };
  } finally {
    await Promise.all(logs);
  }
}

/** 화면에 보이는 숫자(볼 숫자 + 딥리서치 숫자), 이름이 같으면 한 번 */
function shownFigures(e: Outlook['events'][number], deep: OutlookDeep | undefined): { label: string; value: string }[] {
  const all = [...(e.watch ? [e.watch] : []), ...(deep?.figures ?? [])];
  return all.filter((f, i) => all.findIndex((x) => x.label === f.label) === i).map((f) => ({ label: f.label, value: f.value })).slice(0, 7);
}

/**
 * 일정 결과 알림을 보내고 보낸 수를 결과에 적는다. 모든 일정이 Premium 모두(끈 사람 빼고). 보낸 수.
 * 2026-12-25 사용자 '프리미엄 회원 모두에게 자동으로 켜고': 전엔 딥리서치 일정만 자동이고 나머지는 신청한 Premium만이라, 결과를 찾은 '코스닥 4곳 상장'이 0명에게 갔다
 * (리포트 일정이 증시 주요 이벤트만 남게 된 같은 날, core/calendar MARKET_EVENT).
 * 알림을 꺼 둔 Premium은 푸시 없이 받은 알림 목록(종)에만 남긴다(2026-12-08 사용자 '푸시 꺼둬도 종 알림 쌓게해주자. 그래야 뭐가 들어왔었는지 알수있지')
 */
async function pushEventResult(
  start: string,
  outlook: Outlook,
  k: number,
  result: OutlookResult,
  f: { on: Set<string>; off: Set<string> } | undefined,
  watch: ResultWatch,
  now: Date,
  /** 푸시 없이 종에만(0시~06:30에 찾은 결과, 출근길 브리핑이 전한다) */
  bellOnly = false,
): Promise<number> {
  const e = outlook.events[k]!;
  // 제목은 결과가 든 줄('미국 생산자물가 0.1% 하락, 예상대로', 'FOMC 의사록, 거의 전원이 추가 인상 지지'), 본문은 뜻 한 줄(2026-12-25 점검, 2027-01-02 core/result resultTitle).
  // 결과를 제목에 담지 못하면 예전처럼 제목 '{이름}, {한마디}', 본문은 숫자가 든 결과 한 줄
  const { title, body } = resultPushMessage(eventPushName(e), result);
  const hasDeep = !!outlook.deep?.[String(k)];
  const members = (await premiumMembers(now)).filter((m) => !f?.off.has(m.id));
  const users = members.filter((m) => m.push);
  const path = hasDeep ? `/report/deep?d=${start}&e=${k}&from=result` : `${reportPath(start)}&from=result`;
  // 서로 다른 결과라 합치지 않는다(collapse 없음, 안드로이드는 서로 다른 열쇠 4개까지만 보장, 2026-12-04 리뷰)
  const msg = { title, body, path, ttlSeconds: RESULT_TTL_S };
  // 같은 결과를 확인거리 알림으로 이미 받은 사람은 건너뛴다(목록에도 남기지 않는다)
  const told = await recentResultTitles(members.map((m) => m.id), now);
  const same = members.filter((m) => toldAlready(told, m.id, eventPushName(e))).length;
  let sent = 0;
  // 토·일·공휴일에는 푸시 없이 종에만(2026-12-13 사용자 '토, 일은 푸시알림 보내지마', 12-25 '공휴일 알림도 쉬자'. 금요일 밤 미국 지표 결과가 토요일 아침에 나와도)
  const weekend = bellOnly || !isPushDay(kstDate(new Date()));
  await mapLimit(members, 5, async (m) => {
    if (toldAlready(told, m.id, eventPushName(e))) return;
    if (!m.push || weekend) return rememberNotification(m.id, msg);
    const r = await pushToUser(m.id, msg).catch(() => null);
    if (r?.status === 'sent') sent++;
  });
  const { deferred: _deferred, ...plain } = result;
  await saveResult(start, k, { watch, result: { ...plain, pushed: { count: sent, at: new Date().toISOString() } } });
  console.log(`[report_result] ${start} 일정 ${k} 결과: ${result.headline}${result.call ? ` [${result.call}]` : ''} (알림 ${sent}/${users.length}${bellOnly ? '·새벽이라 종에만' : weekend ? '·쉬는 날이라 종에만' : ''}, 목록만 ${members.length - users.length}, 이미 받음 ${same})`);
  return sent;
}

/** 그 주 정리에 결과와 찾아본 기록을 적는다(다른 칸은 그대로) */
async function saveResult(start: string, k: number, patch: { result?: OutlookResult; watch: ResultWatch }): Promise<void> {
  const o = await outlookOf(start);
  if (!o) return;
  const key = String(k);
  const data: Outlook = {
    ...o,
    resultWatch: { ...(o.resultWatch ?? {}), [key]: patch.watch },
    ...(patch.result ? { results: { ...(o.results ?? {}), [key]: patch.result } } : {}),
  };
  check(await db.from('report_outlooks').update({ data }).eq('start_date', start), 'report_outlooks result');
}

/**
 * 이번 주 한 줄 고쳐 쓰기(2026-12-04 품질 점검): 결과가 새로 나왔거나 오늘 아직 안 봤으면(06시 뒤 하루 한 번) 지금까지의 결과와 시장 숫자(ECOS)로
 * 맨 위 한 줄을 다시 쓴다. 처음 한 줄은 headlineFirst에 남긴다. 저장 직전에 다시 읽어 다른 칸(결과·딥리서치)을 덮지 않는다. 고쳤으면 true
 */
async function refreshWeekLine(start: string, now: Date): Promise<boolean> {
  const o = await outlookOf(start);
  if (!o) return false;
  const markets = await marketsFor(addDays(start, -7), start, addDays(start, 6)).catch(() => []);
  const lines = markets.map((m) => marketPromptLine(m, start)).filter((x): x is string => !!x);
  const today = kstDate(now);
  // 남은 승부처: 이번 주 남은 일정, 없으면 다음 주 큰 발표(2026-12-26 리포트 점검 → 사용자 '위에 고칠것 모두 작업해서')
  const releases = env.fredKey ? await fetchUsReleases(env.fredKey, start, 14).catch(() => withKnownReleases([], start, 14)) : withKnownReleases([], start, 14);
  const gate = nextGate(start, o.events, (k) => !!o.results?.[String(k)], releases, today, { keyFirst: true });
  const prompt = weekLinePrompt(o, lines, now.toISOString(), gate);
  const raw = await ask({ system: WEEK_LINE_SYSTEM, user: prompt, schema: WEEK_LINE_SCHEMA, name: 'week_line', timeoutMs: 30_000 }, (u) => void recordOpenAiUsage(u));
  // 규칙만 본다(2026-12-27): '예상대로'가 나온 결과와 다르거나 지수 등락이 틀리면 코드가 짓는 한 줄로
  const line = cleanWeekLine(raw, prompt, gate);
  const wrong = line ? weekLineIssue(line, o, await reviewPeriods(o, today)) : null;
  if (wrong) console.warn(`[report_result] ${start} 한 줄 버림: ${line} (${wrong})`);
  const headline = (wrong ? null : line) ?? fallbackWeekLine(o, gate, today);
  const fresh = await outlookOf(start);
  if (!fresh) return false;
  const changed = !!headline && headline !== fresh.headline;
  const data = { ...fresh, headlineAt: today, ...(changed ? { headline: headline!, headlineFirst: fresh.headlineFirst ?? fresh.headline } : {}) };
  check(await db.from('report_outlooks').update({ data }).eq('start_date', start), 'report_outlooks headline');
  if (changed) console.log(`[report_result] ${start} 한 줄 고침: ${fresh.headline} → ${headline}`);
  return changed;
}

/**
 * 저장한 결과의 AI 재검토를 다시(찾을 때 시간이 모자랐거나 AI가 실패했을 때). 근거 기사를 다시 읽어 견주고 화면 글만 고친다(알림은 다시 보내지 않는다).
 * 이미 알린 결과라 한 줄이 틀렸다고 나와도 지우지 않고, 못 고친 곳으로 남겨 관리자 종에 띄운다
 */
async function retryResultReview(outlook: Outlook, k: number, r: OutlookResult, until: number): Promise<void> {
  const e = outlook.events[k]!;
  const old = r.review!;
  const deep = outlook.deep?.[String(k)] as OutlookDeep | undefined;
  const scenarios = deep?.scenarios ?? e.paths ?? [];
  const read = await mapLimit(r.sources, 3, async (s) => ({ s, text: (await extractArticle(s.url, 6000).catch(() => '')).slice(0, ARTICLE_CHARS) }));
  const articles: ResultArticle[] = read.filter((x) => x.text.length >= 200).map(({ s, text }, i) => ({ ref: `N${i + 1}`, ...s, at: r.at, text }));
  let next: OutlookResult;
  if (!articles.length) next = { ...r, review: { ...old, at: new Date().toISOString(), error: '근거 기사를 다시 읽지 못함', tries: (old.tries ?? 0) + 1 } };
  else {
    const prompt = resultPrompt(e, { scenarios, checks: deep?.checks ?? [] }, articles, r.at, { figures: r.figures?.map((f) => ({ label: f.from, value: f.was })) });
    const got = await reviewResult(r, { source: prompt, event: e, scenarios }, { until, tries: old.tries });
    const notes = [...old.notes, ...got.review.notes.map((n) => (got.value || n.key !== 'headline' ? n : { ...n, action: 'kept' as const }))];
    next = { ...(got.value ?? r), review: { ...got.review, notes } };
  }
  const fresh = await outlookOf(outlook.start);
  const now = fresh?.results?.[String(k)] as OutlookResult | undefined;
  if (!fresh || !now) return;
  // 그사이 알림을 보냈으면 그 기록은 그대로
  const { pushed: _p, deferred: _d, ...text } = next;
  const data: Outlook = { ...fresh, results: { ...fresh.results, [String(k)]: { ...text, ...(now.pushed ? { pushed: now.pushed } : {}), ...(now.deferred ? { deferred: true } : {}) } } };
  check(await db.from('report_outlooks').update({ data }).eq('start_date', outlook.start), 'report_outlooks result review');
}

/** 그 주 일정 결과 알림 신청: 일정 차례마다 켠 사람·끈 사람 */
async function eventFollows(start: string): Promise<Map<number, { on: Set<string>; off: Set<string> }>> {
  const rows = await selectAll<{ user_id: string; event_idx: number; active: boolean }>((f, t) =>
    db.from('result_follows').select('user_id,event_idx,active').eq('kind', 'event').eq('start_date', start).order('id').range(f, t),
  );
  const out = new Map<number, { on: Set<string>; off: Set<string> }>();
  for (const r of rows) {
    const m = out.get(r.event_idx) ?? out.set(r.event_idx, { on: new Set(), off: new Set() }).get(r.event_idx)!;
    (r.active ? m.on : m.off).add(r.user_id);
  }
  return out;
}

/** Premium(체험 포함, 기한 안) 회원과 알림을 켰는지 */
async function premiumMembers(now: Date): Promise<{ id: string; push: boolean }[]> {
  const rows = await selectAll<{ id: string; premium_until: string | null; push_enabled: boolean }>((f, t) =>
    db.from('profiles').select('id,premium_until,push_enabled').eq('plan', 'plus').order('id').range(f, t),
  );
  return rows.filter((r) => !r.premium_until || Date.parse(r.premium_until) > now.getTime()).map((r) => ({ id: r.id, push: !!r.push_enabled }));
}

/**
 * 서버 스케줄러 작업 report_result(1시간마다, 밤에도). 이번 주(그리고 월요일 새벽엔 지난주 일요일 일정) 딥리서치 일정의 결과를 찾아,
 * 나오면 저장하고 Premium(알림 켠 사람)에게 바로 알린다. 시간이 모자라면 unfinished로 다음 실행(5분 뒤)이 잇는다
 */
export async function runReportResults(now = new Date(), deadline = now.getTime() + 240_000): Promise<{ stats: Record<string, number>; unfinished: boolean; nextRunAt?: Date }> {
  const stats = { targets: 0, checked: 0, found: 0, pushed: 0, failed: 0, lines: 0 };
  const today = kstDate(now);
  const yesterday = addDays(today, -1);
  const hour = kstHour(now);
  // 일정이 든 주(월요일 시작). 월요일엔 어제(일요일) 일정이 지난주 정리에 있어 그 주도 본다
  const starts = [...new Set([weekStart(today), weekStart(yesterday)])];
  let unfinished = false;
  // 결과가 아직인 일정(발표 직후에 다시 찾아볼 때를 정한다)
  const waiting: Outlook['events'] = [];
  for (const start of starts) {
    const outlook = await outlookOf(start);
    if (!outlook) continue;
    const follows = await eventFollows(start);
    const followed = new Set([...follows].filter(([, m]) => m.on.size > 0).map(([k]) => k));
    const todo = resultTargets(outlook.events, outlook, today, hour, yesterday, followed).filter((k) => {
      if (!beforeRelease(outlook.events[k]!, now)) return true;
      waiting.push(outlook.events[k]!);
      return false;
    });
    stats.targets += todo.length;
    let foundHere = false;
    for (const k of todo) {
      if (deadline - Date.now() < TARGET_MS) {
        unfinished = true;
        break;
      }
      try {
        const { result, watch } = await findResult(outlook, k, new Date());
        stats.checked++;
        // 알림을 마칠 때까지 '아직 안 보냄'(deferred)으로 둔다: 저장한 뒤 알림이 실패하면 결과가 이미 있어 다시 찾지도, 보내지도 않았다(2027-01-02 점검).
        // pushEventResult가 끝나면 지워지고, 실패하면 아래 '미뤄 둔 결과' 차례가 다시 보낸다(이미 받은 사람은 종 목록으로 알아보고 건너뛴다)
        await saveResult(start, k, { watch, ...(result ? { result: { ...result, deferred: true } } : {}) });
        if (!result) {
          waiting.push(outlook.events[k]!);
          continue;
        }
        stats.found++;
        foundHere = true;
        const how = resultDelivery(new Date());
        if (how === 'later') {
          // 미뤘다는 표시(deferred)는 위에서 남겼다(찾은 때(at)로 추정하면 22:30 직전에 찾기 시작한 결과가 낮으로 보여 영영 안 갔다, 2026-12-04 리뷰. 지금은 06:30~07:30만)
          console.log(`[report_result] ${start} 일정 ${k} 결과: ${result.headline} (밤이라 알림은 07:30 뒤에)`);
          continue;
        }
        stats.pushed += await pushEventResult(start, outlook, k, result, follows.get(k), watch, now, how === 'bell');
      } catch (e) {
        stats.failed++;
        console.error(`[report_result] ${start} 일정 ${k} 실패: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      }
    }
    // AI 재검토를 못 한 결과를 다시(찾기·알림을 먼저 하고 남은 시간에)
    const latest = todo.length ? ((await outlookOf(start)) ?? outlook) : outlook;
    for (const [key, r] of Object.entries(latest.results ?? {}) as [string, OutlookResult][]) {
      if (!reviewDue(r.review) || now.getTime() - Date.parse(r.at) > RESULT_REVIEW_AGE_MS || !latest.events[Number(key)] || deadline - Date.now() < RESULT_REVIEW_MS) continue;
      // 방금 이번 실행에서 못 한 것은 다음 실행에
      if (Date.now() - Date.parse(r.review!.at) < 4 * 60_000) continue;
      await retryResultReview(latest, Number(key), r, deadline).catch((e: unknown) => console.error(`[report_result] ${start} 일정 ${key} 재검토 실패: ${String((e as Error)?.message ?? e).slice(0, 160)}`));
    }
    // 밤에 찾아 미뤄 둔 결과와 알림이 실패한 결과(pushed 없음)를 보낸다. 새벽에 찾은 것은 그때처럼 종에만(출근길 브리핑이 전했다)
    if (!quietHours(new Date())) {
      const fresh = (await outlookOf(start)) ?? outlook;
      for (const [key, r] of Object.entries(fresh.results ?? {})) {
        // 표시가 있는 것만(손으로 고친 결과처럼 표시가 없는 결과는 보내지 않는다)
        if (r.pushed || !r.deferred || Date.now() - Date.parse(r.at) > DEFERRED_MAX_MS) continue;
        try {
          stats.pushed += await pushEventResult(start, fresh, Number(key), r, follows.get(Number(key)), fresh.resultWatch?.[key] ?? { keywords: [], seen: [], checkedAt: new Date().toISOString() }, now, resultDelivery(new Date(r.at)) === 'bell');
        } catch (e) {
          stats.failed++;
          console.error(`[report_result] ${start} 일정 ${key} 미룬 알림 실패: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
        }
      }
    }
    // 이번 주(지금 보는 주) 한 줄: 결과가 새로 나왔거나 오늘 06시 뒤 아직 안 봤으면 한 번
    if (start === weekStart(today) && (foundHere || (hour >= 6 && outlook.headlineAt !== today)) && deadline - Date.now() > 40_000) {
      try {
        if (await refreshWeekLine(start, now)) stats.lines++;
      } catch (e) {
        console.error(`[report_result] ${start} 한 줄 고치기 실패: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      }
    }
  }
  if (!unfinished) {
    const w = await runWatchFollows(now, deadline);
    Object.assign(stats, w.stats);
    unfinished = w.unfinished;
  }
  if (stats.targets || (stats as Record<string, number>).watchTargets) console.log('[report_result]', JSON.stringify({ ...stats, unfinished }));
  // 발표 시각이 다가오면 한 시간을 기다리지 않고 발표 5·10·15분 뒤에 다시(스케줄러가 5분마다 차례를 본다)
  const next = nextResultLook(waiting, new Date());
  return { stats, unfinished, ...(next ? { nextRunAt: next } : {}) };
}

/**
 * 확인거리 결과 알림 한 번(그 사람에게). 보냈으면 true. 보낸 때를 적는다.
 * 같은 결과를 하루 안에 이미 알렸으면(리포트 일정 결과나 말만 다른 확인거리, 2026-12-10) 보내지 않고 보낸 것으로 적는다(결과는 화면에서 그대로 보인다).
 * 알림을 끈 사람(push false)은 종에만 남긴다(종은 푸시를 꺼도 쌓는다, 2026-12-08)
 */
async function pushWatchResult(id: number, userId: string, text: string, result: Parameters<typeof resultPushBody>[0], push: boolean): Promise<boolean> {
  const now = new Date();
  if (toldAlready(await recentResultTitles([userId], now), userId, text)) {
    await db.from('result_follows').update({ pushed_at: now.toISOString() }).eq('id', id);
    console.log(`[report_result] 확인거리 #${id} 결과 알림 건너뜀(같은 결과를 이미 알림)`);
    return false;
  }
  const msg = { ...resultPushMessage(text, result), path: `/today?follow=${id}&from=result`, ttlSeconds: RESULT_TTL_S };
  // 토·일·공휴일에는 푸시 없이 종에만(2026-12-13 사용자 '토, 일은 푸시알림 보내지마', 12-25 '공휴일 알림도 쉬자')
  if (!push || !isPushDay(kstDate(now))) {
    await rememberNotification(userId, msg);
    await db.from('result_follows').update({ pushed_at: now.toISOString() }).eq('id', id);
    console.log(`[report_result] 확인거리 #${id} 결과 알림: ${push ? '쉬는 날이라' : '알림을 꺼 둬'} 종에만`);
    return false;
  }
  const sent = await pushToUser(userId, msg).catch(() => null);
  await db.from('result_follows').update({ pushed_at: new Date().toISOString() }).eq('id', id);
  console.log(`[report_result] 확인거리 #${id} 결과 알림 ${sent?.status ?? '실패'}`);
  return sent?.status === 'sent';
}

type WatchRow = {
  id: number;
  user_id: string;
  text: string;
  due: string | null;
  insight_date: string;
  since_at: string;
  until_at: string;
  keywords: string[] | null;
  seen: string[];
};

/**
 * 확인거리 결과 알림(오늘의 이슈 분석 '다음에 확인할 것' 신청, result_follows kind 'watch'): 찾을 때(since_at~until_at)인 것마다
 * 일정 결과와 같은 방법으로 새 기사를 찾고, 결과가 나왔으면 적고 그 사람(Premium)에게 바로 보낸다. 알림을 꺼 뒀으면 종에만
 */
export async function runWatchFollows(now = new Date(), deadline = now.getTime() + 240_000): Promise<{ stats: Record<string, number>; unfinished: boolean }> {
  const stats = { watchTargets: 0, watchChecked: 0, watchFound: 0, watchPushed: 0, watchFailed: 0 };
  const rows = check(
    await db
      .from('result_follows')
      .select('id,user_id,text,due,insight_date,since_at,until_at,keywords,seen')
      .eq('kind', 'watch')
      .eq('active', true)
      .is('result', null)
      .lte('since_at', now.toISOString())
      .gt('until_at', now.toISOString())
      .order('checked_at', { ascending: true, nullsFirst: true })
      .limit(1000),
    'result_follows watch',
  ) as WatchRow[];
  // 밤에 찾아 미뤄 둔 확인거리 결과(pushed_at 없음)를 아침에 보낸다
  if (!quietHours(new Date())) {
    const late = check(
      await db
        .from('result_follows')
        .select('id,user_id,text,result,checked_at')
        .eq('kind', 'watch')
        .eq('active', true)
        .not('result', 'is', null)
        .is('pushed_at', null)
        .gte('checked_at', new Date(Date.now() - DEFERRED_MAX_MS).toISOString())
        .limit(1000),
      'result_follows deferred',
    ) as { id: number; user_id: string; text: string; result: Parameters<typeof resultPushBody>[0]; checked_at: string }[];
    // 그사이 Premium이 끝난 사람은 빼고(아침에 다시 본다)
    const still = new Map(late.length ? (await premiumMembers(now)).map((m) => [m.id, m.push]) : []);
    for (const r of late) {
      const push = still.get(r.user_id);
      if (push !== undefined && (await pushWatchResult(r.id, r.user_id, r.text, r.result, push))) stats.watchPushed++;
    }
  }
  if (!rows.length) return { stats, unfinished: false };
  const premium = new Map((await premiumMembers(now)).map((m) => [m.id, m.push]));
  // 많아야 WATCH_RUN_MAX개는 Premium만 추린 뒤에 센다: Premium이 끝난 사람의 신청은 찾은 기록이 없어 늘 맨 앞이라, 먼저 자르면 남은 사람 차례가 안 온다
  const todo = rows.filter((r) => premium.has(r.user_id)).slice(0, WATCH_RUN_MAX);
  stats.watchTargets = todo.length;
  let unfinished = false;
  for (const r of todo) {
    if (deadline - Date.now() < TARGET_MS) {
      unfinished = true;
      break;
    }
    const logs: Promise<void>[] = [];
    const onUsage = (u: OpenAiUsage) => void logs.push(recordOpenAiUsage(u));
    try {
      let keywords = r.keywords ?? [];
      if (!keywords.length) {
        keywords = cleanKeywords(
          await ask({ system: WATCH_KEYWORD_SYSTEM, user: watchKeywordPrompt(r.text, r.due), schema: DEEP_KEYWORD_SCHEMA, name: 'watch_keywords', timeoutMs: 20_000 }, onUsage),
        );
      }
      const seen = new Set(r.seen ?? []);
      const found = keywords.length ? (await candidates(keywords, new Date(r.since_at))).slice(0, 12) : [];
      const fresh = found.filter((c) => !seen.has(c.url));
      stats.watchChecked++;
      const save = (patch: Record<string, unknown>) =>
        db.from('result_follows').update({ keywords, seen: [...new Set([...found.map((c) => c.url), ...seen])].slice(0, SEEN_MAX), checked_at: new Date().toISOString(), ...patch }).eq('id', r.id);
      if (!fresh.length || !found.some((c) => resultScore(c.title) > 0)) {
        await save({});
        continue;
      }
      const read = await mapLimit(found.slice(0, ARTICLES_MAX + 2), 4, async (c) => ({ c, text: (await extractArticle(c.url, 6000)).slice(0, ARTICLE_CHARS) }));
      const articles: ResultArticle[] = read
        .filter((x) => x.text.length >= 200)
        .slice(0, ARTICLES_MAX)
        .map(({ c, text }, i) => ({ ref: `N${i + 1}`, outlet: c.outlet, title: c.title, url: c.url, at: c.at, text }));
      if (!articles.length) {
        await save({});
        continue;
      }
      const at = new Date().toISOString();
      const prompt = watchResultPrompt(r.text, r.due, articles, at);
      const raw = await ask({ system: WATCH_RESULT_SYSTEM, user: prompt, schema: WATCH_RESULT_SCHEMA, name: 'watch_result', timeoutMs: 60_000 }, onUsage);
      const draft = cleanWatchResult(raw, { source: prompt, articles, model: OPENAI_MODELS.report, at });
      // 일정 결과처럼 알리기 전에 재검토한다. 아직 결과가 아니라고 나오면 새 기사로 다시 찾는다
      const checked = draft && (await reviewResult(draft, { source: prompt, event: { title: r.text, date: r.due ?? r.insight_date }, scenarios: [] }, { until: Date.now() + RESULT_REVIEW_MS, callMs: 40_000 })).value;
      if (!checked) {
        await save({});
        continue;
      }
      // 재검토 기록은 로그에만(이 줄은 그 회원 화면이 그대로 읽는다)
      const { review: _review, ...result } = checked;
      stats.watchFound++;
      await save({ result });
      if (quietHours(new Date())) {
        console.log(`[report_result] 확인거리 #${r.id} 결과: ${result.headline} (밤이라 알림은 07:30 뒤에)`);
        continue;
      }
      if (await pushWatchResult(r.id, r.user_id, r.text, result, premium.get(r.user_id) ?? false)) stats.watchPushed++;
    } catch (e) {
      stats.watchFailed++;
      console.error(`[report_result] 확인거리 #${r.id} 실패: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    } finally {
      await Promise.all(logs);
    }
  }
  return { stats, unfinished };
}
