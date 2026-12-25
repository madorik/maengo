import { OPENAI_MODELS } from '@maengo/core/ai';
import { keywordOr, titleHits } from '@maengo/core/result';
import {
  cleanDeep, cleanDeepScript, cleanKeywords, DEEP_KEYWORD_SCHEMA, DEEP_KEYWORD_SYSTEM, DEEP_MARKET_LAST_WEEK, DEEP_MARKET_NOW, DEEP_SCHEMA, DEEP_SCRIPT_SCHEMA, DEEP_SCRIPT_SYSTEM,
  DEEP_SYSTEM, deepDue, deepPrompt, deepScriptPrompt, deepTargets, eventWithDeep, keywordPrompt, type DeepArticle, type OutlookDeep,
} from '@maengo/core/deep';
import { addDays, kstDate } from '@maengo/core/kst';
import { marketPromptLine } from '@maengo/core/markets';
import { openaiChatJson, type OpenAiUsage } from '@maengo/core/openai';
import { aheadStart, type Outlook } from '@maengo/core/outlook';
import { cleanQuiz, QUIZ_SCHEMA, QUIZ_SYSTEM, quizable, quizPrompt, type OutlookQuiz } from '@maengo/core/quiz';
import { check, db } from './lib/db';
import { env } from './lib/env';
import { extractArticle } from './lib/extract';
import { marketsFor } from './lib/markets';
import { recordOpenAiUsage } from './lib/usage';
import { outlookOf, withExpectPrev } from './reports';

// 이번 주 리포트의 '딥리서치' 만들기(2026-12-01 사용자: 블로그 예산안 분석 글처럼 '전문 애널리스트가 정리해 주는 방식'으로). 규칙은 packages/core/src/deep.ts.
// - 서버 스케줄러 작업 report_deep(30분마다)이 runReportDeep을 부른다: 이번 주 정리(report_outlooks)의 주요 일정 최대 3개에 딥리서치가 없으면 만들고,
//   일정 전날 21시 뒤에는 그때까지 나온 기사로 다시 만든다(사용자: 월요일 + 일정 전날 저녁, 알림은 없음). 출근길(07~10시)엔 돌지 않는다(사용자 2026-11-29 '8시엔 부하가 있어').
// - 일정 하나에 AI 두 번(gpt-6-luna): 검색어 고르기(작다) → 기사 원문 10여 건을 읽어 분석. 기사는 제목에 검색어가 든 최근 14일 기사(items)에서 고르고,
//   본문은 메모리에서만 쓴다(DB에 저장하지 않는다, PLAN.md 6.1). 분석에 쓴 숫자는 읽은 원문에 있는 것만 남는다(cleanDeep).
// - 못 만들면 그 일정은 3시간 동안 다시 부르지 않는다(deepTried). 있던 딥리서치는 지우지 않는다.

/** 일정 하나를 만들 시간(검색어 몇 초 + 기사 읽기 30초 안 + 분석 최대 140초 + 음성 대본 20초쯤). 남은 시간이 이보다 적으면 다음 실행에 넘긴다 */
const DEEP_MS = 200_000;
const ANALYSIS_TIMEOUT_MS = 140_000;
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
const outletOf = (name: string) => name.replace(/\s+(정치|경제|사회|세계|국제|마켓|증권|부동산|산업|IT)$/, '').trim();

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
      const at = PREFERRED.findIndex((p) => outletOf(r.source?.name ?? '').startsWith(p));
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
      outlet: outletOf(r.source?.name ?? '') || '기사',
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
  /** 음성 대본 AI 답 */
  script?: unknown;
  usage: OpenAiUsage[];
}

/**
 * 일정 하나(Outlook.events[k])의 딥리서치를 만든다(저장하지 않는다. 시험할 때도 이것만 부른다). 못 만들면 던진다.
 * record=false면 사용량을 DB(usage_log)에 남기지 않는다(로컬 시험)
 */
export async function composeDeep(outlook: Outlook, k: number, now = new Date(), opts: { record?: boolean; trace?: DeepTrace } = {}): Promise<OutlookDeep> {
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
    // 시장 숫자는 만드는 때의 ECOS(지난주 마감 → 가장 최근). 2026-12-04 품질 점검: 12-03 저녁에 다시 쓴 고용보고서 딥리서치가
    // 리포트를 만든 때(11-29)의 숫자만 받아 코스피 5,518인데 '현재 4,915.68로 5,000선 아래예요'라고 썼다. 이번 주 거래가 아직 없으면 예전 그대로
    const fresh = (await marketsFor(addDays(outlook.start, -7), outlook.start, addDays(outlook.start, 6)).catch(() => []))
      .map((m) => marketPromptLine(m, outlook.start))
      .filter((l): l is string => !!l);
    const markets = fresh.length ? fresh : (outlook.markets ?? []).map((m) => marketPromptLine(m, addDays(outlook.start, -7))).filter((l): l is string => !!l);
    const prompt = deepPrompt(e, articles, markets, now.toISOString(), fresh.length ? DEEP_MARKET_NOW : DEEP_MARKET_LAST_WEEK);
    if (opts.trace) opts.trace.prompt = prompt;
    const raw = await ask({ system: DEEP_SYSTEM, user: prompt, schema: DEEP_SCHEMA, name: 'week_deep', timeoutMs: ANALYSIS_TIMEOUT_MS, effort: 'medium' }, onUsage);
    if (opts.trace) opts.trace.raw = raw;
    const cleaned = cleanDeep(raw, { source: prompt, articles, model: OPENAI_MODELS.report, asOf: now.toISOString() });
    if (!cleaned) throw new Error('딥리서치 모양이 맞지 않음');
    // 시장 예상 옆 직전 값: 미국 지표면 FRED 값으로(2026-12-24, reports withExpectPrev)
    const [fred] = cleaned.expect ? await withExpectPrev([{ title: e.title, date: e.date, expect: cleaned.expect, expectPrev: cleaned.expectPrev }], kstDate(now)) : [];
    const { expect: _x, expectPrev: _p, ...bare } = cleaned;
    // 기준 모르는 숫자 하나면 예상째 뺀다(withExpectPrev가 expect를 지웠다)
    const deep: OutlookDeep = !fred ? cleaned : fred.expect ? { ...bare, expect: fred.expect, ...(fred.expectPrev ? { expectPrev: fred.expectPrev } : {}) } : bare;
    // 출근길 3분 음성 대본(Premium '딥리서치 듣기'). 못 만들면 듣기 없이 둔다(딥리서치는 그대로 저장)
    let script: string[] | null = null;
    try {
      const source = deepScriptPrompt(e, deep);
      const rawScript = await ask({ system: DEEP_SCRIPT_SYSTEM, user: source, schema: DEEP_SCRIPT_SCHEMA, name: 'deep_script', timeoutMs: 60_000 }, onUsage);
      if (opts.trace) opts.trace.script = rawScript;
      // 숫자는 딥리서치 글과 읽은 기사 원문에 있는 값만
      script = cleanDeepScript(rawScript, `${source}\n${prompt}`);
      if (!script) console.warn(`[report_deep] 음성 대본 모양이 맞지 않음(일정 ${k})`);
    } catch (err) {
      console.warn(`[report_deep] 음성 대본 실패(일정 ${k}): ${String((err as Error)?.message ?? err).slice(0, 120)}`);
    }
    // 결과 바로 알림이 같은 검색어로 새 기사를 찾는다(report-result.ts)
    return { ...deep, keywords: kw, ...(script ? { script } : {}) };
  } finally {
    await Promise.all(logs);
  }
}

/** 결과 맞히기 질문 하나 만드는 시간(작은 AI 한 번) */
const QUIZ_MS = 30_000;

/**
 * 결과 맞히기 O/X 질문이 없는 딥리서치 일정에 질문을 붙인다(2026-12-02 사용자, core/quiz.ts). 일정 날 전까지만.
 * 한 번 만든 질문은 딥리서치를 다시 만들어도 바꾸지 않는다(이미 고른 사람이 있어서)
 */
async function fillQuizzes(start: string, today: string, deadline: number): Promise<number> {
  const o = await outlookOf(start);
  if (!o?.deep) return 0;
  let made = 0;
  for (const [key, d] of Object.entries(o.deep)) {
    const e = o.events[Number(key)];
    if (!e || o.quiz?.[key] || !quizable(d) || e.date <= today) continue;
    if (deadline - Date.now() < QUIZ_MS) break;
    try {
      const raw = await ask({ system: QUIZ_SYSTEM, user: quizPrompt(e, d), schema: QUIZ_SCHEMA, name: 'deep_quiz', timeoutMs: 25_000 }, (u) => void recordOpenAiUsage(u));
      const q = cleanQuiz(raw);
      if (!q) {
        console.warn(`[report_deep] 맞히기 질문 모양이 맞지 않음(일정 ${key}): ${JSON.stringify(raw).slice(0, 120)}`);
        continue;
      }
      await saveQuiz(start, key, { q, at: new Date().toISOString(), model: OPENAI_MODELS.report });
      made++;
    } catch (err) {
      console.error(`[report_deep] 맞히기 질문 실패(일정 ${key}): ${String((err as Error)?.message ?? err).slice(0, 160)}`);
    }
  }
  return made;
}

async function saveQuiz(start: string, key: string, quiz: OutlookQuiz): Promise<void> {
  const o = await outlookOf(start);
  if (!o || o.quiz?.[key]) return;
  check(await db.from('report_outlooks').update({ data: { ...o, quiz: { ...(o.quiz ?? {}), [key]: quiz } } }).eq('start_date', start), 'report_outlooks quiz');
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
): Promise<{ stats: Record<string, number>; unfinished: boolean }> {
  const stats = { targets: 0, made: 0, failed: 0, later: 0, quiz: 0 };
  const hour = kstHour(now);
  if (hour >= 7 && hour < 10) return { stats, unfinished: false };
  const today = kstDate(now);
  const start = aheadStart(today);
  const outlook = await outlookOf(start);
  if (!outlook) return { stats, unfinished: false };
  const tomorrow = addDays(today, 1);
  const todo = deepTargets(outlook.events, today).filter((k) => {
    const tried = outlook.deepTried?.[String(k)];
    if (tried && now.getTime() - Date.parse(tried) < RETRY_AFTER_MS) return false;
    return deepDue(outlook.events[k]!, outlook.deep?.[String(k)], today, hour, tomorrow);
  });
  stats.targets = todo.length;
  let unfinished = false;
  for (const [n, k] of todo.entries()) {
    if (deadline - Date.now() < DEEP_MS) {
      stats.later += todo.length - n;
      unfinished = true;
      break;
    }
    try {
      const deep = await composeDeep(outlook, k, new Date());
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
  // 결과 맞히기 질문(딥리서치를 만든 뒤, 남은 시간 안에서)
  if (!unfinished) stats.quiz = await fillQuizzes(start, today, deadline);
  if (stats.targets || stats.quiz) console.log('[report_deep]', JSON.stringify({ start, ...stats, unfinished }));
  return { stats, unfinished };
}
