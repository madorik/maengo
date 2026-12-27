import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import type { IndexPeriod } from '@maengo/core/index-period';
import type { RateNow } from '@maengo/core/rate-way';
import { applyScriptReview, periodFixes, rateProblems, SCRIPT_REVIEW_SCHEMA, SCRIPT_REVIEW_SYSTEM, scriptProblemsOf, scriptReviewPrompt, scriptSentences, scriptTrustProblems, type ScriptReview, type ScriptReviewNote } from '../script-review';
import { trustScore, type Trust } from '@maengo/core/trust';
import { trustActions } from '../briefing-review';
import { openAiKey, openaiJson } from './openai';
import { measureTrust, type TrustAsk } from './trust';

// 앵커 원고 재검토의 AI 부분(2026-12-26, 까닭과 규칙은 lib/script-review.ts). 공통 원고를 쓴 직후 저장·음성 만들기 전에 한 번(anchor.ts sharedAnchor).
// 브리핑마다 한 번이라 하루 두 번. 못 하면(키 없음·AI 실패·시간 초과) 쓴 원고 그대로 두고 기록에 까닭을 남긴다

const REVIEW_MS = 35_000;

export type ScriptReviewAsk = (req: { system: string; user: string; schema: typeof SCRIPT_REVIEW_SCHEMA }) => Promise<unknown>;

const defaultAsk: ScriptReviewAsk = (req) => {
  const apiKey = openAiKey();
  if (!apiKey) return Promise.reject(new Error('OpenAI 키 없음'));
  return openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.insight, kind: 'anchor_review', system: req.system, user: req.user, schema: req.schema, name: 'script_review', timeoutMs: REVIEW_MS, effort: 'medium' });
};

/**
 * source는 원고를 쓸 때 준 자료 글(core briefingScriptPrompt), day는 날짜 줄(briefing-insight dayLine), periods는 지수의 한 주 등락(market-tape indexPeriods).
 * 기간 등락은 AI 앞뒤로 규칙이 고치고, AI 재검토를 못 해도 이것은 한다
 */
export async function reviewScript(given: string[], source: string, day: string, opts: { periods?: readonly IndexPeriod[]; rates?: RateNow; ask?: ScriptReviewAsk } = {}): Promise<{ paragraphs: string[]; review: ScriptReview }> {
  const started = Date.now();
  const ask = opts.ask ?? defaultAsk;
  const periods = opts.periods ?? [];
  const first = periodFixes(given, periods, source);
  const paragraphs = first.paragraphs;
  const stamp = () => ({ at: new Date().toISOString(), ms: Date.now() - started });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      ask({ system: SCRIPT_REVIEW_SYSTEM, user: scriptReviewPrompt(paragraphs, source, day), schema: SCRIPT_REVIEW_SCHEMA }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`재검토 시간 초과 ${REVIEW_MS}ms`)), REVIEW_MS);
      }),
    ]);
    const out = applyScriptReview(paragraphs, rateProblems(paragraphs, source, scriptProblemsOf(raw, paragraphs), opts.rates), source);
    const last = periodFixes(out.paragraphs, periods, source);
    const notes = [...first.notes, ...out.notes, ...last.notes];
    console.info('[anchor] 원고 재검토', `${Date.now() - started}ms`, notes.length ? JSON.stringify(notes.map((n) => `${n.action} ${n.key} ${n.problem}`)) : '짚은 곳 없음');
    return { paragraphs: last.paragraphs, review: { ...stamp(), notes } };
  } catch (e) {
    const error = String((e as Error)?.message ?? e).slice(0, 160);
    console.warn('[anchor] 원고 재검토 못 함, 규칙으로만 고침', error);
    // AI가 못 봐도 금리 방향이 반대인 문장은 뺀다
    const out = applyScriptReview(paragraphs, rateProblems(paragraphs, source, [], opts.rates), source);
    return { paragraphs: out.paragraphs, review: { ...stamp(), notes: [...first.notes, ...out.notes], error } };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 재검토까지 마친 원고의 신뢰 점수(2026-12-27, @maengo/core/trust). 문장마다 근거를 찾아, 없는 문장은 고치거나 뺀다. 못 재면 원고 그대로.
 * source는 소식과 서버 숫자만(이슈 줄은 AI가 쓴 글이라 근거로 치지 않는다, anchor.ts scriptGround), full은 원고를 쓸 때 준 자료 전체(거르기용)
 */
export async function groundScript(
  given: string[],
  source: string,
  full: string,
  day: string,
  opts: { periods?: readonly IndexPeriod[]; rates?: RateNow; ask?: TrustAsk } = {},
): Promise<{ paragraphs: string[]; trust: Trust; notes: ScriptReviewNote[] }> {
  const items = [...scriptSentences(given)].map(([key, text]) => ({ key, text }));
  const trust = await measureTrust(items, source, day, opts.ask);
  const problems = scriptTrustProblems(trust);
  const out = applyScriptReview(given, problems.length ? rateProblems(given, full, problems, opts.rates) : [], full);
  const last = out.notes.length ? periodFixes(out.paragraphs, opts.periods ?? [], full) : { paragraphs: out.paragraphs, notes: [] };
  console.info('[trust] 앵커 원고', trust.error ? `못 잼 ${trust.error}` : `${trustScore(trust)}점 ${trust.total}문장 중 ${trust.confirmed}문장`, JSON.stringify(trust.open.map((o) => `${o.key} ${o.why}`)));
  return { paragraphs: last.paragraphs, trust: trustActions(trust, out.notes, (k) => `원고 ${k}`), notes: [...out.notes, ...last.notes] };
}
