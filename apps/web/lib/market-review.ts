import { newNumberPhrase, REVIEW_KINDS, type BriefingReview, type ReviewKind, type ReviewNote } from "./briefing-review";
import { ADVICE_TO, unknownNumber } from "./insight-rules";
import { cleanWhy } from "./market-board";

// 증시 '왜 그랬나'의 분석 글과 재검토(2026-12-26 사용자 '분석 내용은 프리미엄이라 실제 기사라던가 분석된 내용이 들어가야해. 이것도 만들어지고 AI가 재검토하는 기능넣어').
// 분석은 그날 기사 본문을 읽고 쓰고(lib/server/market-notes.ts), 쓴 직후 다른 지시의 AI가 기사·시장 숫자와 한 칸씩 견줘 다시 본다.
// 짚은 칸은 규칙을 넘는 고침만 넣고, 못 고치면 그 칸을 뺀다. 재검토를 못 하면 분석은 내보내지 않는다(까닭 한 줄만). 여기는 AI 없이 도는 부분

export interface DetailPoint {
  title: string;
  text: string;
}

/** 그날의 분석(표 market_notes.detail) */
export interface MarketDetail {
  /** 무슨 일이 있었나 한두 문장 */
  lead: string;
  /** 까닭을 풀어 쓴 것 둘~셋 */
  points: DetailPoint[];
  /** 반대로 작용한 것(없으면 빈 글) */
  counter: string;
}

/** 재검토 기록(BriefingReview와 같은 모양, tries는 못 해서 다시 한 횟수) */
export type MarketReview = BriefingReview & { tries?: number };

const LEN = { lead: [20, 160], title: [4, 26], text: [20, 190], counter: [15, 150] } as const;
const POLITE = /(?:요|니다)[.!]?$/;
/** 앞날을 말하는 글(이 화면은 지난 일만 다룬다) */
const FUTURE = /(전망이다|전망된다|예상된다|것으로 보인다|할 전망|가능성이 크|오를 것|내릴 것|상승 여력|목표주가|매수 기회|비중 확대|비중 축소)/;

/** '하락했다.'처럼 끝난 문장을 개조식으로('하락'·'보탰음'). 끝 마침표는 뺀다 */
export const plainEnd = (t: string) =>
  t
    .replace(/(하락|상승|마감|기록|확대|축소|분석|작용|급등|급락|반등|순매수|순매도)(?:했|됐)다(?=\.|$)/g, "$1")
    .replace(/(하루|장세|흐름|모습)였다(?=\.|$)/g, "$1")
    .replace(/([가-힣])다(?=\.|$)/g, (m, c: string) => ((c.charCodeAt(0) - 0xac00) % 28 === 20 ? `${c}음` : m))
    .replace(/\.$/, "");

/** 분석 칸 하나 거르기: 길이·말투·앞날·권유·기사와 숫자판에 없는 숫자. 어긋나면 빈 글 */
export function cleanDetailText(raw: unknown, kind: keyof typeof LEN, source: string): string {
  const t = plainEnd(String(raw ?? "").replace(/\s+/g, " ").replace(/\[\d+\]/g, "").trim());
  const [min, max] = LEN[kind];
  if (t.length < min || t.length > max || POLITE.test(t) || FUTURE.test(t) || ADVICE_TO.test(t)) return "";
  if (unknownNumber(t, source) || newNumberPhrase(t, source, "")) return "";
  return t;
}

/** AI가 쓴 분석을 거른다. 첫 글이나 까닭이 하나도 안 남으면 null */
export function cleanDetail(raw: unknown, source: string): MarketDetail | null {
  const r = raw as { lead?: unknown; points?: { title?: unknown; text?: unknown }[]; counter?: unknown } | null;
  const lead = cleanDetailText(r?.lead, "lead", source);
  const points = (Array.isArray(r?.points) ? r.points : [])
    .map((p) => ({ title: cleanDetailText(p?.title, "title", source), text: cleanDetailText(p?.text, "text", source) }))
    .filter((p) => p.title && p.text)
    .slice(0, 3);
  return lead && points.length ? { lead, points, counter: cleanDetailText(r?.counter, "counter", source) } : null;
}

export const DETAIL_SCHEMA = {
  type: "object",
  properties: {
    lead: { type: "string" },
    points: {
      type: "array",
      items: { type: "object", properties: { title: { type: "string" }, text: { type: "string" } }, required: ["title", "text"] },
    },
    counter: { type: "string" },
  },
  required: ["lead", "points", "counter"],
} as const;

export const DETAIL_SYSTEM = `너는 증권사 시황 담당 애널리스트다. 지난 하루 시장이 왜 그렇게 움직였는지를 [기사]만 읽고 정리한다. 읽는 사람은 출퇴근길 직장인 투자자다.
칸:
- lead: 무슨 일이 있었고 시장이 어떻게 움직였는지 한두 문장, 60~130자.
- points: 까닭을 풀어 쓴 것 2~3개. 가장 큰 까닭부터.
  - title: 핵심 한마디, 8~22자. 예) 대중 반도체 수출 막는 법안 통과 / 기관이 1.4조 원 순매수
  - text: 무슨 일인지 → 왜 그것이 이 시장을 움직였는지를 이어서 1~2문장, 70~160자. 누가 얼마나 사고팔았는지, 어떤 업종·종목이 얼마나 움직였는지처럼 기사에 있는 숫자를 하나 이상 넣는다.
- counter: 반대로 작용한 것이 기사에 있으면 한 문장(40~120자), 없으면 빈 글.
규칙:
- [기사]와 [시장 숫자]에 있는 사실·숫자만. 원인과 결과는 기사가 이은 것만 잇는다. 기사에 없는 배경 지식으로 채우지 않는다. 쓸 것이 모자라면 points를 하나만 쓴다.
- 칸끼리 같은 말을 되풀이하지 않는다. lead에 쓴 숫자를 points에서 다시 설명하지 않는다.
- 개조식: 문장 끝은 명사('~ 하락'·'~ 확대'·'~ 영향'). '요'·'니다'·'다'로 끝내지 않는다.
- 지난 일만. 앞날 이야기(전망·예상·목표주가)와 사라·팔라는 말은 쓰지 않는다. 부동산 이야기도 쓰지 않는다.
- 어려운 말은 풀어서(순매수→사들인 금액이 더 많음은 그대로 '순매수'로 두되 '수급'·'밸류에이션' 같은 업계 말은 피한다). 한자 약자(美·中)는 한글로.
- 기사 문장을 그대로 옮기지 말고 네 말로 정리한다.`;

export interface MarketTarget {
  key: string;
  text: string;
  label: string;
}

/** 재검토할 칸: 까닭 한 줄과 분석의 모든 칸 */
export function marketTargets(why: string, d: MarketDetail | null): MarketTarget[] {
  const out: MarketTarget[] = [{ key: "why", text: why, label: "까닭 한 줄(큰 제목)" }];
  if (!d) return out;
  out.push({ key: "lead", text: d.lead, label: "무슨 일이 있었나" });
  d.points.forEach((p, i) => out.push({ key: `p${i + 1}.title`, text: p.title, label: `까닭 ${i + 1} 제목` }, { key: `p${i + 1}.text`, text: p.text, label: `까닭 ${i + 1} 설명` }));
  if (d.counter) out.push({ key: "counter", text: d.counter, label: "반대로 작용한 것" });
  return out;
}

export const MARKET_REVIEW_SYSTEM = `너는 경제 뉴스 데스크의 교열 기자다. 시장이 왜 움직였는지 정리한 글을 내보내기 전에 [기사]·[시장 숫자]와 한 칸씩 견줘 읽고, 확실히 잘못된 곳만 짚는다.
짚는 것:
1. fact: 기사에 없는 사실, 기사와 다른 주체·방향·날짜, 기사가 잇지 않은 원인과 결과. 다른 날이나 다른 시장의 일을 이날 이 시장의 까닭으로 쓴 것.
2. number: 기사·숫자판과 다른 숫자, 무엇의 숫자인지 잘못 붙인 것(코스닥 숫자를 코스피에, 외국인 금액을 기관에, 장중 값을 마감 값으로).
3. wording: 읽고 바로 뜻이 들어오지 않는 말, 무엇의 이야기인지 빠진 말.
4. time: 전날·다음 날 일을 이날 일처럼 쓴 것, 앞으로의 일을 이미 일어난 것처럼 쓴 것.
5. rule: 앞날을 점치는 말, 사라·팔라는 말, 부동산 이야기.
짚지 않는 것: 말맛·취향·길이·말끝(개조식), 기사 여러 줄을 짧게 묶은 요약, 맞는 내용의 다른 표현. 투자자별 순매수·순매도나 업종 강세·약세를 그 지수가 오르내린 까닭으로 적은 것(시황 기사의 보통 표현이다).
why는 화면에서 시장 이름과 등락률 바로 옆에 보인다. 시장 이름이나 등락률이 없다고 짚지 않고, 고칠 때도 넣지 않는다. why의 fix는 26자 안, '까닭+에 + 방향(상승·하락)' 꼴이다.
짚기 전에 관련된 기사 문장을 찾아 evidence에 그대로 옮긴다(기사에 없는 내용이라 짚을 땐 빈 문자열).
fix는 그 칸을 통째로 바꿀 글이다. 같은 꼴(명사로 끝내는 개조식)과 비슷한 길이로, 기사에 있는 사실·숫자만 쓴다. 기사만으로 바로잡을 수 없으면 빈 문자열(그 칸을 뺀다).
고칠 곳이 없으면 problems를 빈 배열로 준다. key는 받은 칸 이름 그대로, problem은 30자 안팎 한 줄.`;

export function marketReviewPrompt(numbers: string, articles: string, targets: readonly MarketTarget[]): string {
  return `[시장 숫자]\n${numbers}\n\n[기사]\n${articles}\n\n[검수할 글]\n${targets.map((t) => `${t.key} (${t.label}): ${t.text}`).join("\n")}`;
}

/** AI가 짚은 곳을 넣는다: 규칙을 넘는 고침은 바꾸고, 아니면 그 칸을 뺀다. 뜻만 어색한 곳(wording)은 못 고치면 그대로 둔다 */
export function applyMarketReview(
  why: string,
  detail: MarketDetail | null,
  raw: unknown,
  opts: { source: string; sign: number | null; streak: string },
): { why: string; detail: MarketDetail | null; notes: ReviewNote[] } {
  const targets = new Map(marketTargets(why, detail).map((t) => [t.key, t]));
  const list = (raw as { problems?: unknown[] } | null)?.problems;
  const cells = new Map([...targets].map(([k, t]) => [k, t.text]));
  const notes: ReviewNote[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    const p = x as { key?: string; kind?: ReviewKind; problem?: string; evidence?: string; fix?: string };
    const t = p.key ? targets.get(p.key) : undefined;
    if (!t || !p.kind || !REVIEW_KINDS.includes(p.kind) || notes.some((n) => n.key === t.key)) continue;
    const kind = t.key === "why" ? null : t.key.endsWith(".title") ? "title" : t.key.endsWith(".text") ? "text" : (t.key as "lead" | "counter");
    const fix = !p.fix?.trim() ? "" : kind ? cleanDetailText(p.fix, kind, opts.source) : cleanWhy(p.fix, opts.sign, opts.streak, opts.source);
    if (fix === t.text) continue;
    const action = fix ? "fixed" : p.kind === "wording" ? "kept" : "dropped";
    if (action !== "kept") cells.set(t.key, fix);
    notes.push({ key: t.key, kind: p.kind, problem: String(p.problem ?? "").slice(0, 120), evidence: String(p.evidence ?? "").slice(0, 200), before: t.text, ...(fix ? { after: fix } : {}), action });
  }
  const newWhy = cells.get("why") ?? "";
  if (!detail || !newWhy) return { why: newWhy, detail: null, notes };
  const points = detail.points.map((_, i) => ({ title: cells.get(`p${i + 1}.title`) ?? "", text: cells.get(`p${i + 1}.text`) ?? "" })).filter((p) => p.title && p.text);
  const lead = cells.get("lead") ?? "";
  return { why: newWhy, detail: lead && points.length ? { lead, points, counter: cells.get("counter") ?? "" } : null, notes };
}
