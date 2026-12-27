import { OPENAI_MODELS } from '@maengo/core/ai';
import { keywordOr, titleHits } from '@maengo/core/result';
import {
  cleanDeep, cleanDeepScript, cleanKeywords, cleanScenarios, DEEP_KEYWORD_SCHEMA, DEEP_KEYWORD_SYSTEM, DEEP_MARKET_LAST_WEEK, DEEP_MARKET_NOW, DEEP_PATHS_SCHEMA, DEEP_PATHS_SYSTEM, DEEP_SCHEMA,
  DEEP_SCRIPT_SCHEMA, DEEP_SCRIPT_SYSTEM, DEEP_SYSTEM, deepDue, deepFine, deepPathsPrompt, deepPrompt, deepScriptPrompt, deepTargets, deepWithSplit, eventWithDeep, keywordPrompt, type DeepArticle, type OutlookDeep,
} from '@maengo/core/deep';
import { addDays, kstDate } from '@maengo/core/kst';
import { marketPromptLine } from '@maengo/core/markets';
import { openaiChatJson, type OpenAiUsage } from '@maengo/core/openai';
import { aheadStart, type Outlook } from '@maengo/core/outlook';
import { check, db } from './lib/db';
import { env } from './lib/env';
import { extractArticle } from './lib/extract';
import { marketsFor } from './lib/markets';
import { recordOpenAiUsage } from './lib/usage';
import { pressName } from '@maengo/core/title';
import { isEmptyPaths, reviewDue } from '@maengo/core/outlook-review';
import { ratesNow, reviewDeep, reviewPeriods, type ReviewRun } from './report-review';
import { rateNowLine } from '@maengo/core/rate-way';
import { outlookOf, retryOutlookReview, withExpectPrev } from './reports';

// 이번 주 리포트의 '딥리서치' 만들기(2026-12-01 사용자: 블로그 예산안 분석 글처럼 '전문 애널리스트가 정리해 주는 방식'으로). 규칙은 packages/core/src/deep.ts.
// - 서버 스케줄러 작업 report_deep(30분마다)이 runReportDeep을 부른다: 이번 주 정리(report_outlooks)의 주요 일정 최대 3개에 딥리서치가 없으면 만들고,
//   일정 전날 21시 뒤에는 그때까지 나온 기사로 다시 만든다(사용자: 월요일 + 일정 전날 저녁, 알림은 없음). 출근길(07~10시)엔 돌지 않는다(사용자 2026-11-29 '8시엔 부하가 있어').
// - 일정 하나에 AI 두 번(gpt-6-luna): 검색어 고르기(작다) → 기사 원문 10여 건을 읽어 분석. 기사는 제목에 검색어가 든 최근 14일 기사(items)에서 고르고,
//   본문은 메모리에서만 쓴다(DB에 저장하지 않는다, PLAN.md 6.1). 분석에 쓴 숫자는 읽은 원문에 있는 것만 남는다(cleanDeep).
// - 못 만들면 그 일정은 3시간 동안 다시 부르지 않는다(deepTried). 있던 딥리서치는 지우지 않는다.

/** 일정 하나를 만들 시간(검색어 몇 초 + 기사 읽기 30초 안 + 분석 최대 140초 + 음성 대본 20초쯤). 남은 시간이 이보다 적으면 다음 실행에 넘긴다 */
const DEEP_MS = 200_000;
const ANALYSIS_TIMEOUT_MS = 140_000;
/** 못 한 재검토를 다시 할 시간(자료 모으기 20초쯤 + AI 60초). 남은 시간이 이보다 적으면 다음 실행에 넘긴다 */
const REVIEW_MS = 90_000;
/** 빈 '결과에 따라'만 다시 쓰는 시간. 다 쓰고도 재검토할 시간(PATHS_LEFT_MS)이 남을 때만 부른다 */
const PATHS_TIMEOUT_MS = 45_000;
const PATHS_LEFT_MS = 40_000;
/** 기사를 찾는 기간(2026-12-04 3주 → 14일: 기사 보관이 14일이 됐다, 20261204210000_retention_two_weeks.sql) */
const LOOKBACK_DAYS = 14;
/** 읽어 볼 기사 수와 쓰는 기사 수 */
const FETCH_MAX = 18;
const USE_MAX = 12;
/** 기사 한 건에서 쓰는 앞부분 */
const ARTICLE_CHARS = 3_500;
/** 본문이 이보다 짧으면 못 읽은 것으로 본다 */
const ARTICLE_MIN = 400;
/** 실패한 일정을 다시 부르기까지 */
const RETRY_AFTER_MS = 3 * 3600_000;

const kstHour = (now: Date) => (now.getUTCHours() + 9) % 24;
const kstDay = (ts: string) => kstDate(new Date(ts));

async function ask<T>(req: { system: string; user: string; schema: object; name: string; timeoutMs: number; effort?: 'low' | 'medium' }, onUsage?: (u: OpenAiUsage) => void): Promise<T> {
  if (!env.openaiKey) throw new Error('OpenAI 키 없음');
  return openaiChatJson<T>({ apiKey: env.openaiKey, model: OPENAI_MODELS.report, kind: 'report', ...req, onUsage });
}

type ItemRow = { id: number; title: string; canonical_url: string; published_at: string | null; fetched_at: string; cluster_id: number | null; source: { name: string } | null };

/** 분석·해설 기사 제목(더 먼저 읽는다) */
const ANALYSIS = /분석|종합|해설|쟁점|진단|전망|짚어|Q&A|팩트체크|예정처|보고서|숙제|과제/;
/** 본문을 잘 읽어 온 언론사(같은 소식 묶음에서 먼저 고른다) */
const PREFERRED = ['연합뉴스', '뉴시스', '경향신문', '한국경제', '동아일보', '매일경제', 'SBS', '전자신문'];

/** 제목에 검색어가 든 최근 기사에서 읽어 볼 기사를 고른다: 소식 묶음마다 하나, 검색어가 많이 든·여러 곳이 다룬·최근·분석 기사 먼저 */
async function pickItems(keywords: readonly string[], now: Date): Promise<ItemRow[]> {
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString();
  const rows = new Map<number, ItemRow>();
  // 검색어마다 따로(한 번에 묶으면 제목 색인을 못 탄다). 하나가 늦어 끊겨도(API는 문장 하나를 8초에 끊는다) 나머지로 간다
  for (const kw of keywords) {
    const cond = keywordOr(kw);
    if (!cond) continue;
    const { data, error } = await db
      .from('items')
      .select('id,title,canonical_url,published_at,fetched_at,cluster_id,source:sources(name)')
      .eq('kind', 'article')
      // 띄어쓰기와 관계없이(2026-12-01 '젠슨황'으로 '젠슨 황' 기사를 못 찾았다), 제목 색인을 타게(core/result keywordOr)
      .or(cond)
      .gte('fetched_at', since)
      .lte('fetched_at', now.toISOString())
      .order('fetched_at', { ascending: false })
      .limit(150);
    if (error) {
      console.warn(`[report_deep] 기사 찾기 실패 '${kw}': ${error.message.slice(0, 120)}`);
      continue;
    }
    for (const r of data as unknown as ItemRow[]) rows.set(r.id, r);
  }
  const groups = new Map<string, ItemRow[]>();
  for (const r of rows.values()) {
    const key = r.cluster_id ? `c${r.cluster_id}` : `i${r.id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const ageDays = (r: ItemRow) => (now.getTime() - Date.parse(r.published_at ?? r.fetched_at)) / 86_400_000;
  const scored = [...groups.values()].map((g) => {
    const rank = (r: ItemRow) => {
      const at = PREFERRED.findIndex((p) => pressName(r.source?.name ?? '').startsWith(p));
      return at < 0 ? 99 : at;
    };
    const pick = [...g].sort((a, b) => rank(a) - rank(b) || ageDays(a) - ageDays(b))[0]!;
    const hits = new Set(g.flatMap((r) => keywords.filter((k) => titleHits(r.title, [k])))).size;
    const newest = Math.min(...g.map(ageDays));
    const fresh = newest <= 1 ? 4 : newest <= 3 ? 3 : newest <= 7 ? 2 : newest <= 14 ? 1 : 0;
    const score = hits * 3 + Math.min(g.length, 4) * 2 + fresh + (g.some((r) => ANALYSIS.test(r.title)) ? 3 : 0);
    return { pick: g.find((r) => ANALYSIS.test(r.title) && rank(r) < 99) ?? pick, score };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, FETCH_MAX).map((s) => s.pick);
}

/** 고른 기사의 원문을 읽는다(6건씩). 날짜 차례로 A1부터 */
async function readArticles(items: readonly ItemRow[]): Promise<DeepArticle[]> {
  const read: { r: ItemRow; text: string }[] = [];
  for (let i = 0; i < items.length && read.length < USE_MAX; i += 6) {
    const batch = await Promise.all(items.slice(i, i + 6).map(async (r) => ({ r, text: await extractArticle(r.canonical_url, 8000) })));
    for (const b of batch) if (b.text.length >= ARTICLE_MIN && read.length < USE_MAX) read.push(b);
  }
  return read
    .sort((a, b) => (a.r.published_at ?? a.r.fetched_at).localeCompare(b.r.published_at ?? b.r.fetched_at))
    .map(({ r, text }, k) => ({
      ref: `A${k + 1}`,
      outlet: pressName(r.source?.name ?? '') || '기사',
      title: r.title,
      url: r.canonical_url,
      date: kstDay(r.published_at ?? r.fetched_at),
      text: text.slice(0, ARTICLE_CHARS),
    }));
}

export interface DeepTrace {
  keywords?: string[];
  prompt?: string;
  raw?: unknown;
  /** 빈 '결과에 따라'만 다시 쓴 답 */
  paths?: unknown;
  /** 재검토 전 글 */
  draft?: OutlookDeep;
  /** 음성 대본 AI 답 */
  script?: unknown;
  usage: OpenAiUsage[];
}

/** 대본을 쓸 시간: 재검토가 끝난 뒤(deadline)에도 함수가 끊기기(시작 300초) 전까지 이만큼은 남는다 */
const SCRIPT_AFTER_MS = 45_000;

/**
 * 딥리서치 자료 글(만들 때와 나중에 다시 재검토할 때 같이 쓴다). 시장 숫자는 만드는 때의 ECOS(지난주 마감 → 가장 최근). 2026-12-04 품질 점검: 12-03 저녁에 다시 쓴 고용보고서 딥리서치가
 * 리포트를 만든 때(11-29)의 숫자만 받아 코스피 5,518인데 '현재 4,915.68로 5,000선 아래예요'라고 썼다. 이번 주 거래가 아직 없으면 예전 그대로
 */
export async function deepSource(outlook: Outlook, k: number, articles: readonly DeepArticle[], nowIso: string): Promise<string> {
  const fresh = (await marketsFor(addDays(outlook.start, -7), outlook.start, addDays(outlook.start, 6)).catch(() => []))
    .map((m) => marketPromptLine(m, outlook.start))
    .filter((l): l is string => !!l);
  const markets = fresh.length ? fresh : (outlook.markets ?? []).map((m) => marketPromptLine(m, addDays(outlook.start, -7))).filter((l): l is string => !!l);
  // 기준금리의 지금 방향도 같이(2026-12-27, core/rate-way)
  return [deepPrompt(outlook.events[k]!, articles, markets, nowIso, fresh.length ? DEEP_MARKET_NOW : DEEP_MARKET_LAST_WEEK, outlook), rateNowLine(await ratesNow())].filter(Boolean).join('\n\n');
}

/** '결과에 따라'가 빈 딥리서치의 그 칸만 한 번 다시 쓴다(2026-12-27). 못 쓰면 받은 글 그대로(재검토가 '비어 있음'을 남겨 관리자 종에 뜬다) */
async function fillPaths(e: Outlook['events'][number], deep: OutlookDeep, prompt: string, until: number, onUsage: (u: OpenAiUsage) => void, problems: readonly string[] = [], trace?: DeepTrace): Promise<OutlookDeep> {
  const timeoutMs = Math.min(PATHS_TIMEOUT_MS, until - Date.now() - PATHS_LEFT_MS);
  if (timeoutMs < 15_000) {
    console.warn(`[report_deep] '결과에 따라'를 다시 쓸 시간이 모자람(${e.title.slice(0, 24)})`);
    return deep;
  }
  try {
    const raw = await ask<{ scenarios?: unknown }>({ system: DEEP_PATHS_SYSTEM, user: deepPathsPrompt(prompt, deep, problems), schema: DEEP_PATHS_SCHEMA, name: 'deep_paths', timeoutMs }, onUsage);
    if (trace) trace.paths = raw;
    const scenarios = cleanScenarios(raw?.scenarios, deepFine(prompt));
    console.info(`[report_deep] '결과에 따라' 다시 쓰기 ${scenarios.length ? '채움' : '또 비어 있음'}(${e.title.slice(0, 24)})`);
    return scenarios.length ? deepWithSplit(e, { ...deep, scenarios }) : deep;
  } catch (err) {
    console.warn(`[report_deep] '결과에 따라' 다시 쓰기 실패(${e.title.slice(0, 24)}): ${String((err as Error)?.message ?? err).slice(0, 120)}`);
    return deep;
  }
}

/** 출근길 3분 음성 대본(Premium '딥리서치 듣기'). 못 만들면 null(듣기 없이 둔다) */
async function writeScript(e: Outlook['events'][number], deep: OutlookDeep, prompt: string, timeoutMs: number, onUsage: (u: OpenAiUsage) => void, trace?: DeepTrace): Promise<string[] | null> {
  try {
    const source = deepScriptPrompt(e, deep);
    const raw = await ask({ system: DEEP_SCRIPT_SYSTEM, user: source, schema: DEEP_SCRIPT_SCHEMA, name: 'deep_script', timeoutMs }, onUsage);
    if (trace) trace.script = raw;
    // 숫자는 딥리서치 글과 읽은 기사 원문에 있는 값만
    const script = cleanDeepScript(raw, `${source}\n${prompt}`);
    if (!script) console.warn(`[report_deep] 음성 대본 모양이 맞지 않음(${e.title.slice(0, 24)})`);
    return script;
  } catch (err) {
    console.warn(`[report_deep] 음성 대본 실패(${e.title.slice(0, 24)}): ${String((err as Error)?.message ?? err).slice(0, 120)}`);
    return null;
  }
}

/**
 * 일정 하나(Outlook.events[k])의 딥리서치를 만든다(저장하지 않는다. 시험할 때도 이것만 부른다). 못 만들면 던진다.
 * record=false면 사용량을 DB(usage_log)에 남기지 않는다(로컬 시험).
 * 음성 대본을 쓰기 전에 재검토한다(2026-12-27, core/outlook-review): 대본은 바로잡은 글에서 나온다. until은 재검토를 끝낼 때
 */
export async function composeDeep(outlook: Outlook, k: number, now = new Date(), opts: { record?: boolean; trace?: DeepTrace; until?: number; review?: ReviewRun } = {}): Promise<OutlookDeep> {
  const e = outlook.events[k];
  if (!e) throw new Error(`일정 ${k} 없음`);
  const logs: Promise<void>[] = [];
  const onUsage = (u: OpenAiUsage) => {
    opts.trace?.usage.push(u);
    if (opts.record !== false) logs.push(recordOpenAiUsage(u));
  };
  try {
    const kw = cleanKeywords(await ask({ system: DEEP_KEYWORD_SYSTEM, user: keywordPrompt(e), schema: DEEP_KEYWORD_SCHEMA, name: 'deep_keywords', timeoutMs: 20_000 }, onUsage));
    if (opts.trace) opts.trace.keywords = kw;
    if (!kw.length) throw new Error('검색어 없음');
    const articles = await readArticles(await pickItems(kw, now));
    if (articles.length < 3) throw new Error(`읽은 기사 부족(${articles.length})`);
    const prompt = await deepSource(outlook, k, articles, now.toISOString());
    if (opts.trace) opts.trace.prompt = prompt;
    const raw = await ask({ system: DEEP_SYSTEM, user: prompt, schema: DEEP_SCHEMA, name: 'week_deep', timeoutMs: ANALYSIS_TIMEOUT_MS, effort: 'medium' }, onUsage);
    if (opts.trace) opts.trace.raw = raw;
    const cleaned = cleanDeep(raw, { source: prompt, articles, model: OPENAI_MODELS.report, asOf: now.toISOString() });
    if (!cleaned) throw new Error('딥리서치 모양이 맞지 않음');
    // 시장 예상 옆 직전 값: 미국 지표면 FRED 값으로(2026-12-24, reports withExpectPrev)
    const [fred] = cleaned.expect ? await withExpectPrev([{ title: e.title, date: e.date, expect: cleaned.expect, expectPrev: cleaned.expectPrev }], kstDate(now)) : [];
    const { expect: _x, expectPrev: _p, ...bare } = cleaned;
    // 기준 모르는 숫자 하나면 예상째 뺀다(withExpectPrev가 expect를 지웠다)
    let draft: OutlookDeep = !fred ? cleaned : fred.expect ? { ...bare, expect: fred.expect, ...(fred.expectPrev ? { expectPrev: fred.expectPrev } : {}) } : bare;
    // 앞 두 갈래의 조건은 일정 화면과 같은 기준 숫자로(2026-12-27)
    draft = deepWithSplit(e, draft);
    const until = opts.until ?? Date.now() + 180_000;
    // '결과에 따라'가 비었으면 그 칸만 한 번 다시 쓴다. 재검토가 빼서 비었을 때도(그 까닭을 알려 주고) 한 번. 둘 가운데 한 번만
    const blank = draft.scenarios.length < 2;
    if (blank) draft = await fillPaths(e, draft, prompt, until, onUsage, [], opts.trace);
    if (opts.trace) opts.trace.draft = draft;
    const ctx = { source: prompt, event: e, sectors: outlook.sectors?.list, periods: await reviewPeriods(outlook, kstDate(now)), prevTrusted: !!draft.expectPrev && draft.expectPrev !== cleaned.expectPrev, keepScenarios: !!outlook.results?.[String(k)] };
    let deep = await reviewDeep(draft, ctx, { until, record: opts.record, ...opts.review });
    if (!blank && deep.scenarios.length < 2) {
      const old = deep.review?.notes ?? [];
      const again = await fillPaths(e, deep, prompt, until, onUsage, old.filter((n) => /^p\d/.test(n.key)).map((n) => n.problem), opts.trace);
      if (again.scenarios.length) {
        const made = await reviewDeep(again, ctx, { until, record: opts.record, ...opts.review });
        deep = { ...made, review: { ...made.review!, notes: [...old.filter((n) => !isEmptyPaths(n)), ...made.review!.notes] } };
      }
    }
    const script = await writeScript(e, deep, prompt, Math.min(60_000, Math.max(15_000, until + SCRIPT_AFTER_MS - Date.now())), onUsage, opts.trace);
    // 결과 바로 알림이 같은 검색어로 새 기사를 찾는다(report-result.ts)
    return { ...deep, keywords: kw, ...(script ? { script } : {}) };
  } finally {
    await Promise.all(logs);
  }
}

/**
 * 저장한 딥리서치의 AI 재검토를 다시(만들 때 시간이 모자랐거나 AI가 실패했을 때). 근거 기사를 다시 읽어 견주고, 글이 바뀌었으면 음성 대본도 다시 쓴다.
 * 기사를 다시 못 읽으면 해 본 횟수만 올린다
 */
async function retryDeepReview(outlook: Outlook, k: number, deep: OutlookDeep, deadline: number, now: Date): Promise<OutlookDeep> {
  const e = outlook.events[k]!;
  const old = deep.review!;
  const read = await Promise.all(deep.sources.map(async (s) => ({ s, text: (await extractArticle(s.url, 8000).catch(() => '')).slice(0, ARTICLE_CHARS) })));
  const articles: DeepArticle[] = read.filter((x) => x.text.length >= ARTICLE_MIN).map(({ s, text }, i) => ({ ref: `A${i + 1}`, ...s, text }));
  // 근거를 절반도 못 읽었으면 견주지 않는다(없는 자료를 '근거 없음'으로 짚는다)
  if (articles.length * 2 < deep.sources.length) return { ...deep, review: { ...old, at: new Date().toISOString(), error: '근거 기사를 다시 읽지 못함', tries: (old.tries ?? 0) + 1 } };
  const prompt = await deepSource(outlook, k, articles, now.toISOString());
  const made = await reviewDeep(deep, { source: prompt, event: e, sectors: outlook.sectors?.list, periods: await reviewPeriods(outlook, kstDate(now)), prevTrusted: !!deep.expectPrev, keepScenarios: !!outlook.results?.[String(k)] }, { until: deadline, tries: old.tries });
  const review = { ...made.review!, notes: [...old.notes, ...made.review!.notes] };
  if (!made.review!.notes.some((n) => n.action !== 'kept')) return { ...made, review };
  const logs: Promise<void>[] = [];
  const script = await writeScript(e, made, prompt, Math.min(60_000, Math.max(15_000, deadline + SCRIPT_AFTER_MS - Date.now())), (u) => void logs.push(recordOpenAiUsage(u)));
  await Promise.all(logs);
  // 대본을 다시 못 쓰면 틀린 글을 읽는 옛 대본은 뺀다
  const { script: _old, ...rest } = made;
  return { ...rest, review, ...(script ? { script } : {}) };
}

/** 그 주 정리에 딥리서치(또는 실패한 때)를 적는다. 정리의 다른 칸은 그대로 */
async function saveDeep(start: string, k: number, deep: OutlookDeep | null, now: Date): Promise<void> {
  const o = await outlookOf(start);
  if (!o) return;
  const key = String(k);
  // 딥리서치를 만들면 그 일정의 '결과에 따라' 갈래도 딥리서치 시나리오로 맞춘다(한 화면에서 엇갈리지 않게, core/deep.ts eventWithDeep)
  const data: Outlook = deep
    ? { ...o, events: o.events.map((e, i) => (i === k ? eventWithDeep(e, deep) : e)), deep: { ...(o.deep ?? {}), [key]: deep } }
    : { ...o, deepTried: { ...(o.deepTried ?? {}), [key]: now.toISOString() } };
  check(await db.from('report_outlooks').update({ data }).eq('start_date', start), 'report_outlooks deep');
}

/**
 * 서버 스케줄러 작업 report_deep(30분마다). 이번 주 주요 일정의 딥리서치가 없으면 만들고, 일정 전날 21시 뒤엔 다시 만든다.
 * 07~10시(출근길)엔 돌지 않는다. 시간이 모자라면 unfinished로 다음 실행(5분 뒤)이 잇는다
 */
export async function runReportDeep(
  now = new Date(),
  deadline = now.getTime() + 240_000,
  onSaved?: (deep: OutlookDeep) => Promise<void>,
): Promise<{ stats: { targets: number; made: number; failed: number; later: number; reviewed?: number }; unfinished: boolean }> {
  const stats: { targets: number; made: number; failed: number; later: number; reviewed?: number } = { targets: 0, made: 0, failed: 0, later: 0 };
  const hour = kstHour(now);
  if (hour >= 7 && hour < 10) return { stats, unfinished: false };
  const today = kstDate(now);
  const start = aheadStart(today);
  let outlook = await outlookOf(start);
  if (!outlook) return { stats, unfinished: false };
  // 만들 때 AI 재검토를 못 한 이번 주 일정을 먼저(딥리서치가 바로잡은 일정에서 시작하게). 실패해도 딥리서치는 만든다
  if (reviewDue(outlook.review) && deadline - Date.now() > REVIEW_MS) {
    await retryOutlookReview(start, { until: deadline }).catch((err: unknown) => console.error('[report_deep] 이번 주 일정 재검토 실패', String((err as Error)?.message ?? err).slice(0, 160)));
    outlook = (await outlookOf(start)) ?? outlook;
  }
  const tomorrow = addDays(today, 1);
  const todo = deepTargets(outlook.events, today).filter((k) => {
    const tried = outlook.deepTried?.[String(k)];
    if (tried && now.getTime() - Date.parse(tried) < RETRY_AFTER_MS) return false;
    return deepDue(outlook.events[k]!, outlook.deep?.[String(k)], today, hour, tomorrow);
  });
  stats.targets = todo.length;
  let unfinished = false;
  // AI 재검토를 못 한 딥리서치(곧 다시 만들 것은 빼고)
  for (const [key, d] of Object.entries(outlook.deep ?? {})) {
    const k = Number(key);
    const e = outlook.events[k];
    if (!e || e.date < today || todo.includes(k) || !reviewDue((d as OutlookDeep).review)) continue;
    if (deadline - Date.now() < REVIEW_MS) {
      unfinished = true;
      break;
    }
    try {
      await saveDeep(start, k, await retryDeepReview(outlook, k, d as OutlookDeep, deadline, now), now);
      stats.reviewed = (stats.reviewed ?? 0) + 1;
    } catch (err) {
      console.error(`[report_deep] ${start} 일정 ${k} 재검토 실패: ${String((err as Error)?.message ?? err).slice(0, 160)}`);
    }
  }
  for (const [n, k] of todo.entries()) {
    if (deadline - Date.now() < DEEP_MS) {
      stats.later += todo.length - n;
      unfinished = true;
      break;
    }
    try {
      const deep = await composeDeep(outlook, k, new Date(), { until: deadline });
      await saveDeep(start, k, deep, now);
      stats.made++;
      // 듣기 음성을 미리 만든다(웹이 넘긴 훅). 실패해도 딥리서치는 저장됐다(처음 누를 때 만든다)
      if (onSaved && deep.script?.length && deadline - Date.now() > 60_000) {
        // 오래 걸려도(느린 Gemini·다시 시도) 스케줄러 시간 안에서만 기다린다(2026-12-04 리뷰: 시간 제한이 없어 함수가 끊기면 작업 잠금이 10분 남았다)
        const limit = Math.min(60_000, deadline - Date.now() - 20_000);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), limit)));
        const done = await Promise.race([
          onSaved(deep).then(
            () => 'ok' as const,
            (err: unknown) => console.warn(`[report_deep] 듣기 음성 미리 만들기 실패(일정 ${k}): ${String((err as Error)?.message ?? err).slice(0, 160)}`),
          ),
          late,
        ]);
        clearTimeout(timer);
        if (done === 'late') console.warn(`[report_deep] 듣기 음성 미리 만들기가 길어 기다리지 않음(일정 ${k}, 처음 누를 때 만든다)`);
      }
    } catch (e) {
      stats.failed++;
      console.error(`[report_deep] ${start} 일정 ${k} 실패: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      await saveDeep(start, k, null, now).catch((err: unknown) => console.error('[report_deep] 실패 기록', String(err).slice(0, 120)));
    }
  }
  // 결과 맞히기 O/X 질문은 2026-12-26 화면과 함께 없앴다(2주 동안 고른 사람 2명, 사용자 '모두 다 해')
  if (stats.targets) console.log('[report_deep]', JSON.stringify({ start, ...stats, unfinished }));
  return { stats, unfinished };
}
