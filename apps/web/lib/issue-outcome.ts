// 이슈 시트 '다음에 볼 것'·'결과에 따라'의 마지막 손질(2026-12-27 사용자 '응 세 가지 다 고쳐'). 규칙은 @maengo/core/issue-watch, 여기는 브리핑 글 모양에 맞춰 적용만 한다.
// ① 공식 발표 날짜를 한국 날짜로 ② 그 이슈와 이어지지 않는 지표는 확인거리에서 뺌 ③ 조건을 되풀이한 갈래는 칸째 뺌. 순수 함수라 시험(lib/__tests__/issue-outcome.test.ts)으로 지킨다
import { alignOfficialDates, branchFault, branchOffTopic, watchFitsIssue, watchIndicator } from "@maengo/core/issue-watch";
import { isFarWatch, UNCHECKABLE_EVENT } from "@maengo/core/calendar";
import { isElsewhere } from "@maengo/core/places";
import type { SectorSpot } from "@maengo/core/event-record";
import type { BriefingInsight } from "./server/briefing-insight";

type Flow = BriefingInsight["flows"][number];
type Releases = readonly { id: number; date: string }[];

/** 우리가 쓴 글 칸만(기사 제목이 든 story·more·markets는 건드리지 않는다) */
const TEXT_KEYS = ["title", "text", "claim", "fact", "effect", "figureNote", "counter", "numberNote", "reasons", "watch", "points", "analysis", "numbers", "branches", "checklist"] as const;

const deep = (v: unknown, fn: (t: string) => string): unknown =>
  typeof v === "string" ? fn(v) : Array.isArray(v) ? v.map((x) => deep(x, fn)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, fn)])) : v;

/** 흐름 글 속 공식 발표 날짜를 한국 날짜로 */
export function fixFlowDates(flow: Flow, date: string, releases: Releases = []): Flow {
  const next = { ...flow } as Record<string, unknown>;
  let changed = false;
  for (const k of TEXT_KEYS) {
    if (next[k] === undefined) continue;
    const v = deep(next[k], (t) => alignOfficialDates(t, date, releases));
    if (JSON.stringify(v) === JSON.stringify(next[k])) continue;
    next[k] = v;
    changed = true;
  }
  return changed ? (next as unknown as Flow) : flow;
}

/** 큰 제목·알림·아래 한 줄까지 */
export function fixInsightDates(x: BriefingInsight, date: string, releases: Releases = []): BriefingInsight {
  const one = (t: string) => alignOfficialDates(t, date, releases);
  return {
    ...x,
    headline: one(x.headline),
    ...(x.push ? { push: one(x.push) } : {}),
    ...(x.pushNote ? { pushNote: one(x.pushNote) } : {}),
    ...(x.lead ? { lead: { ...x.lead, fact: one(x.lead.fact) } } : {}),
    ...(x.checks ? { checks: x.checks.map((c) => ({ ...c, text: one(c.text) })) } : {}),
    flows: x.flows.map((f) => fixFlowDates(f, date, releases)),
  };
}

/** 무역·수출통제 이슈에 연준 의사록·금리 결정을 붙이지 않는다. 소식 본문에 '뉴욕 증시'가 스치기만 해도 이어진다고 봐서, 이때는 우리가 쓴 줄에 금리 말이 있어야 한다(12-28 아침 연습 '미중 반도체 갈등 재점화'에 '12월 31일 의사록') */
const TRADE_ISSUE = /수출\s?통제|통제법|무역|관세|미중|제재/;
const RATE_SAID = /금리|연준|국채|물가|긴축|통화정책/;
const rateOnTrade = (watch: string, own: string): boolean => ["fomc", "minutes", "bok", "boj"].includes(watchIndicator(watch) ?? "") && TRADE_ISSUE.test(own) && !RATE_SAID.test(own);

/** 그 이슈와 이어지지 않는 지표·두 달 넘게 남은 일·결과가 밖으로 나오지 않는 일(회사 전략회의·분양)을 확인거리에서 뺀다(뒤 둘은 date를 줄 때). 첫 확인거리가 바뀌면 그것으로 쓴 갈래도 뺀다. source: 그 흐름의 소식 글 */
export function fitFlowWatch(flow: Flow, source: string, date?: string): Flow {
  const watch = flow.watch ?? [];
  if (!watch.length) return flow;
  const issue = `${flow.title} ${flow.claim ?? flow.text} ${flow.fact ?? ""} ${source}`;
  const own = `${flow.title} ${flow.claim ?? flow.text} ${flow.fact ?? ""} ${flow.effect ?? ""}`;
  const keep = watch.map((w) => watchFitsIssue(w, issue, flow.kind === "market") && !rateOnTrade(w, own) && !(date && (isFarWatch(w, date) || UNCHECKABLE_EVENT.test(w) || isElsewhere(w))));
  if (keep.every(Boolean)) return flow;
  const next: Flow = { ...flow, watch: watch.filter((_, i) => keep[i]) };
  if (flow.watchDates) next.watchDates = flow.watchDates.filter((_, i) => keep[i]);
  if (!keep[0]) delete next.branches;
  return next;
}

/** 쓸 수 없는 갈래(조건을 되풀이한 말·반응할 곳이 없는 말)는 칸째 뺀다. 뺀 까닭을 함께 준다(만드는 쪽이 한 번 다시 쓰게 한다) */
export function settleBranches(flow: Flow, sectors?: readonly SectorSpot[]): { flow: Flow; fault: string | null } {
  if (!flow.branches) return { flow, fault: null };
  const fault = flow.watch?.length ? (branchOffTopic(flow.watch[0], flow.branches) ?? branchFault(flow.branches, sectors)) : "확인거리 없음";
  if (!fault) return { flow, fault: null };
  const next = { ...flow };
  delete next.branches;
  return { flow: next, fault };
}

export const eventKey = (w: string | undefined): string => watchIndicator(w ?? "") ?? (w ?? "").replace(/\d{1,2}월\s?\d{1,2}일/g, "").replace(/[\s·,.]|미국|한국|공개|발표|결과|여부/g, "");
/** 같은 일정으로 갈린 갈래는 앞선 이슈 하나에만(12-26 퇴근길: 의사록 갈래가 두 이슈에 거의 그대로) */
export function dropRepeatedBranches(flows: Flow[]): Flow[] {
  const seen = new Set<string>();
  return flows.map((f) => {
    if (!f.branches) return f;
    const key = eventKey(f.watch?.[0]);
    if (!key || !seen.has(key)) {
      if (key) seen.add(key);
      return f;
    }
    const next = { ...f };
    delete next.branches;
    return next;
  });
}
