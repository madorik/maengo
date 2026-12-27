import { addDays } from "@maengo/core/kst";
import { tidyAmount } from "./insight-card";
import { BOJ_DECISIONS, BOK_RATE_DECISIONS, FOMC_DECISIONS, US_RELEASE_LABEL, daysBetween, eventPlainName, fomcMinutesDays, krReleasesOn, majorEvent, releaseClock, shortTitle, usSummerTime } from "@maengo/core/calendar";
import { isRateDecision } from "@maengo/core/expect";
import { MARKET_SERIES, formatMarket, type InsightMarket, type MarketKey } from "@maengo/core/markets";
import { marketDays, type DayMove, type MarketDay, type MarketDayKind } from "@maengo/core/market-days";
import type { OutlookEvent } from "@maengo/core/outlook";
import { dayName } from "@maengo/core/report";
import { monthEdge } from "@maengo/core/issue";
import { briefText, josa } from "@maengo/core/josa";
import { moveText, SHORT_NAME, type Dir } from "./issue-view";

// 이번 주 리포트 탭(2026-12-04 시안 report2: 이번 주 / 일정 분석 / 수치로 보면 / 결과 기록)의 계산. 그리기 없이 글과 숫자만(테스트한다).
// 2026-12-07 가독성 시안(캔버스 '맹고 이번 주 리포트 가독성 시안', 사용자 '일정 날짜·요일을 12/8 이런 식으로'): 날짜는 어디서나 '12/9 수'

/** 화면 날짜 '12/9'(달을 늘 쓴다. 요일은 따로 옅게 붙인다) */
export const slashDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/**
 * 제목을 이름과 관점으로: AI 제목은 '일정 이름, 걸린 것' 모양이라 첫 ', '에서 나눈다('엔비디아 보고서, 내부통제 결함 여파 가늠').
 * 쉼표가 없거나 이름이 너무 길면 나누지 않는다(숫자 안의 쉼표 '5,000'은 뒤에 띄어쓰기가 없어 나뉘지 않는다)
 */
export function splitTitle(title: string): { name: string; angle: string } {
  const at = title.indexOf(", ");
  if (at < 2 || at > 20 || at + 2 >= title.length) return { name: title, angle: "" };
  return { name: title.slice(0, at), angle: title.slice(at + 2) };
}

/** 머리 한 주 달력 하루 */
export interface WeekDay {
  date: string;
  /** '월'~'일' */
  name: string;
  day: number;
  past: boolean;
  today: boolean;
  /** done: 그날 일정의 결과가 나옴(체크), event: 일정이 있음(점), none */
  mark: "done" | "event" | "none";
}

export function weekDays(start: string, today: string, events: Pick<OutlookEvent, "date">[], hasResult: (k: number) => boolean): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const mine = events.map((e, k) => ({ e, k })).filter((x) => x.e.date === date);
    const mark = mine.some((x) => hasResult(x.k)) ? "done" : mine.length ? "event" : "none";
    return { date, name: dayName(date), day: Number(date.slice(8, 10)), past: date < today, today: date === today, mark };
  });
}

export { shortTitle } from "@maengo/core/calendar";

/** 머리 줄기(요일 칸 폭이 좁다)에 쓰는 더 짧은 이름: 짧은 이름의 첫 낱말('엔비디아 보고서' → '엔비디아', '경상수지·GDP 발표' → '경상수지') */
export const tinyTitle = (title: string) => shortTitle(title).split(/\s+/)[0] ?? "";

/** 같은 날 일정은 나오는 시각 차례로(12-31 새벽 의사록 → 오전 8시 물가). 시각을 모르는 일정은 뒤에, 받은 차례대로(2026-12-27) */
const minuteOf = (e: { date: string; title?: string; source?: string }) => (e.title ? (releaseClock({ date: e.date, title: e.title, ...(e.source ? { source: e.source } : {}) })?.min ?? 1441) : 1441);
const byTime = <T extends { date: string; title?: string; source?: string; k: number }>(a: T, b: T) => a.date.localeCompare(b.date) || minuteOf(a) - minuteOf(b) || a.k - b.k;

/** 날짜 페이지 하나: 그날 일정(Outlook.events 차례, 같은 날이면 차례대로) */
export interface EventDay {
  date: string;
  ks: number[];
  /** 그날의 투자자 날짜(배당락·휴장 같은 것, core/market-days). 없으면 없다 */
  days?: MarketDay[];
}

/**
 * 일정이 있는 날만 날짜 차례로(2026-12-10 리포트 날짜별 시안: 날짜 칸을 좌우로 밀어 넘긴다).
 * 투자자 날짜(days, 2026-12-27)만 있는 날도 칸이 된다. 이어지는 휴장 둘째 날(follow)은 일정이 있을 때만 그날에 붙는다
 */
export function eventDays(events: readonly (Pick<OutlookEvent, "date"> & { title?: string; source?: string; k: number })[], marketDays: readonly MarketDay[] = []): EventDay[] {
  const by = new Map<string, number[]>();
  for (const e of [...events].sort(byTime)) by.set(e.date, [...(by.get(e.date) ?? []), e.k]);
  for (const d of marketDays) if (!d.follow && !by.has(d.date)) by.set(d.date, []);
  return [...by]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, ks]) => {
      const days = marketDays.filter((d) => d.date === date);
      return { date, ks, ...(days.length ? { days } : {}) };
    });
}

/**
 * 화면에 보일 일정: 증시를 움직이는 주요 일정만(core/calendar majorEvent). 2026-12-25 전에 만든 리포트엔 지수 편입·산정 중단 같은 일정이 남아 있다.
 * 주소로 연 일정(open)은 남기고, 주요 일정이 하나도 없으면 있는 그대로
 */
export function shownEvents<T extends Pick<OutlookEvent, "date" | "title"> & { source?: OutlookEvent["source"]; k: number }>(events: readonly T[], open?: number): readonly T[] {
  const list = events.filter((e) => e.source === "calendar" || majorEvent(e.title) || e.k === open);
  return list.some((e) => e.k !== open) ? list : events;
}

/** 처음 펼칠 날짜: 고른 일정(?e=)의 날 → 아직 지나지 않은 첫 날 → 마지막 날 */
export function firstDay(days: readonly EventDay[], today: string, open?: number): number {
  const linked = open === undefined ? -1 : days.findIndex((d) => d.ks.includes(open));
  if (linked >= 0) return linked;
  const next = days.findIndex((d) => d.date >= today);
  return next >= 0 ? next : Math.max(0, days.length - 1);
}

/** '이날 마감' 칸 하나: 그날 값과 전 거래일보다 얼마나 움직였는지. 값이 아직 없는 오늘은 pending */
export type DayCloseCell = { key: MarketKey; name: string } & ({ value: string; move: string; dir: Dir } | { pending: true });

/**
 * 그날 마감(한국은행 ECOS 일별 값): 그날 값이 있으면 값과 전 거래일 대비 움직임, 오늘인데 아직 없으면 pending('장 중'), 지난날·앞날에 값이 없으면 칸을 뺀다(휴장).
 * 칸이 하나도 없거나 오늘인데 모두 pending이 아니면서 비었으면 빈 배열
 */
export function dayClose(markets: readonly InsightMarket[], date: string, today: string, keys: readonly MarketKey[] = ["kospi", "usdkrw", "ktb3y"]): DayCloseCell[] {
  if (date > today) return [];
  const out: DayCloseCell[] = [];
  for (const key of keys) {
    const m = markets.find((x) => x.key === key);
    if (!m) continue;
    const at = m.points.findIndex((p) => p.date === date);
    const cur = m.points[at];
    const prev = at > 0 ? m.points[at - 1] : undefined;
    if (cur && prev) {
      const mv = moveText(key, prev.value, cur.value);
      out.push({ key, name: SHORT_NAME[key], value: formatMarket(key, cur.value), move: mv.text, dir: mv.dir });
    } else if (!cur && date === today) out.push({ key, name: SHORT_NAME[key], pending: true });
  }
  return out.some((c) => !("pending" in c)) || date === today ? out : [];
}

/** 이번 주 일정 줄의 상태: 결과 나옴·오늘·앞으로(D-n)·지났는데 결과 대기 */
export type RowState = "done" | "today" | "soon" | "wait";

export interface WeekRow {
  /** Outlook.events 차례 */
  k: number;
  date: string;
  title: string;
  /** 아래 작은 글: 결과 한 문장 → 볼 숫자 이름(값은 value, 설명 말 없이, 2026-12-04 사용자 '설명글은 넣지 마') → 맛보기 첫 문장 */
  sub: string;
  /** 볼 숫자일 때 그 값(화면이 굵게, 증감이면 빨강·파랑) */
  value?: string;
  state: RowState;
  /** 오른쪽 끝 글('결과'·'오늘'·'D-3'·'결과 대기') */
  status: string;
}

/** 맛보기 글의 첫 문장 */
const firstSentence = (s: string) => s.split(/(?<=[.?!])\s+/)[0] ?? s;

export function weekRows(
  events: (Pick<OutlookEvent, "date" | "title" | "teaser" | "watch"> & { k: number })[],
  today: string,
  resultOf: (k: number) => { headline: string } | undefined,
  /** Free: 결과가 나와도 아래 작은 글에 결과 문장을 쓰지 않는다(볼 숫자·맛보기 첫 문장, 2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘') */
  hideResult = false,
): WeekRow[] {
  return [...events]
    .sort(byTime)
    .map((e) => {
      const r = resultOf(e.k);
      const state: RowState = r ? "done" : e.date === today ? "today" : e.date > today ? "soon" : "wait";
      const status = state === "done" ? "결과" : state === "today" ? "오늘" : state === "soon" ? `D-${daysBetween(today, e.date)}` : "결과 대기";
      const row = { k: e.k, date: e.date, title: e.title, state, status };
      if (!hideResult && r?.headline) return { ...row, sub: r.headline };
      if (e.watch?.value) return { ...row, sub: e.watch.label, value: tidyAmount(e.watch.value) };
      // 목록 한 줄은 개조식으로(소개 글은 합쇼체, 2026-12-27)
      return { ...row, sub: briefText(firstSentence(e.teaser)) };
    });
}

/** '지난주 마감 → 지금' 칸 하나 */
export interface SinceCell {
  key: MarketKey;
  name: string;
  /** 지금 값('5,518.27'·'1,326.1원'·'3.77%') */
  value: string;
  /** 지난주 마감 값 */
  from: string;
  move: string;
  dir: Dir;
  /** 그 아래 흐린 글('4,915.68에서'·'한 달 최고'·'지난주와 같아요'). 예전 '← 4,915.68'은 등락 화살표 아이콘과 겹쳐 헷갈렸다(2026-12-04) */
  note: string;
  /** 지난주 마감부터 지금까지 값(작은 선) */
  spark: number[];
  /** 마지막 값의 날짜 */
  asOf: string;
}

/**
 * 지난주 마감(그 주 월요일 전 마지막 거래일) → 그 주 마지막 값(오늘까지). 그 주 값이 아직 없거나 지난주 마감 값이 없으면 null.
 * 기준금리는 움직임이 드물어 같으면 '지난주와 같아요'
 */
export function sinceCell(m: InsightMarket, start: string): SinceCell | null {
  const end = addDays(start, 6);
  const prior = m.points.filter((p) => p.date < start).at(-1);
  const week = m.points.filter((p) => p.date >= start && p.date <= end);
  const last = week.at(-1);
  if (!prior || !last) return null;
  const mv = moveText(m.key, prior.value, last.value);
  const edge = MARKET_SERIES[m.key].cycle === "D" && m.key !== "base" ? monthEdge(m.points.filter((p) => p.date <= last.date)) : null;
  const note = mv.dir === "flat" ? "지난주와 같음" : edge ?? `${formatMarket(m.key, prior.value)}에서`;
  return {
    key: m.key,
    name: SHORT_NAME[m.key],
    value: formatMarket(m.key, last.value),
    from: formatMarket(m.key, prior.value),
    move: mv.text,
    dir: mv.dir,
    note,
    spark: [prior, ...week].map((p) => p.value),
    asOf: last.date,
  };
}

/** 코스피 그래프에 긋는 천 단위 선('5,000선'): 지난주 마감과 지금 사이를 지나는 천 단위가 하나면 그 값 */
export function roundLine(values: number[], step = 1000): number | null {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const lines: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) lines.push(v);
  return lines.length === 1 ? lines[0]! : null;
}

/** 그날 코스피가 전 거래일보다 얼마나 움직였는지(%). 값이 아직 없으면 undefined(결과가 나온 일정의 '발표 뒤 코스피', 2026-12-27) */
export function kospiMove(markets: readonly InsightMarket[], date: string): DayMove | undefined {
  const points = markets.find((m) => m.key === "kospi")?.points ?? [];
  const at = points.findIndex((p) => p.date === date);
  return at > 0 ? { date, pct: (points[at]!.value / points[at - 1]!.value - 1) * 100 } : undefined;
}

/** 다음 주에 나올 숫자 하나(화면은 '12/15 화 밤 10:30', 2026-12-07 'D-8 밤 10:30'은 날짜를 몰랐다) */
export interface NextNumber {
  date: string;
  /** 한국 시각('새벽 4시'·'오전'·'밤 10:30') */
  time: string;
  label: string;
}

/** 다음 주 일정 줄에 쓰는 투자자 날짜 이름(한 줄에 들어가게). 없으면 제목 그대로 */
const DAY_LABEL: Partial<Record<MarketDayKind, string>> = {
  dividend: "올해 결산배당 막차",
  ex_dividend: "배당락",
  year_first: "새해 첫 거래일",
  us_closed: "미국 증시 휴장",
  us_early: "미국 증시 단축 거래",
  us_expiry: "미국 선물·옵션 동시 만기",
  us_dst: "미국 장 시작 시각 바뀜",
};

/**
 * 두 날짜 사이에 나올 숫자(발표 일정 표): FOMC·의사록(미국 날짜 다음 날 한국 새벽), 금통위(오전), 국내 지표(오전 8시), 미국 지표(한국 같은 날 밤).
 * 미국 발표는 서머타임이면 한 시간 당겨진다(밤 9:30·새벽 3시, 2026-12-27까지는 늘 겨울 시각을 적었다). min은 그날 0시부터 분
 */
function numbersBetween(from: string, to: string, releases: readonly { id: number; date: string }[]): (NextNumber & { min: number })[] {
  const inside = (d: string) => d >= from && d <= to;
  const out: (NextNumber & { min: number })[] = [];
  for (const us of FOMC_DECISIONS) {
    const kst = addDays(us, 1);
    const hour = usSummerTime(us) ? 3 : 4;
    if (inside(kst)) out.push({ date: kst, time: `새벽 ${hour}시`, label: "FOMC 금리 결정", min: hour * 60 });
  }
  for (const date of BOK_RATE_DECISIONS) if (inside(date)) out.push({ date, time: "오전", label: "한국은행 금리 결정", min: 10 * 60 });
  // 결과가 나오는 시각을 미리 정해 두지 않는다(대개 11시 반~12시 반)
  for (const date of BOJ_DECISIONS) if (inside(date)) out.push({ date, time: "낮 12시쯤", label: "일본은행 금리 결정", min: 12 * 60 });
  for (const date of fomcMinutesDays()) if (inside(date)) out.push({ date, time: "새벽", label: "FOMC 의사록", min: 4 * 60 });
  for (let date = from; date <= to; date = addDays(date, 1)) {
    for (const r of krReleasesOn(date)) out.push({ date, time: `오전 ${r.min / 60}시`, label: r.label, min: r.min });
  }
  for (const r of releases) {
    const label = US_RELEASE_LABEL[r.id];
    const hour = usSummerTime(r.date) ? 9 : 10;
    if (label && inside(r.date)) out.push({ date: r.date, time: `밤 ${hour}:30`, label, min: (hour + 12) * 60 + 30 });
  }
  return out;
}

/** 브리핑을 만들고 다음 같은 때 브리핑까지(하루) 나올 숫자. 나오는 차례로. 앵커 원고의 닫는 문단에 넘긴다(lib/server/anchor.ts calendarOf) */
export function soonNumbers(date: string, slot: "am" | "pm", releases: readonly { id: number; date: string }[]): NextNumber[] {
  const from = slot === "am" ? 7 * 60 + 10 : 17 * 60 + 10;
  const at = (x: { date: string; min: number }) => daysBetween(date, x.date) * 24 * 60 + x.min;
  return numbersBetween(date, addDays(date, 1), releases)
    .filter((x) => at(x) > from && at(x) <= from + 24 * 60)
    .sort((a, b) => at(a) - at(b))
    .map(({ date: d, time, label }) => ({ date: d, time, label }));
}

/** 앞으로 이레 동안 정부·중앙은행이 내는 숫자(때와 이름). 원고의 '12월 31일 새벽 의사록'처럼 소식에 시각이 없는 말을 확인할 때 자료로 준다(lib/server/anchor.ts, 2026-12-27) */
export const officialWeek = (date: string, releases: readonly { id: number; date: string }[]): string[] =>
  spokenAhead(
    numbersBetween(date, addDays(date, 7), releases)
      .sort((a, b) => a.date.localeCompare(b.date) || a.min - b.min)
      .map(({ date: d, time, label }) => ({ date: d, time, label })),
  );

/** 오늘·내일로 말하는 일정 줄: '오늘 밤 10시 30분, 미국 GDP·미국 개인소비지출(PCE) 물가'. 같은 시각에 나오는 것은 한 줄로 */
export function spokenSoon(list: readonly NextNumber[], today: string): string[] {
  const lines = new Map<string, string[]>();
  for (const x of list) {
    const when = `${x.date === today ? "오늘" : "내일"} ${spokenTime(x.time)}`;
    lines.set(when, [...(lines.get(when) ?? []), x.label]);
  }
  return [...lines].map(([when, labels]) => `${when}, ${labels.join("·")}`);
}

/** 화면 시각을 소리 내어 읽는 말로: '밤 10:30' → '밤 10시 30분' */
const spokenTime = (time: string) => time.replace(/(\d+):30$/, "$1시 30분");

/**
 * 다음 주(그 주 월요일 + 7일부터 7일)에 나올 숫자와 투자자 날짜. 날짜 차례, 같은 날 같은 이름은 한 번
 */
export function nextWeekNumbers(start: string, releases: readonly { id: number; date: string }[]): NextNumber[] {
  const from = addDays(start, 7);
  const out: NextNumber[] = numbersBetween(from, addDays(start, 13), releases)
    .sort((a, b) => a.min - b.min)
    .map(({ date, time, label }) => ({ date, time, label }));
  // 다음 주 투자자 날짜(새해 첫 거래일·동시 만기·휴장, 2026-12-27)
  for (const d of marketDays(from)) if (!d.follow) out.push({ date: d.date, time: d.kind === "year_first" ? "오전 10시" : "", label: DAY_LABEL[d.kind] ?? d.title });
  const seen = new Set<string>();
  return out.sort((a, b) => a.date.localeCompare(b.date)).filter((x) => (seen.has(`${x.date}${x.label}`) ? false : (seen.add(`${x.date}${x.label}`), true)));
}

/** 앵커 원고에 넘기는 다음 주 일정 줄: '12월 30일 수요일 오전 8시, 한국 11월 산업활동동향'(core/briefing-script BriefingScriptInput.ahead) */
export const spokenAhead = (list: readonly NextNumber[]): string[] =>
  list.map((x) => `${Number(x.date.slice(5, 7))}월 ${Number(x.date.slice(8, 10))}일 ${dayName(x.date)}요일${x.time ? ` ${spokenTime(x.time)}` : ""}, ${x.label}`);

// ---- 일정 칸(2026-12-26 리포트 점검 → 사용자 '위에 고칠것 모두 작업해서 이대로 만들고') ----

/** 값과 기준을 나눈다: '전월 대비 0.1% 하락' → 0.1% 하락 + 전월 대비, '1.5%로 인상' → 1.5% + 인상 */
export function splitValue(text: string): { value: string; sub?: string } {
  const t = text.trim();
  const basis = /^((?:전년|전월|전분기|작년|지난해|연율|1년 전)[^\d−+-]*?)\s+(?=[\d−+-])(.+)$/.exec(t);
  if (basis) return { value: basis[2]!, sub: basis[1]! };
  const move = /^([\d.,]+%)로\s+(\S+)$/.exec(t);
  return move ? { value: move[1]!, sub: move[2]! } : { value: t };
}

/** 예전 결과(실제 값을 따로 적지 않은 것)의 실제 값: 결과 한 줄에 %가 하나뿐일 때만 그 값과 움직임('0.1% 하락') */
export function actualFrom(headline: string): string | undefined {
  const all = [...headline.matchAll(/(\d[\d.,]*%)(?!p)(?:로|를|을|가)?\s*(인상|인하|동결|상승|하락|증가|감소|보합)?/g)];
  if (all.length !== 1) return undefined;
  return [all[0]![1], all[0]![2]].filter(Boolean).join(" ");
}

/** 같은 이야기로 보는 말 묶음(관련 기사를 일정과 견준다) */
const STORY: RegExp[] = [/물가|PPI|CPI|PCE|인플레/, /금리|연준|FOMC|금통위|긴축/, /소비(?!자물가)|소매/, /고용|실업|일자리/, /GDP|성장률/, /엔화|일본|엔·/, /환율|원·달러/, /반도체|HBM|D램|메모리/];
/** 어느 기사에나 나와 견줄 수 없는 말 */
const COMMON = /^(?:미국|한국|국내|정부|증시|시장|코스피|코스닥|긴장|기대|부담|전망|발표|결정|숫자|투자|향방|갈림|이번|다음|내년|올해|주요|커질|가를|지난주|마감)/;
const squashed = (s: string) => s.replace(/[\s·,]/g, "");

/**
 * 이 기사가 이 일정 이야기인지: 일정 이름·관점·볼 숫자 이름과 같은 말 묶음이거나 같은 낱말(두 글자부터, 흔한 말 빼고)이 있으면.
 * 2026-12-26 점검: 일본은행 일정에 '미 연준 인상'과 미국 물가 일정에 '코스피 5.36% 급락'이 붙었다
 */
export function sameTopic(event: Pick<OutlookEvent, "title" | "watch">, news: string): boolean {
  const mine = `${event.title} ${event.watch?.label ?? ""}`;
  if (STORY.some((re) => re.test(mine) && re.test(news))) return true;
  const flat = squashed(news);
  return mine.split(/[\s,·]+/).some((w) => w.length >= 2 && !COMMON.test(w) && flat.includes(squashed(w)));
}

/** 앞 글(일정)에 이미 나온 말이 절반을 넘는지: 관심사별 글이 같은 일정을 되풀이하면 빼려고 */
export function repeats(text: string, before: string): boolean {
  // 조사가 달라도 같은 말로 보게 앞 두세 글자만
  const stems = [...new Set(text.split(/[\s,.·'"()]+/).filter((w) => w.length >= 2).map((w) => w.slice(0, w.length > 3 ? 3 : 2)))];
  if (stems.length < 4) return false;
  return stems.filter((w) => before.includes(w)).length / stems.length >= 0.5;
}

/** Free 권유 물음에 쓰는 말: 일정이 닿는 쪽 */
const TAG_ASK: Record<OutlookEvent["tags"][number], string> = {
  "국내 주식": "국내 증시",
  "미국 주식": "뉴욕 증시",
  반도체: "반도체",
  "AI·빅테크": "빅테크",
  "금리·대출": "금리",
  환율: "환율",
  부동산: "부동산",
  코인: "코인",
  "물가·생활비": "물가",
  "고용·경기": "경기",
  "정책·규제": "정책",
};

/**
 * Free 그날 끝의 물음(2026-12-26 시안): '일본은행 결정 뒤, 환율과 국내 증시는 어느 쪽일까요?'. 일정 이름과 같은 말(물가 발표에 '물가', 금리 결정에 '금리')은 묻지 않는다
 */
export function askAbout(event: Pick<OutlookEvent, "title" | "tags">): [string, string] {
  const name = eventPlainName(event.title);
  const rate = isRateDecision(event.title);
  const known = rate || /물가|고용|소매판매|GDP|산업활동|수출/.test(name);
  const topics = event.tags.map((t) => TAG_ASK[t]).filter((t) => !name.includes(t) && !(rate && t === "금리") && t !== "부동산");
  const two = [...new Set([...(rate ? ["환율", "물가"] : topics), "국내 증시", "환율"])].slice(0, 2) as [string, string];
  const after = known ? `${name} ${rate ? "결정" : "발표"} 뒤,` : `${name.replace(/\s*(?:발표|결과)$/, "")} 결과 뒤,`;
  return [after, `${josa(two[0], "과", "와")} ${josa(two[1], "은", "는")} 어느 쪽일까요?`];
}
