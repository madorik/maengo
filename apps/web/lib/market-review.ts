import { tidyAmount } from "@maengo/core/amount";
import { fixPeriods, type IndexPeriod } from "@maengo/core/index-period";
import { repeatsLine } from "@maengo/core/overlap";
import { neutralRate, rateClash, rateProblem, type RateNow } from "@maengo/core/rate-way";
import { WRITTEN_WORDS } from "@maengo/core/said";
import { withSubjectYear } from "@maengo/core/subject-year";
import { newNumberPhrase, REVIEW_KINDS, reviewSchema, type BriefingReview, type ReviewKind, type ReviewNote } from "./briefing-review";
import { ADVICE_TO, levelMismatch, unknownNumber } from "./insight-rules";
import { cleanWhy, type MarketKey } from "./market-board";

// 증시 '왜 그랬나'의 분석 글과 재검토(2026-12-26 사용자 '분석 내용은 프리미엄이라 실제 기사라던가 분석된 내용이 들어가야해. 이것도 만들어지고 AI가 재검토하는 기능넣어').
// 분석은 그날 기사 본문을 읽고 쓰고(lib/server/market-notes.ts), 쓴 직후 다른 지시의 AI가 기사·시장 숫자와 한 칸씩 견줘 다시 본다.
// 짚은 칸은 규칙을 넘는 고침만 넣고, 못 고치면 그 칸을 뺀다. 재검토를 못 하면 분석은 내보내지 않는다(까닭 한 줄만). 여기는 AI 없이 도는 부분
// 2026-12-27 사용자 '정합성 검증하고 분석 논리가 타당해야해' → 재검토를 두 겹으로: ① 규칙이 숫자·방향·연속 일수·기간 등락을 서버 숫자와 맞춰 보고(marketProblems)
// ② AI가 사실에 더해 논리(logic)와 앞뒤 맞음(consistency)을 본다. 규칙이 찾은 것은 AI에게도 알려 고치게 하고, 고친 글을 규칙으로 한 번 더 본다.
// 저장된 2주 치에서 찾은 실제 잘못: 환율이 내린 날의 까닭에 '환율 상승을 제한한 요인'(12-21), 반도체지수가 오른 까닭이 '반도체주 반등'(12-23, 제자리 도는 말), 0.04% 움직임에 '우려 커져 상승'(12-22)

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

/** 저장된 분석의 금액 표기를 칸 숫자와 같게('1조273억원' → '1조 273억 원'). 새 글은 cleanDetailText가 이미 맞춘다 */
export const tidyDetail = (d: MarketDetail): MarketDetail => ({ lead: tidyAmount(d.lead), points: d.points.map((p) => ({ title: tidyAmount(p.title), text: tidyAmount(p.text) })), counter: tidyAmount(d.counter) });

/**
 * 기사를 옮겼다는 말('기사에서는 …라고 설명', '…것으로 기사 설명', '기사는 …에 주목'): 읽는 사람에겐 어느 기사인지 없어 어색하다. 지시문이 막는데도
 * 2026-12-14~24 분석 40개 가운데 다섯 칸에 남아 있었다(2026-12-27). 언론 보도 자체가 소식인 글('…추진한다는 보도')은 둔다
 */
const PRESS_TALK = /기사(?:는|에서는|에서|에 따르면|에선)\s|기사\s?설명|기사가?\s(?:설명|전함|분석)/;

/** 분석 칸 하나 거르기: 길이·말투·앞날·권유·기사와 숫자판에 없는 숫자. 어긋나면 빈 글 */
export function cleanDetailText(raw: unknown, kind: keyof typeof LEN, source: string): string {
  // 숫자는 기사 표기('1조1천357억원')와 다듬은 표기('1조 1,357억 원') 어느 쪽으로 써도 있는 숫자로 본다
  const t = tidyAmount(plainEnd(String(raw ?? "").replace(/\s+/g, " ").replace(/\[\d+\]/g, "").trim()));
  const known = `${source} ${tidyAmount(source)}`;
  const [min, max] = LEN[kind];
  if (t.length < min || t.length > max || POLITE.test(t) || FUTURE.test(t) || ADVICE_TO.test(t)) return "";
  if (unknownNumber(t, known) || newNumberPhrase(t, known, "")) return "";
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
- 논리: points는 시장이 움직인 방향과 같은 쪽 까닭만 쓴다(내린 날이면 끌어내린 것). 반대쪽 요인은 counter에만. '반도체주가 올라 반도체지수가 올랐다'처럼 제자리 도는 말로 끝내지 않고, 그 종목이 왜 움직였는지를 기사에서 찾아 쓴다. 장이 끝난 뒤 나온 소식은 까닭이 아니다. 거의 움직이지 않은 날(0.1% 안쪽)은 오르게 한 것과 내리게 한 것이 맞섰다고 쓴다.
- 투자자별 매매 금액과 업종 등락이 [시장 숫자]에 있으면 그 값을 쓴다(기사 값은 장중 것일 수 있다). '기사는 ~라고 설명'처럼 기사를 옮겼다는 말은 쓰지 않는다.
- 칸끼리 같은 말을 되풀이하지 않는다. lead에 쓴 숫자를 points에서 다시 설명하지 않는다.
- 개조식: 문장 끝은 명사('~ 하락'·'~ 확대'·'~ 영향'). '요'·'니다'·'다'로 끝내지 않는다.
- 쓰지 않는 글말: ${WRITTEN_WORDS}. 뉴스에서 들어 본 쉬운 말로 쓴다.
- 지난 일만. 앞날 이야기(전망·예상·목표주가)와 사라·팔라는 말은 쓰지 않는다. 부동산 이야기도 쓰지 않는다.
- 어려운 말은 풀어서(순매수→사들인 금액이 더 많음은 그대로 '순매수'로 두되 '수급'·'밸류에이션' 같은 업계 말은 피한다). 한자 약자(美·中)는 한글로.
- 기사 문장을 그대로 옮기지 말고 네 말로 정리한다.`;

/** 증시 재검토가 짚는 종류 */
export const MARKET_KINDS: readonly ReviewKind[] = [...REVIEW_KINDS, "logic", "consistency"];
export const MARKET_REVIEW_SCHEMA = reviewSchema(MARKET_KINDS);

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
2. number: 기사·숫자판과 다른 숫자, 무엇의 숫자인지 잘못 붙인 것(코스닥 숫자를 코스피에, 외국인 금액을 기관에, 장중 값을 마감 값으로), 해·달·분기가 엉뚱한 것에 붙은 것('2029년 경제전망을 2027년 8월에 공개'인데 '2027년 경제전망').
3. wording: 읽고 바로 뜻이 들어오지 않는 말, 무엇의 이야기인지 빠진 말.
4. time: 전날·다음 날 일을 이날 일처럼 쓴 것, 앞으로의 일을 이미 일어난 것처럼 쓴 것.
5. rule: 앞날을 점치는 말, 사라·팔라는 말, 부동산 이야기.
6. logic(분석 논리): 까닭이 결과를 설명하지 못하는 것.
   - 방향이 거꾸로: 내린 시장의 까닭(points)에 '상승을 제한'·'오름폭을 줄인'처럼 오른 날의 말을 쓴 것, 오른 시장의 까닭에 악재를 그대로 둔 것. 반대 방향 요인은 counter에만 온다. counter에 같은 방향 요인이 들어간 것도 짚는다.
   - 제자리 도는 말: 지수가 오른 까닭이 그 지수를 이루는 종목이 올랐다는 것뿐인 글(반도체지수가 '반도체주 반등에 상승', 나스닥이 '기술주 강세에 상승')인데 [기사]에 왜 그 종목이 올랐는지가 있을 때. fix에 그 까닭을 쓴다. 기사에 없으면 짚지 않는다.
   - 앞뒤 차례가 거꾸로: 장이 끝난 뒤에 나온 소식을 그날 움직인 까닭으로 쓴 것.
   - 크기가 안 맞음: 거의 움직이지 않은 날(0.1% 안쪽)인데 큰 우려나 기대가 끌어올렸다고 쓴 것(→ 상승·하락 요인이 맞서 보합), 한 종목의 일을 시장 전체를 움직인 유일한 까닭으로 단정한 것(기사가 그렇게 말하면 맞다).
   - 이어지지 않음: 까닭에서 이 시장으로 가는 가운데 고리가 빠져 왜 움직였는지 알 수 없는 글. fix에서 기사에 있는 고리를 채운다.
7. consistency(앞뒤 맞음): 칸끼리 말이 다른 것(lead는 이틀째인데 points는 사흘째, 같은 숫자의 값이 다름), [같은 날 다른 시장]의 까닭과 정면으로 부딪히는 것(같은 소식을 한쪽은 호재로 한쪽은 악재로 쓰고 왜 갈렸는지 말하지 않음).
[서버가 찾은 어긋남]이 있으면 그 칸은 반드시 짚고 바로잡은 fix를 준다.
짚지 않는 것: 말맛·취향·길이·말끝(개조식), 기사 여러 줄을 짧게 묶은 요약, 맞는 내용의 다른 표현. 투자자별 순매수·순매도나 업종 강세·약세를 그 지수가 오르내린 까닭으로 적은 것(시황 기사의 보통 표현이다).
why는 화면에서 시장 이름과 등락률 바로 옆에 보인다. 시장 이름이나 등락률이 없다고 짚지 않고, 고칠 때도 넣지 않는다. why의 fix는 26자 안, '까닭+에 + 방향(상승·하락)' 꼴이다.
짚기 전에 관련된 기사 문장을 찾아 evidence에 그대로 옮긴다(기사에 없는 내용이라 짚을 땐 빈 문자열).
fix는 그 칸을 통째로 바꿀 글이다. 같은 꼴(명사로 끝내는 개조식)과 비슷한 길이로, 기사에 있는 사실·숫자만 쓴다. 기사만으로 바로잡을 수 없으면 빈 문자열(그 칸을 뺀다).
고칠 곳이 없으면 problems를 빈 배열로 준다. key는 받은 칸 이름 그대로, problem은 30자 안팎 한 줄.`;

export function marketReviewPrompt(numbers: string, articles: string, targets: readonly MarketTarget[], extra: { others?: readonly string[]; found?: readonly RuleProblem[] } = {}): string {
  return [
    `[시장 숫자]\n${numbers}`,
    `[기사]\n${articles}`,
    extra.others?.length ? `[같은 날 다른 시장]\n${extra.others.join("\n")}` : "",
    `[검수할 글]\n${targets.map((t) => `${t.key} (${t.label}): ${t.text}`).join("\n")}`,
    extra.found?.length ? `[서버가 찾은 어긋남]\n${extra.found.map((p) => `${p.key}: ${p.problem}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---- 규칙으로 보는 정합성(2026-12-27) ----

/** 규칙이 찾은 어긋남. must면 AI가 고치지 못했을 때 그 칸을 뺀다, 아니면 AI에게 알리기만 한다 */
export interface RuleProblem {
  key: string;
  kind: ReviewKind;
  problem: string;
  must: boolean;
}

/** 이 글이 다루는 시장과 서버 숫자 */
export interface MarketFacts {
  keys: readonly MarketKey[];
  /** 그 시장이 오른 날 1, 내린 날 -1, 모르거나 보합 0 */
  sign: number;
  /** 등락률 크기(%) */
  size: number;
  /** '코스피 5,246.43(+0.44%)' 꼴 숫자 줄(insight-rules levelMismatch가 읽는다) */
  tape: readonly string[];
  /** 그날 지수들의 연속 일수('이틀째'). 지수가 아닌 시장은 비워 둔다 */
  streaks: readonly string[];
  periods: readonly IndexPeriod[];
  /** 기사와 숫자 글, 연준·한국은행이 가장 최근에 바꾼 방향: 금리 이야기의 방향을 견준다(2026-12-27, @maengo/core/rate-way) */
  source?: string;
  rates?: RateNow;
}

/** 연속 일수 뒤에 지수의 방향이 오는 말('사흘째 하락'). '외국인 11거래일째 매도'는 지수 이야기가 아니다 */
const RUN_WORD = /(이틀|사흘|나흘|닷새|엿새|\d+거래일|\d+일)(?:째| 연속)\s?(?:상승|하락|오름|내림|강세|약세|올랐|올라|내렸|내려)/g;
const RUN_DAYS: Record<string, number> = { 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6 };
const runDays = (w: string) => RUN_DAYS[w.replace(/(?:째| 연속)$/, "")] ?? Number(/\d+/.exec(w)?.[0] ?? 0);
/** 연속 일수의 주어가 지수가 아닌 것(금리·환율·투자자·종목) */
const NOT_INDEX = /(?:금리|환율|달러|유가|국채|외국인|기관|개인|주가|엔비디아|삼성전자|하이닉스)[^,.]{0,18}$/;
/** 내린 날의 까닭에 오른 날 말, 오른 날의 까닭에 내린 날 말 */
const CAPS_UP = /(?:상승|오름)(?:폭|세)?(?:을|를)?\s?(?:일부\s?)?(?:제한|억제|누르|눌러|눌렀|막은|막아|가로막)/;
const CAPS_DOWN = /(?:하락|내림|약세)(?:폭|세)?(?:을|를)?\s?(?:일부\s?)?(?:제한|방어|막은|막아)/;
/** 제자리 도는 까닭: 그 지수를 이루는 종목이 움직였다는 말뿐 */
const CIRCULAR: Partial<Record<MarketKey, RegExp>> = {
  sox: /^반도체(?:주|주식|업종|지수)?\s?(?:강세|약세|반등|급등|급락|상승|하락|동반\s?강세|동반\s?약세)에/,
  nasdaq: /^(?:대형\s?)?(?:기술주|빅테크)\s?(?:강세|약세|반등|급등|급락|상승|하락)에/,
};
/** 이만큼 안쪽이면 거의 움직이지 않은 날 */
export const FLAT_PCT = 0.1;
const LOUD = /(?:급등|급락|껑충|폭등|폭락|우려 커져|공포|훈풍|힘입어)/;

/** 글의 칸마다 서버 숫자와 맞춰 본다. 어긋난 칸만 돌려준다(칸마다 처음 것 하나) */
export function marketProblems(why: string, detail: MarketDetail | null, f: MarketFacts): RuleProblem[] {
  const runs = new Set(f.streaks.map((s) => runDays(s)).filter(Boolean));
  return marketTargets(why, detail).flatMap((t): RuleProblem[] => {
    const wrong = levelMismatch(t.text, f.tape);
    if (wrong.length) return [{ key: t.key, kind: "number", problem: `${wrong.join("·")} 등락률이 시장 숫자와 다름`, must: true }];
    const period = fixPeriods(t.text, f.periods);
    if (period.notes.length) return [{ key: t.key, kind: "number", problem: period.notes.join(", ").slice(0, 80), must: true }];
    const way = f.source ? rateClash(t.text, { own: f.source, now: f.rates }) : null;
    if (way) return [{ key: t.key, kind: "logic", problem: rateProblem(way), must: true }];
    if (f.source && withSubjectYear(t.text, f.source) !== t.text) return [{ key: t.key, kind: "number", problem: "해가 기사와 다른 것에 붙음", must: true }];
    if (f.streaks.length && t.key !== "why") {
      const run = [...t.text.matchAll(RUN_WORD)].find((m) => !NOT_INDEX.test(t.text.slice(0, m.index)) && !runs.has(runDays(m[1]!)));
      if (run) return [{ key: t.key, kind: "consistency", problem: `'${run[0]}'이 실제 연속 일수(${[...new Set(f.streaks)].filter(Boolean).join("·") || "연속 아님"})와 다름`, must: true }];
    }
    if (t.key.startsWith("p") && f.sign < 0 && CAPS_UP.test(t.text)) return [{ key: t.key, kind: "logic", problem: "내린 날의 까닭인데 상승을 막았다고 씀", must: true }];
    if (t.key.startsWith("p") && f.sign > 0 && CAPS_DOWN.test(t.text)) return [{ key: t.key, kind: "logic", problem: "오른 날의 까닭인데 하락을 막았다고 씀", must: true }];
    if (t.key === "why" && f.keys.some((k) => CIRCULAR[k]?.test(t.text))) return [{ key: t.key, kind: "logic", problem: "그 지수를 이루는 종목이 움직였다는 말뿐이라 왜인지가 없음(기사에 까닭이 있으면 그것으로)", must: false }];
    if (PRESS_TALK.test(t.text)) return [{ key: t.key, kind: "wording", problem: "기사를 옮겼다는 말('기사는·기사에서는·기사 설명')이 있음. 그 말만 빼고 사실로 바로 씀", must: false }];
    if ((t.key === "why" || t.key === "lead") && f.size < FLAT_PCT && LOUD.test(t.text) && !/보합|맞서/.test(t.text)) return [{ key: t.key, kind: "logic", problem: `거의 움직이지 않은 날(${f.size.toFixed(2)}%)인데 크게 움직인 것처럼 씀`, must: false }];
    return [];
  });
}

/** AI가 고친 뒤에도 남은 어긋남을 넣는다: 기간 등락은 우리 종가로 고치고, 나머지(must)는 그 칸을 뺀다 */
export function dropMarketProblems(why: string, detail: MarketDetail | null, f: MarketFacts, opts: { source: string; sign: number | null; streak: string }): { why: string; detail: MarketDetail | null; notes: ReviewNote[] } {
  const left = marketProblems(why, detail, f).filter((p) => p.must);
  if (!left.length) return { why, detail, notes: [] };
  const cell = new Map(marketTargets(why, detail).map((t) => [t.key, t.text]));
  const problems = left.map((p) => {
    const period = fixPeriods(cell.get(p.key)!, f.periods);
    const way = f.source ? rateClash(cell.get(p.key)!, { own: f.source, now: f.rates }) : null;
    return { key: p.key, kind: p.kind, problem: p.problem, evidence: "", fix: period.notes.length && !period.bad ? period.text : way ? neutralRate(cell.get(p.key)!, way) : f.source && withSubjectYear(cell.get(p.key)!, f.source) !== cell.get(p.key) ? withSubjectYear(cell.get(p.key)!, f.source) : "" };
  });
  const out = applyMarketReview(why, detail, { problems }, { ...opts, source: `${opts.source} ${problems.map((p) => p.fix).join(" ")}` });
  return out;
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
    if (!t || !p.kind || !MARKET_KINDS.includes(p.kind) || notes.some((n) => n.key === t.key)) continue;
    const kind = t.key === "why" ? null : t.key.endsWith(".title") ? "title" : t.key.endsWith(".text") ? "text" : (t.key as "lead" | "counter");
    const given = !p.fix?.trim() ? "" : kind ? cleanDetailText(p.fix, kind, opts.source) : cleanWhy(p.fix, opts.sign, opts.streak, opts.source);
    // 옆 까닭과 같은 글로 고치면 받지 않는다. 이번에 먼저 고친 글과도 견준다(cells는 그때그때 바뀐다)
    const twin = /^p\d\./.test(t.key) ? [...cells].filter(([k]) => k !== t.key && /^p\d\./.test(k) && k.split(".")[1] === t.key.split(".")[1]).map(([, v]) => v) : [];
    const fix = given !== t.text && repeatsLine(given, twin) ? "" : given;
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
