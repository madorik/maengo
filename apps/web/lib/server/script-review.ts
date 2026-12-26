import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { applyScriptReview, rateProblems, SCRIPT_REVIEW_SCHEMA, SCRIPT_REVIEW_SYSTEM, scriptProblemsOf, scriptReviewPrompt, type ScriptReview } from '../script-review';
import { openAiKey, openaiJson } from './openai';

// 앵커 원고 재검토의 AI 부분(2026-12-26, 까닭과 규칙은 lib/script-review.ts). 공통 원고를 쓴 직후 저장·음성 만들기 전에 한 번(anchor.ts sharedAnchor).
// 브리핑마다 한 번이라 하루 두 번. 못 하면(키 없음·AI 실패·시간 초과) 쓴 원고 그대로 두고 기록에 까닭을 남긴다

const REVIEW_MS = 35_000;

export type ScriptReviewAsk = (req: { system: string; user: string; schema: typeof SCRIPT_REVIEW_SCHEMA }) => Promise<unknown>;

const defaultAsk: ScriptReviewAsk = (req) => {
  const apiKey = openAiKey();
  if (!apiKey) return Promise.reject(new Error('OpenAI 키 없음'));
  return openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.insight, kind: 'anchor_review', system: req.system, user: req.user, schema: req.schema, name: 'script_review', timeoutMs: REVIEW_MS, effort: 'medium' });
};

/** source는 원고를 쓸 때 준 자료 글(core briefingScriptPrompt), day는 날짜 줄(briefing-insight dayLine) */
export async function reviewScript(paragraphs: string[], source: string, day: string, ask: ScriptReviewAsk = defaultAsk): Promise<{ paragraphs: string[]; review: ScriptReview }> {
  const started = Date.now();
  const stamp = () => ({ at: new Date().toISOString(), ms: Date.now() - started });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = await Promise.race([
      ask({ system: SCRIPT_REVIEW_SYSTEM, user: scriptReviewPrompt(paragraphs, source, day), schema: SCRIPT_REVIEW_SCHEMA }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`재검토 시간 초과 ${REVIEW_MS}ms`)), REVIEW_MS);
      }),
    ]);
    const out = applyScriptReview(paragraphs, rateProblems(paragraphs, source, scriptProblemsOf(raw, paragraphs)), source);
    console.info('[anchor] 원고 재검토', `${Date.now() - started}ms`, out.notes.length ? JSON.stringify(out.notes.map((n) => `${n.action} ${n.key} ${n.problem}`)) : '짚은 곳 없음');
    return { paragraphs: out.paragraphs, review: { ...stamp(), notes: out.notes } };
  } catch (e) {
    const error = String((e as Error)?.message ?? e).slice(0, 160);
    console.warn('[anchor] 원고 재검토 못 함, 쓴 그대로', error);
    return { paragraphs, review: { ...stamp(), notes: [], error } };
  } finally {
    clearTimeout(timer);
  }
}
