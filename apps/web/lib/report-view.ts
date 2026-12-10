import { addDays } from "@maengo/core/kst";
import { tidyAmount } from "./insight-card";
import { BOK_RATE_DECISIONS, FOMC_DECISIONS, US_RELEASE_LABEL, daysBetween } from "@maengo/core/calendar";
import { MARKET_SERIES, formatMarket, type InsightMarket, type MarketKey } from "@maengo/core/markets";
import type { OutlookEvent } from "@maengo/core/outlook";
import { sameStory } from "@maengo/core/same-story";
import { grams, wordsIn } from "./head-match";
import { dayName } from "@maengo/core/report";
import { monthEdge } from "@maengo/core/issue";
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

/**
 * 날짜 칸·줄기에 쓰는 짧은 이름: 쉼표·가운뎃점 앞 이름만('증안펀드 논의, 코스피 5,000선 …' → '증안펀드 논의'), 앞의 나라·달은 뗀다. 9자까지
 */
export function shortTitle(title: string): string {
  const head = title.split(/,\s|·|…|:/)[0] ?? title;
  const t = head.replace(/^(미국|한국|국내)\s+/, "").replace(/^\d{1,2}월\s+/, "").trim();
  return t.length > 9 ? t.slice(0, 9).trimEnd() : t;
}

/** 머리 줄기(요일 칸 폭이 좁다)에 쓰는 더 짧은 이름: 짧은 이름의 첫 낱말('엔비디아 보고서' → '엔비디아', '경상수지·GDP 발표' → '경상수지') */
export const tinyTitle = (title: string) => shortTitle(title).split(/\s+/)[0] ?? "";

/** 날짜 페이지 하나: 그날 일정(Outlook.events 차례, 같은 날이면 차례대로) */
/** 리포트 맨 위 제목 뒤에 깔 기사 사진: 그 사진이 나온 일정(k), 사진 주소, 출처 */
export interface ReportHead {
  k: number;
  url: string;
  source: string;
}

/** 머리 사진 후보 소식: 어느 일정(k)의 소식인지, 소식 번호·제목, 이번 주(금요일부터) 요약 소식이면 week와 만든 때 */
export interface HeadCand {
  k: number;
  id: number;
  title: string;
  week?: boolean;
  at?: string;
}

/**
 * 리포트 맨 위 제목에 맞는 기사 사진 후보를 나은 차례로(2026-12-10 사용자 '상단 메인 타이틀에 어울리는 이미지도 해당 관련 기사 이미지로 보여줘').
 * 그 일정과 같은 이야기인 소식(core/same-story: '미국 FOMC'와 '미 연준, 기준금리 인상'은 같고, '대통령, 금리 인상 민생 대책 주문'은 다르다)이면서
 * 제목 낱말이 하나 이상 걸리는 것만. 일정 근거 소식만 보면 지난주 배경 기사(대통령 사진)가 '연준 또 올렸다' 위에 깔려서 이번 주 요약 소식도 본다.
 * 차례: 제목 낱말이 더 걸리는 것 → 이번 주 소식 → 중요한 일정(events 차례) → 최근 것. 맞는 게 없으면 빈 목록(다른 사건의 사진보다 사진 없는 머리가 낫다)
 */
export function headCandidates(headline: string, events: readonly Pick<OutlookEvent, "title">[], cands: readonly HeadCand[]): HeadCand[] {
  if (!headline.trim()) return [];
  const seen = new Set<string>();
  const scored: { c: HeadCand; n: number }[] = [];
  for (const c of cands) {
    const e = events[c.k];
    if (!e || !c.title || seen.has(`${c.k}:${c.id}`)) continue;
    seen.add(`${c.k}:${c.id}`);
    const n = wordsIn(headline, grams(c.title));
    if (n >= 1 && aboutEvent(e.title, c.title)) scored.push({ c, n });
  }
  return scored
    .sort((a, b) => b.n - a.n || Number(!!b.c.week) - Number(!!a.c.week) || a.c.k - b.c.k || (b.c.at ?? "").localeCompare(a.c.at ?? ""))
    .map((x) => x.c);
}

/** 일정 이름에서 흔한 말을 뺀 낱말('미국 FOMC' → FOMC, '경상수지·GDP 발표' → 경상수지·GDP) */
const NAME_STOP = /^(미국|한국|국내|중국|일본|유럽|발표|결정|회의|공개)$/;

/**
 * 소식이 그 일정 이야기인지: 일정 이름(쉼표 앞)과 같은 일정이거나(core/same-story, FOMC = 연준), 이름 낱말('엔비디아'·'GDP')이 소식 제목에 들어 있다.
 * 제목 전체(뒤의 '인상 확률 95%' 같은 말)로 견주면 '대통령, 금리 인상 민생 대책'도 같은 일정이 되어 이름만 본다
 */
function aboutEvent(eventTitle: string, title: string): boolean {
  const name = splitTitle(eventTitle).name;
  if (sameStory(name, title)) return true;
  const low = title.toLowerCase();
  return name.split(/[\s·,]+/).some((w) => w.length >= 2 && !NAME_STOP.test(w) && low.includes(w.toLowerCase()));
}

/** 후보 차례대로 사진이 있는 첫 소식(photos: 소식 번호 → 사진, lib/server/feed.ts storyPhotos). 없으면 null */
export function pickReportHead(ranked: readonly HeadCand[], photos: ReadonlyMap<number, { url: string; source: string }>): ReportHead | null {
  for (const c of ranked) {
    const p = photos.get(c.id);
    if (p) return { k: c.k, url: p.url, source: p.source };
  }
  return null;
}

export interface EventDay {
  date: string;
  ks: number[];
}

/** 일정이 있는 날만 날짜 차례로(2026-12-10 리포트 날짜별 시안: 날짜 칸을 좌우로 밀어 넘긴다) */
export function eventDays(events: readonly (Pick<OutlookEvent, "date"> & { k: number })[]): EventDay[] {
  const by = new Map<string, number[]>();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k)) by.set(e.date, [...(by.get(e.date) ?? []), e.k]);
  return [...by].map(([date, ks]) => ({ date, ks }));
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
    .sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k)
    .map((e) => {
      const r = resultOf(e.k);
      const state: RowState = r ? "done" : e.date === today ? "today" : e.date > today ? "soon" : "wait";
      const status = state === "done" ? "결과" : state === "today" ? "오늘" : state === "soon" ? `D-${daysBetween(today, e.date)}` : "결과 대기";
      const row = { k: e.k, date: e.date, title: e.title, state, status };
      if (!hideResult && r?.headline) return { ...row, sub: r.headline };
      if (e.watch?.value) return { ...row, sub: e.watch.label, value: tidyAmount(e.watch.value) };
      return { ...row, sub: firstSentence(e.teaser) };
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

/** 다음 주에 나올 숫자 하나(화면은 '12/15 화 밤 10:30', 2026-12-07 'D-8 밤 10:30'은 날짜를 몰랐다) */
export interface NextNumber {
  date: string;
  /** 한국 시각('새벽 4시'·'오전'·'밤 10:30') */
  time: string;
  label: string;
}

/**
 * 다음 주(그 주 월요일 + 7일부터 7일)에 나올 숫자: FOMC(미국 날짜 다음 날 한국 새벽 4시), 금통위(오전), 미국 지표(FRED 발표일, 한국 같은 날 밤 10:30).
 * 날짜 차례, 같은 날 같은 이름은 한 번
 */
export function nextWeekNumbers(start: string, releases: readonly { id: number; date: string }[]): NextNumber[] {
  const from = addDays(start, 7);
  const to = addDays(start, 13);
  const inside = (d: string) => d >= from && d <= to;
  const out: NextNumber[] = [];
  for (const us of FOMC_DECISIONS) {
    const kst = addDays(us, 1);
    if (inside(kst)) out.push({ date: kst, time: "새벽 4시", label: "FOMC 금리 결정" });
  }
  for (const date of BOK_RATE_DECISIONS) if (inside(date)) out.push({ date, time: "오전", label: "한국은행 금리 결정" });
  for (const r of releases) {
    const label = US_RELEASE_LABEL[r.id];
    if (label && inside(r.date)) out.push({ date: r.date, time: "밤 10:30", label });
  }
  const seen = new Set<string>();
  return out.sort((a, b) => a.date.localeCompare(b.date)).filter((x) => (seen.has(`${x.date}${x.label}`) ? false : (seen.add(`${x.date}${x.label}`), true)));
}
