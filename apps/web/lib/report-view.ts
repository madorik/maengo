import { addDays } from "@maengo/core/kst";
import { tidyAmount } from "./insight-card";
import { BOK_RATE_DECISIONS, FOMC_DECISIONS, US_RELEASE_LABEL, daysBetween } from "@maengo/core/calendar";
import { MARKET_SERIES, formatMarket, type InsightMarket, type MarketKey } from "@maengo/core/markets";
import type { OutlookEvent } from "@maengo/core/outlook";
import { dayName } from "@maengo/core/report";
import { monthEdge } from "@maengo/core/issue";
import { moveText, SHORT_NAME, type Dir } from "./issue-view";

// 이번 주 리포트 탭(2026-12-04 시안 report2: 이번 주 / 일정 분석 / 수치로 보면 / 결과 기록)의 계산. 그리기 없이 글과 숫자만(테스트한다).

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

/** 이번 주 일정 줄의 상태: 결과 나옴·오늘·앞으로(D-n)·지났는데 결과 대기 */
export type RowState = "done" | "today" | "soon" | "wait";

export interface WeekRow {
  /** Outlook.events 차례 */
  k: number;
  date: string;
  title: string;
  /** 아래 작은 글: 결과 한 문장 → 볼 숫자(설명 말 없이 숫자만, 2026-12-04 사용자 '설명글은 넣지 마') → 맛보기 첫 문장 */
  sub: string;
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
    .sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k)
    .map((e) => {
      const r = resultOf(e.k);
      const watch = e.watch?.value ? `${e.watch.label ? `${e.watch.label} ` : ""}${tidyAmount(e.watch.value)}` : "";
      const state: RowState = r ? "done" : e.date === today ? "today" : e.date > today ? "soon" : "wait";
      const status = state === "done" ? "결과" : state === "today" ? "오늘" : state === "soon" ? `D-${daysBetween(today, e.date)}` : "결과 대기";
      return { k: e.k, date: e.date, title: e.title, sub: (!hideResult && r?.headline) || watch || firstSentence(e.teaser), state, status };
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
  const note = mv.dir === "flat" ? "지난주와 같아요" : edge ? edge.replace("한 달 중 가장 높아요", "한 달 최고").replace("한 달 중 가장 낮아요", "한 달 최저") : `${formatMarket(m.key, prior.value)}에서`;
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

/** 다음 주에 나올 숫자 하나 */
export interface NextNumber {
  date: string;
  /** 'D-6 새벽 4시' */
  when: string;
  label: string;
}

/**
 * 다음 주(그 주 월요일 + 7일부터 7일)에 나올 숫자: FOMC(미국 날짜 다음 날 한국 새벽 4시), 금통위(오전), 미국 지표(FRED 발표일, 한국 같은 날 밤 10:30).
 * 날짜 차례, 같은 날 같은 이름은 한 번
 */
export function nextWeekNumbers(start: string, today: string, releases: readonly { id: number; date: string }[]): NextNumber[] {
  const from = addDays(start, 7);
  const to = addDays(start, 13);
  const inside = (d: string) => d >= from && d <= to;
  const d = (date: string) => `D-${Math.max(0, daysBetween(today, date))}`;
  const out: NextNumber[] = [];
  for (const us of FOMC_DECISIONS) {
    const kst = addDays(us, 1);
    if (inside(kst)) out.push({ date: kst, when: `${d(kst)} 새벽 4시`, label: "FOMC 금리 결정" });
  }
  for (const date of BOK_RATE_DECISIONS) if (inside(date)) out.push({ date, when: `${d(date)} 오전`, label: "한국은행 금리 결정" });
  for (const r of releases) {
    const label = US_RELEASE_LABEL[r.id];
    if (label && inside(r.date)) out.push({ date: r.date, when: `${d(r.date)} 밤 10:30`, label });
  }
  const seen = new Set<string>();
  return out.sort((a, b) => a.date.localeCompare(b.date)).filter((x) => (seen.has(`${x.date}${x.label}`) ? false : (seen.add(`${x.date}${x.label}`), true)));
}
