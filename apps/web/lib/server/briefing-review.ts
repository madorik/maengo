import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { slotName } from '@maengo/core/sections';
import type { IndexPeriod, WrongWeek } from '@maengo/core/index-period';
import { REVIEW_SCHEMA, REVIEW_SYSTEM, applyReview, fixFlowPeriods, periodProblems, problemsOf, reviewPrompt, reviewTargets, wrongWeeks, type BriefingReview, type ReviewItem, type ReviewNote } from '../briefing-review';
import type { TodayData } from '../types';
import type { BriefingInsight } from './briefing-insight';
import { openAiKey, openaiJson } from './openai';

// 브리핑 검수의 AI 부분(2026-12-26, 까닭과 규칙은 lib/briefing-review.ts). 공통 브리핑을 만든 직후 저장·알림 전에 한 번(briefing-insight make).
// 쓰는 쪽과 같은 gpt-6-luna지만 지시가 다르다: 새로 쓰지 않고 소식 원문·시장 숫자와 견줘 잘못만 짚는다(생각 수준 medium, 한 번 약 ₩3).
// 첫 알림이 이것을 기다리니 REVIEW_MS 안에 못 끝나면 만든 그대로 내보낸다(검수 기록에 까닭을 남긴다)

/** 검수를 기다리는 최대 시간. 첫 알림·첫 화면이 이만큼 늦어질 수 있다(분석 만들기 약 10~12초 + 검수 가운데 13초, 배송이 첫 분석을 70초까지 기다린다 deliveries INSIGHT_LEAD_MS) */
const REVIEW_MS = 35_000;

/** 검수 AI 호출(시험은 사용 기록을 남기지 않는 호출을 넘긴다, scripts/eval-review.ts) */
export type ReviewAsk = (req: { system: string; user: string; schema: typeof REVIEW_SCHEMA }) => Promise<unknown>;

export interface ReviewInput {
  items: TodayData['items'];
  /** 숫자를 소식 글처럼 인정하는 서버 글(시장 숫자·숫자판·일정·결과, make의 known과 같은 것) */
  known: string[];
  date: string;
  pm: boolean;
  /** 지시문 첫 줄(briefing-insight dayLine: 날짜·요일·장이 쉬는지) */
  dayLine: string;
  /** 퇴근길이면 오늘 출근길에 다룬 이슈 */
  amFlows?: { title: string; text: string }[];
  /** 권유 거르기(briefing-insight advises) */
  advises: (text: string) => boolean;
  /** 지수의 한 주·한 달·올해 등락(market-tape indexPeriods). 소식이 틀려도 우리 종가로 고친다 */
  periods?: readonly IndexPeriod[];
  /** 쉬는 날 뒤 첫 출근길이면 쉬기 시작한 날(briefing-insight reopenSince) */
  since?: string;
  ask?: ReviewAsk;
}

const defaultAsk: ReviewAsk = (req) => {
  const apiKey = openAiKey();
  if (!apiKey) return Promise.reject(new Error('OpenAI 키 없음'));
  return openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.insight, kind: 'insight_review', system: req.system, user: req.user, schema: req.schema, name: 'briefing_review', timeoutMs: REVIEW_MS, effort: 'medium' });
};

/** 소식을 검수용 글로(제목·요약·본문) */
export function reviewItems(items: TodayData['items']): ReviewItem[] {
  return items.map((i) => ({ id: i.clusterId, title: i.title, text: [i.short, ...i.body].join(' ') }));
}

/**
 * AI 없이 고치는 것: 기간 등락이 우리 종가와 다르면 바꾸거나 뺀다(2026-12-27). AI 검수 앞뒤로 한 번씩(검수가 소식의 틀린 값을 되살릴 수 있다),
 * AI 검수를 못 해도 이것은 한다
 */
function fixByRules(insight: BriefingInsight, input: ReviewInput, items: ReviewItem[], before: readonly WrongWeek[] = []): { insight: BriefingInsight; notes: ReviewNote[] } {
  const periods = input.periods ?? [];
  if (!periods.length) return { insight, notes: [] };
  // 처음 글에서 틀린 것으로 밝혀진 숫자는 검수 뒤에도 기억한다(제목만 고쳐지고 다른 칸에 같은 숫자가 남는다)
  const known = [...wrongWeeks(insight, periods), ...before];
  const got = applyReview(insight, periodProblems(insight, periods, known), { items, known: input.known.join(' '), advises: input.advises, date: input.date, since: input.since });
  const flows = got.insight.flows.map((f) => fixFlowPeriods(f, periods, known));
  const more = flows.flatMap((f, i): ReviewNote[] => (f.notes.length ? [{ key: `f${i + 1}.칸`, kind: 'number', problem: f.notes.join(', ').slice(0, 80), before: got.insight.flows[i]!.title, action: 'fixed' }] : []));
  return { insight: more.length ? { ...got.insight, flows: flows.map((f) => f.flow) } : got.insight, notes: [...got.notes, ...more] };
}

/**
 * 다 만든 브리핑을 한 번 더 읽고 고친다. 짚은 곳이 없으면 글은 그대로, 검수 기록(review)만 붙인다.
 * 검수를 못 하면(키 없음·AI 실패·시간 초과) 글은 그대로 두고 기록에 까닭을 남긴다
 */
export async function reviewBriefing(given: BriefingInsight, input: ReviewInput): Promise<BriefingInsight> {
  const started = Date.now();
  const items = reviewItems(input.items);
  const first = fixByRules(given, input, items);
  const insight = first.insight;
  const targets = reviewTargets(insight);
  const ask = input.ask ?? defaultAsk;
  const done = (x: BriefingInsight, review: Omit<BriefingReview, 'at' | 'ms'>): BriefingInsight => ({ ...x, review: { at: new Date().toISOString(), ms: Date.now() - started, ...review } });
  if (!targets.length) return insight;
  try {
    const user = reviewPrompt({ dayLine: input.dayLine, slot: slotName(input.pm ? 'pm' : 'am', input.date), items, known: input.known.filter(Boolean), amFlows: input.amFlows, targets });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raw = await Promise.race([
      ask({ system: REVIEW_SYSTEM, user, schema: REVIEW_SCHEMA }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`검수 시간 초과 ${REVIEW_MS}ms`)), REVIEW_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    const problems = problemsOf(raw, targets);
    const ai = applyReview(insight, problems, { items, known: input.known.join(' '), advises: input.advises, date: input.date, since: input.since });
    const last = fixByRules(ai.insight, input, items, wrongWeeks(given, input.periods ?? []));
    const notes = [...first.notes, ...ai.notes, ...last.notes];
    const out = done(last.insight, { notes });
    console.info('[review] 검수', `${Date.now() - started}ms`, notes.length ? JSON.stringify(notes.map((n) => `${n.action} ${n.key} ${n.problem}`)) : '짚은 곳 없음');
    return out;
  } catch (e) {
    const error = String((e as Error)?.message ?? e).slice(0, 160);
    console.warn('[review] 검수 못 함, 만든 그대로', error);
    return done(insight, { notes: first.notes, error });
  }
}
