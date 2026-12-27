import { OPENAI_MODELS } from '@maengo/core/ai';
import { periodLine, type IndexPeriod } from '@maengo/core/index-period';
import { openaiChatJson, type OpenAiUsage } from '@maengo/core/openai';
import type { OutlookDeep } from '@maengo/core/deep';
import type { Outlook } from '@maengo/core/outlook';
import {
  marketPeriods, OUTLOOK_REVIEW_SCHEMA, OUTLOOK_REVIEW_SYSTEM, outlookReviewPrompt, RESULT_REVIEW_RULE, reviewDeepWith, reviewDue, reviewOutlookWith, reviewResultWith,
  type DeepReviewContext, type OutlookReview, type OutlookReviewContext, type Reviewed, type ResultReviewContext, type ReviewPart,
} from '@maengo/core/outlook-review';
import { fetchRateNow, rateNowLine, type RateNow } from '@maengo/core/rate-way';
import type { OutlookResult } from '@maengo/core/result';
import { kstDate } from '@maengo/core/kst';
import { env } from './lib/env';
import { indexPeriodsAt } from './lib/index-periods';
import { recordOpenAiUsage } from './lib/usage';

// 일정 글 재검토의 AI 부분(2026-12-27 사용자 '증시랑 일정에 들어가는 내용도 한 번작성되면 재검토하는 기능 추가해야해. 정합성 검증하고 분석 논리가 타당해야해.').
// 규칙과 지시문은 core/outlook-review.ts. 이번 주 일정(reports.ts)·딥리서치(report-deep.ts, 음성 대본을 쓰기 전)·일정 결과(report-result.ts, 알림 전)를 저장하기 전에 부른다.
// - 쓴 AI와 같은 모델(gpt-6-luna)이지만 지시가 다르다: 새로 쓰지 않고 같은 자료와 한 칸씩 견줘 틀린 곳만 짚는다(생각 수준 medium).
// - 두 번까지 부르고, 못 하면 규칙만 넘은 글을 내보내고 까닭을 남긴다(review.error). 다음 실행이 다시 한다(세 번까지, core reviewDue). 재검토가 던져서 글이 막히는 일은 없다.

/** AI 한 번을 기다리는 시간과, 남은 시간이 이보다 적으면 부르지 않는 시간 */
const CALL_MS = 60_000;
const CALL_MIN_MS = 15_000;

export interface ReviewTrace {
  prompt?: string;
  raw?: unknown;
  ms?: number;
}

export interface ReviewRun {
  /** 이때까지 끝낸다(ms). 없으면 AI 없이 규칙만 하고 다음 실행에 넘긴다 */
  until?: number;
  /** AI 한 번을 기다리는 시간(기본 60초) */
  callMs?: number;
  /** 전에 해 본 횟수(다시 할 때) */
  tries?: number;
  /** false면 사용량을 DB에 남기지 않는다(로컬 시험) */
  record?: boolean;
  trace?: ReviewTrace;
}

type Ask = (part: ReviewPart) => Promise<unknown>;

/** 규칙과 AI를 돌리고 기록을 붙인다. 무엇이 던져도 받은 글을 그대로 돌려준다 */
async function review<T>(what: string, given: T, input: { system: string; source: string; facts: readonly string[]; now?: string }, run: ReviewRun, work: (ask: Ask) => Promise<Reviewed<T>>): Promise<{ value: T; review: OutlookReview }> {
  const started = Date.now();
  let error: string | undefined;
  let called = false;
  const logs: Promise<void>[] = [];
  const onUsage = (u: OpenAiUsage) => {
    if (run.record !== false) logs.push(recordOpenAiUsage(u));
  };
  const ask: Ask = async (part) => {
    if (!part.cells.length) return null;
    const user = outlookReviewPrompt({ source: input.source, part, facts: input.facts, now: input.now });
    if (run.trace) run.trace.prompt = user;
    error = env.openaiKey ? '재검토할 시간이 모자람' : 'OpenAI 키 없음';
    for (let n = 0; n < 2 && env.openaiKey; n++) {
      const left = (run.until ?? 0) - Date.now();
      if (left < CALL_MIN_MS) return null;
      called = true;
      try {
        const raw = await openaiChatJson<unknown>({
          apiKey: env.openaiKey, model: OPENAI_MODELS.report, kind: 'report', system: input.system, user, schema: OUTLOOK_REVIEW_SCHEMA, name: 'outlook_review',
          timeoutMs: Math.min(run.callMs ?? CALL_MS, left), effort: 'medium', onUsage,
        });
        if (run.trace) run.trace.raw = raw;
        error = undefined;
        return raw;
      } catch (e) {
        error = String((e as Error)?.message ?? e).slice(0, 160);
      }
    }
    return null;
  };
  let out: Reviewed<T> = { value: given, notes: [] };
  try {
    out = await work(ask);
  } catch (e) {
    error = `재검토 오류: ${String((e as Error)?.message ?? e).slice(0, 140)}`;
    called = true;
  }
  await Promise.all(logs);
  const ms = Date.now() - started;
  if (run.trace) run.trace.ms = ms;
  const log = out.notes.length ? JSON.stringify(out.notes.map((n) => `${n.action} ${n.key} ${n.problem}`)) : '짚은 곳 없음';
  if (error) console.warn(`[report_review] ${what} ${ms}ms, AI 재검토 못 함(${error}), 규칙: ${log}`);
  else console.info(`[report_review] ${what} ${ms}ms, ${log}`);
  return { value: out.value, review: { at: new Date().toISOString(), ms, notes: out.notes, ...(error ? { error, tries: (run.tries ?? 0) + (called ? 1 : 0) } : {}) } };
}

/** 지수의 기간 등락: 증시 표(뉴욕 포함), 없는 지수는 한국은행 일별 값으로 */
export async function reviewPeriods(o: Pick<Outlook, 'markets'>, date: string): Promise<IndexPeriod[]> {
  const notes = await indexPeriodsAt(`${date}T12:00:00+09:00`);
  return [...notes, ...marketPeriods(o.markets ?? [], date).filter((p) => !notes.some((n) => n.name === p.name))];
}

/** 연준·한국은행이 가장 최근에 기준금리를 바꾼 방향(core/rate-way). 쓰는 지시와 재검토가 같이 쓴다. 못 받으면 빈 것 */
export const ratesNow = (): Promise<RateNow> => fetchRateNow({ fredKey: env.fredKey, ecosKey: env.ecosKey, today: kstDate(new Date()) });

const factLines = (periods: readonly IndexPeriod[] | undefined, prev: readonly string[] = [], rates?: RateNow) => {
  const week = periodLine(periods ?? []);
  const rate = rateNowLine(rates);
  return [...(week ? [week] : []), ...prev, ...(rate ? [rate] : [])];
};

/** 이번 주 일정(headline·일정·지난주 결과·지난주 시장). review를 붙여 돌려준다 */
export async function reviewOutlook(o: Outlook, given: OutlookReviewContext, run: ReviewRun): Promise<Outlook> {
  const ctx = { ...given, rates: given.rates ?? (await ratesNow()) };
  const prev = o.events.flatMap((e, i) => (e.expectPrev && ctx.prevTrusted?.has(i) ? [`일정 ${i + 1} ${e.title}: 직전 값 ${e.expectPrev}(미국 통계 원자료)`] : []));
  const r = await review(`${o.start} 이번 주 일정`, o, { system: OUTLOOK_REVIEW_SYSTEM, source: ctx.source, facts: factLines(ctx.periods, prev, ctx.rates) }, run, (ask) => reviewOutlookWith(o, ctx, ask));
  // 못 한 재검토는 같은 자료로 다시 한다(core OutlookReview.source)
  return { ...r.value, review: reviewDue(r.review) ? { ...r.review, source: ctx.source } : r.review };
}

export async function reviewDeep(d: OutlookDeep, given: DeepReviewContext, run: ReviewRun): Promise<OutlookDeep> {
  const ctx = { ...given, rates: given.rates ?? (await ratesNow()) };
  const prev = ctx.prevTrusted && d.expectPrev ? [`직전 값 ${d.expectPrev}(미국 통계 원자료)`] : [];
  const r = await review(`딥리서치 '${ctx.event.title.slice(0, 24)}'`, d, { system: OUTLOOK_REVIEW_SYSTEM, source: ctx.source, facts: factLines(ctx.periods, prev, ctx.rates) }, run, (ask) => reviewDeepWith(d, ctx, ask));
  return { ...r.value, review: r.review };
}

/** 결과. value가 null이면 아직 결과가 아니거나 결과 한 줄을 바로잡을 수 없다(blocked에 까닭) */
export async function reviewResult(x: OutlookResult, given: ResultReviewContext, run: ReviewRun): Promise<{ value: OutlookResult | null; review: OutlookReview; blocked?: { at: string; headline: string; problem: string } }> {
  const ctx = { ...given, rates: given.rates ?? (await ratesNow()) };
  const r = await review<OutlookResult | null>(`결과 '${ctx.event.title.slice(0, 24)}'`, x, { system: `${OUTLOOK_REVIEW_SYSTEM}\n\n${RESULT_REVIEW_RULE}`, source: ctx.source, facts: factLines(undefined, [], ctx.rates) }, run, (ask) => reviewResultWith(x, ctx, ask));
  if (r.value) return { value: { ...r.value, review: r.review }, review: r.review };
  const why = r.review.notes.find((n) => n.key === 'headline' && n.action === 'dropped');
  return { value: null, review: r.review, blocked: { at: r.review.at, headline: x.headline, problem: why?.problem ?? '결과 한 줄을 바로잡지 못함' } };
}
