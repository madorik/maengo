import { sentencesOf, type BriefingScriptInput } from "@maengo/core/briefing-script";
import { addDays, BRIEFING_TIMES, isMarketClosedDate } from "@maengo/core/kst";
import { lastUsSession } from "@maengo/core/market-days";
import type { Outlook } from "@maengo/core/outlook";
import { soonNumbers, spokenTime } from "./report-view";

// 예고하고 이어 말하기(2027-01-02 사용자 '사용자들이 다시 방문하는 이유를 만들어봐야해' → '응 풀자, free 음성으로 만들자.').
// 앵커 원고 29개에 다음 날 일정은 나와도 '결과는 내일 아침에 전해 드리겠습니다'라는 약속은 하나도 없었다. 방송처럼 맺음말 앞에서 다음 브리핑에 전할 것을 약속하고,
// 다음 원고가 '어제 예고해 드린 …'으로 답한다.
// - 약속은 서버가 붙인다(AI 호출 없음). 이번 주 일정에 있고 발표 때가 정해져 다음 브리핑 전에 나오는 것만: 결과를 찾는 일(pipeline report-result)이 걸려 있어야 답할 수 있다.
//   그런 것이 없으면 늘 답이 있는 것(뉴욕 마감·오늘 국내 증시 마감)을, 그것도 없는 쉬는 날엔 아무 말도 하지 않는다.
// - 답은 다음 원고의 자료([예고한 결과], core/briefing-script)로 넘긴다. 원고가 예고했던 것임을 짚지 않았으면 한 문장을 끼운다.
// - 오를지 내릴지, 결과가 어떨지는 말하지 않는다.
// 테스트: __tests__/anchor-promise.test.ts

type Slot = "am" | "pm";
type Kept = NonNullable<BriefingScriptInput["kept"]>;

/** 공통 원고에 남기는 약속(briefing_anchors.data.promise). 다음 원고가 읽어 답한다 */
export interface AnchorPromise {
  /** 말한 이름('미국 소비자물가'). TOPICS의 say */
  name: string;
  /** 발표일(한국 날짜) */
  date: string;
}

interface Topic {
  say: string;
  re: RegExp;
  /** 어느 나라 것인지(같은 이름의 지표가 두 나라에 있다). 중앙은행은 이름으로 알아 없다 */
  land?: "us" | "kr";
  /** 이름 없이 말해도 결과 숫자를 같이 말했으면 그 일정으로 보는 말('근원 물가가 0.2% 올라') */
  loose?: RegExp;
  /** 의사록은 '결과'가 아니라 '내용' */
  what?: "내용";
}

/** 약속할 수 있는 일정. 앞이 먼저(같은 때 여럿이면 큰 것 하나만) */
const TOPICS: readonly Topic[] = [
  { say: "미국 FOMC 의사록", re: /(?:FOMC|연준|연방준비제도|연방공개시장위원회|미국).*(?:의사록|회의록)/, what: "내용" },
  { say: "미국 FOMC 금리 결정", re: /FOMC|연방공개시장위원회|연준.*(?:금리|회의)/ },
  { say: "한국은행 금리 결정", re: /금통위|금융통화위원회|(?:한국은행|한은).*금리/ },
  { say: "미국 고용보고서", re: /고용|비농업/, land: "us", loose: /일자리|실업률/ },
  { say: "미국 소비자물가", re: /소비자\s?물가|CPI/, land: "us", loose: /물가/ },
  { say: "미국 개인소비지출 물가", re: /PCE|개인소비지출/, land: "us", loose: /물가/ },
  { say: "한국 소비자물가", re: /소비자\s?물가/, land: "kr", loose: /물가/ },
  { say: "한국 수출", re: /수출/, land: "kr" },
  { say: "일본은행 금리 결정", re: /일본은행|BOJ/ },
  { say: "한국 성장률", re: /GDP|국내총생산|성장률/, land: "kr" },
  { say: "미국 성장률", re: /GDP|국내총생산|성장률/, land: "us" },
  { say: "미국 생산자물가", re: /생산자\s?물가|PPI/, land: "us" },
  { say: "미국 소매판매", re: /소매\s?판매/, land: "us" },
  { say: "한국 산업활동", re: /산업\s?활동|산업\s?생산|광공업/, land: "kr" },
];
const US = /미국|美|연준|FOMC/;
const ABROAD = /미국|美|중국|일본|유럽|대만|캐나다/;
/** 이 글이 그 일정 이야기인지. 문장에 나라가 없으면 문단(around)에서 찾는다 */
const about = (t: Topic, text: string, around = text): boolean =>
  t.re.test(text) && (t.say.includes("의사록") || !/의사록|회의록/.test(text)) && (t.land === "us" ? US.test(text) || (US.test(around) && !/한국|국내|우리/.test(text)) : t.land === "kr" ? !ABROAD.test(text) : true);
const topicOf = (say: string): Topic | undefined => TOPICS.find((t) => t.say === say);
const nameOf = (title: string) => title.split(/[,，]/)[0]!.trim();

type WeekPart = Pick<Outlook, "events" | "results">;
const eventsOf = (outlooks: readonly WeekPart[]) => outlooks.flatMap((o) => (o.events ?? []).map((e, k) => ({ e, r: o.results?.[String(k)] })));

const minutesOf = (slot: Slot) => Number(BRIEFING_TIMES[slot].slice(0, 2)) * 60 + Number(BRIEFING_TIMES[slot].slice(3));
/** 이 브리핑에서 다음 브리핑까지(시간): 출근길 10, 퇴근길 14 */
const hoursToNext = (slot: Slot) => (slot === "am" ? minutesOf("pm") - minutesOf("am") : 24 * 60 - minutesOf("pm") + minutesOf("am")) / 60;
/** 다음 브리핑이 열리는 때를 말로 */
const NEXT_AT: Record<Slot, string> = { am: "오늘 오후 5시 10분에", pm: "내일 아침 7시 10분에" };
const KEEP = "전해 드리겠습니다.";

export interface NextPromise extends AnchorPromise {
  /** 나오는 때를 말로('오늘 밤 10시 30분') */
  when: string;
}

/** 다음 브리핑 전에 나와서 결과를 약속할 수 있는 일정 하나. 이번 주 승부처(key)가 그 안에 있으면 그것, 아니면 TOPICS 차례. 없으면 null */
export function promiseOf(date: string, slot: Slot, outlooks: readonly WeekPart[], releases: readonly { id: number; date: string }[]): NextPromise | null {
  const events = eventsOf(outlooks).filter((x) => !x.r);
  const list = soonNumbers(date, slot, releases, hoursToNext(slot)).flatMap((n) => {
    const at = TOPICS.findIndex((t) => about(t, n.label));
    const hit = at < 0 ? undefined : events.find(({ e }) => e.date === n.date && about(TOPICS[at]!, nameOf(e.title)));
    return hit ? [{ at: hit.e.key ? -1 : at, promise: { name: TOPICS[at]!.say, date: n.date, when: `${n.date === date ? "오늘" : "내일"} ${spokenTime(n.time)}` } }] : [];
  });
  return list.sort((a, b) => a.at - b.at)[0]?.promise ?? null;
}

/** 일정이 없는 날의 약속: 다음 브리핑이 늘 답하는 것. 장이 쉬어 답할 것이 없으면 null */
export function usualPromise(date: string, slot: Slot): string | null {
  if (slot === "am") return isMarketClosedDate(date) ? null : `오늘 국내 증시가 어떻게 끝났는지는 오후 5시 10분에 ${KEEP}`;
  const next = addDays(date, 1);
  // 오늘 밤 뉴욕 장이 열리는 날(내일 아침에 '간밤 뉴욕'이 있다)
  if (lastUsSession(next) === null) return `밤사이 뉴욕 증시가 어떻게 끝났는지는 내일 아침 7시 10분에 ${KEEP}`;
  return isMarketClosedDate(next) ? null : `내일 국내 증시를 앞두고 볼 것은 아침 7시 10분에 ${KEEP}`;
}

const CLOSING = /^지금까지\s.*브리핑이었습니다\.?$/;
/** AI가 스스로 쓴 약속(서버가 붙인 것과 겹치거나 지키지 못할 말) */
const OWN_PROMISE = /(?:브리핑|\d시(?:\s?\d+분)?|아침|오후|저녁)에(?:서|는)?\s.*전해\s?드리겠습니다\.?$/;

/**
 * 맺음말 바로 앞에 약속 한 문장. 바로 앞 문장이 그 일정을 말했으면 이어서 '결과는 내일 아침 7시 10분에 전해 드리겠습니다.'로 짧게,
 * 원고 어디서든 말했으면 이름만, 한 번도 안 말했으면 나오는 때까지. 일정이 없으면 usualPromise
 */
export function withPromise(paragraphs: readonly string[], date: string, slot: Slot, next: NextPromise | null): string[] {
  const own = paragraphs.map((p) => sentencesOf(p).filter((s) => !OWN_PROMISE.test(s)));
  const list = own.filter((p) => p.length);
  if (!list.length) return [...paragraphs];
  const last = list[list.length - 1]!;
  const closing = CLOSING.test(last[last.length - 1]!) ? last.pop()! : null;
  if (!last.length) list.pop();
  const body = list.map((p) => p.join(" "));
  const topic = next ? topicOf(next.name) : undefined;
  let line = topic ? "" : usualPromise(date, slot);
  let joined = false;
  if (next && topic) {
    const tail = list[list.length - 1] ?? [];
    const before = tail[tail.length - 1] ?? "";
    const around = body[body.length - 1] ?? "";
    const what = topic.what ? "내용은" : "결과는";
    // 바로 앞 문장이 그 일정만 말했을 때만 이름을 뺀다(다른 일정이 섞이면 무엇의 결과인지 모른다)
    joined = about(topic, before, around) && !TOPICS.some((t) => t !== topic && about(t, before, around));
    const said = list.some((p) => p.some((s) => about(topic, s, p.join(" "))));
    line = `${joined ? "" : said ? `${next.name} ` : `${next.when}${next.when.endsWith("쯤") ? "" : "에"} 나오는 ${next.name} `}${what} ${NEXT_AT[slot]} ${KEEP}`;
  }
  if (!line) return closing ? [...body, closing] : body;
  if (joined) return [...body.slice(0, -1), `${body[body.length - 1]} ${line}`, ...(closing ? [closing] : [])];
  return [...body, closing ? `${line} ${closing}` : line];
}

// ---- 이어 말하기 ----

/**
 * 직전 브리핑의 약속과 그 결과(이번 주·지난주 일정에 기록된 것). until은 이 브리핑 시각: 그 뒤에 나온 결과는 넣지 않는다.
 * 결과가 없거나 재검토가 틀렸다고 했는데 못 고친 결과면 null(부르는 쪽이 관리자 종에 남긴다)
 */
export function keptOf(promise: AnchorPromise, slot: Slot, outlooks: readonly WeekPart[], until: number): Kept | null {
  const topic = topicOf(promise.name);
  if (!topic) return null;
  const hit = eventsOf(outlooks).find(({ e, r }) => r && e.date === promise.date && about(topic, nameOf(e.title)) && Date.parse(r.at) <= until);
  const r = hit?.r;
  if (!r || r.review?.notes?.some((n) => n.key === "headline" && n.action === "kept")) return null;
  return { name: promise.name, when: slot === "am" ? "어제" : "오늘 아침", result: r.headline, ...(r.call ? { call: r.call } : {}), ...(r.meaning ? { meaning: r.meaning } : {}) };
}

/** 예고했던 것이라고 짚은 말 */
const MARKED = /예고해\s?드린|예고했던|예고한/;
/** 아직 안 나온 것처럼 말한 문장 */
const AHEAD = /나옵니다|나올|발표됩니다|발표될|공개됩니다|공개될|예정|앞두|앞둔|기다리/;
/** 그 결과를 전한 문장의 자리(문단, 문장). 없으면 null */
function toldAt(paragraphs: readonly string[], kept: Kept): [number, number] | null {
  const topic = topicOf(kept.name);
  if (!topic) return null;
  const marks = kept.result.match(/\d+(?:\.\d+)?%/g) ?? [];
  const loosely = (s: string, p: string) => !!topic.loose?.test(s) && marks.some((m) => s.includes(m)) && (topic.land === "us" ? US.test(p) : !ABROAD.test(s));
  for (const [i, p] of paragraphs.entries()) {
    const j = sentencesOf(p).findIndex((s) => (about(topic, s, p) || loosely(s, p)) && !AHEAD.test(s) && !MARKED.test(s));
    if (j >= 0) return [i, j];
  }
  return null;
}

/** 예고한 결과를 원고가 전하지 않았는지(다시 쓰게 할 때) */
export const missesKept = (paragraphs: readonly string[], kept: Kept | undefined): boolean => !!kept && paragraphs.length > 0 && !toldAt(paragraphs, kept);

/** 예고한 결과를 빠뜨린 원고를 다시 쓰게 할 때 자료 뒤에 붙이는 말 */
export const keptNote = (kept: Kept): string => `[다시 쓰기]\n- 앞서 쓴 원고에 '${kept.name}' 결과가 없었다. ${kept.when} 예고한 것이라 [예고한 결과]를 꼭 전한다.\n다른 규칙은 그대로다.`;

/** 예고했던 것임을 짚는 말이 그 결과가 있는 문단에 없으면 결과를 전한 문장 바로 뒤에 한 문장을 끼운다. 결과 자체가 없으면 그대로 */
export function withKept(paragraphs: readonly string[], kept: Kept | undefined): string[] {
  const at = kept ? toldAt(paragraphs, kept) : null;
  if (!kept || !at || MARKED.test(paragraphs[at[0]]!)) return [...paragraphs];
  return paragraphs.map((p, i) => {
    if (i !== at[0]) return p;
    const list = sentencesOf(p);
    return [...list.slice(0, at[1] + 1), `${kept.when} 예고해 드린 ${topicOf(kept.name)?.what ?? "결과"}입니다.`, ...list.slice(at[1] + 1)].join(" ");
  });
}
