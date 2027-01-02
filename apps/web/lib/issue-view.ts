import { MARKET_SERIES, formatMarket, type InsightMarket, type MarketKey } from "@maengo/core/markets";
import { monthEdge } from "@maengo/core/issue";
import { daysBetween, dueOf, watchFollowable } from "@maengo/core/calendar";
import { sameStory } from "@maengo/core/same-story";
import { arrowSign, tidyAmount } from "./insight-card";
import { watchClock } from "./today-event";
import type { BriefingInsight } from "@/lib/server/briefing-insight";

// 오늘의 이슈 분석 형식 21 화면 계산(2026-12-04 시안): 숫자판 칸·머리 근거 그래프·이번 주 일정 줄. 그리기 없이 글과 숫자만(테스트한다).

type Flow = BriefingInsight["flows"][number];

/** 이슈 확인거리 j번째의 예정일: 그 브리핑이 붙인 날짜(watchDates, 결과 알림 신청도 이것을 쓴다), 없으면 글 속 날짜(base 기준) */
export function watchDue(f: Pick<Flow, "watch" | "watchDates">, j: number, base: string): string | null {
  return f.watchDates?.[j] || dueOf(f.watch?.[j] ?? "", base) || null;
}

/**
 * 결과 알림(종)을 걸 수 있는 확인거리인지: 날짜가 정해진 일정만(core/calendar watchFollowable, 2026-12-25 사용자 '결과 알림 받아야 되는 항목들도 이벤트 중심으로해').
 * 서버(lib/server/result-follows addWatchFollow)도 같은 규칙으로 막는다
 */
export const followableWatch = (f: Pick<Flow, "watch" | "watchDates">, j: number, base: string) => watchFollowable(f.watch?.[j] ?? "", watchDue(f, j, base));
export type Dir = "up" | "down" | "flat";

// 오름·내림 색(오르면 빨강 rise·내리면 파랑 fall, 사용자 2026-12-04). 'use client' 파일에 두면 서버 컴포넌트(리포트)에서
// 참조 객체가 되어 DIR_TEXT[dir]가 undefined였다(2026-12-04 점검: 리포트 ▲12.3%가 남색) — 그래서 여기(평범한 모듈)에 둔다
/** 오름·내림 글자 색 */
export const DIR_TEXT: Record<Dir, string> = { up: "text-rise", down: "text-fall", flat: "text-ink" };
/** 오름·내림 선 색 */
export const DIR_STROKE: Record<Dir, string> = { up: "var(--color-rise)", down: "var(--color-fall)", flat: "var(--color-ink)" };

/** 칸·그래프에 쓰는 짧은 지표 이름 */
export const SHORT_NAME: Record<MarketKey, string> = {
  kospi: "코스피",
  kosdaq: "코스닥",
  usdkrw: "원·달러",
  ktb3y: "국고채 3년",
  ktb10y: "국고채 10년",
  base: "기준금리",
  jpykrw: "원·엔(100엔)",
  cnykrw: "원·위안",
  eurkrw: "원·유로",
  mortgage: "주택담보대출",
  jeonse: "전세자금대출",
  credit: "신용대출",
};

/**
 * 칸의 큰 숫자를 숫자와 작은 단위로: '▼62억 달러' → '▼62' + '억 달러', '1,326원' → '1,326' + '원', '2.7%'·'3.77%'는 %까지 크게.
 * 증감(▲·▼, 예전 +·-·−도)이 있으면 오름·내림(시장 색), 없으면 flat(검은 글자). 부호는 ▲·▼로 바꿔 돌려준다(2026-12-04 표기 통일)
 */
export function figureParts(value: string): { num: string; unit: string; dir: Dir } {
  const v = arrowSign(value);
  // 범위('1.9~2.5%')와 '9만 3,332명'·'1억 5천만 원'처럼 만·억·천 뒤에 숫자가 이어지면 한 덩어리, '▼62억 달러'·'9.3만 명'처럼 끝나면 '억 달러'·'만 명'은 작은 단위.
  // '천'은 뒤에 만·억·조나 단위가 오면 숫자에 붙인다('5천' + '만 원', '8만 5천' + '명'), %p는 숫자와 함께 크게(2026-12-04 리뷰)
  // '약 87조 원'의 '약', '1만~6만 달러'의 앞 '만', '5만 9천여 명'의 '천'도 숫자에 붙인다(2026-12-27 점검)
  const NUM = "(?:[\\d,.]+[만억조]\\s?(?=\\d))*[\\d,.]+(?:천(?=[만억조]|여|대|\\s?[명원개가구]|$))?";
  const m = new RegExp(`^([▲▼−-]?(?:약\\s)?${NUM}(?:[만억조천]?[~∼]−?${NUM}[만억조]?)?(?:%p|%)?)\\s*(.*)$`).exec(v);
  const dir: Dir = v.startsWith("▲") ? "up" : v.startsWith("▼") ? "down" : "flat";
  if (!m) return { num: v, unit: "", dir };
  return { num: m[1]!, unit: m[2]!.trim(), dir };
}

/** 일별은 거래일 다섯 날 앞, 월별은 전달 값과 견준다 */
function before(m: InsightMarket) {
  const monthly = MARKET_SERIES[m.key].cycle === "M";
  const p = monthly ? m.points.at(-2) : m.points[Math.max(0, m.points.length - 6)];
  return { p, versus: monthly ? "전달보다" : "일주일 새" };
}

/** 등락 글: 금리는 '▲0.14%p', 환율은 '▼17.8원', 지수는 '▲3.2%' */
export function moveText(key: MarketKey, from: number, to: number): { text: string; dir: Dir } {
  const unit = MARKET_SERIES[key].unit;
  const diff = to - from;
  const dir: Dir = Math.abs(diff) < 1e-9 ? "flat" : diff > 0 ? "up" : "down";
  const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "";
  if (unit === "%") return { text: dir === "flat" ? "보합" : `${arrow}${Math.abs(diff).toFixed(2)}%p`, dir };
  if (unit === "원") return { text: dir === "flat" ? "보합" : `${arrow}${Math.abs(diff).toFixed(1)}원`, dir };
  return { text: dir === "flat" ? "보합" : `${arrow}${Math.abs((diff / from) * 100).toFixed(1)}%`, dir };
}

/** ECOS 지표로 만든 칸: '국고채 3년' / '3.77%' / '+0.14%p 일주일 새, 한 달 최고' */
export function marketTile(m: InsightMarket): { label: string; num: string; unit: string; move: string; dir: Dir; cap: string; spark: number[] } | null {
  const last = m.points.at(-1);
  const { p, versus } = before(m);
  if (!last || !p) return null;
  const mv = moveText(m.key, p.value, last.value);
  const shown = formatMarket(m.key, last.value);
  const unit = MARKET_SERIES[m.key].unit === "원" ? "원" : "";
  const edge = MARKET_SERIES[m.key].cycle === "D" ? monthEdge(m.points) : null;
  return {
    label: SHORT_NAME[m.key],
    num: unit ? shown.slice(0, -1) : shown,
    unit,
    move: mv.text,
    dir: mv.dir,
    cap: `${versus}${edge ? `, ${edge}` : ""}`,
    spark: m.points.map((x) => x.value),
  };
}

/** 머리 근거 그래프 한 줄: 왼쪽 이름, 오른쪽 값과 판단, 값들(오래된 것부터), 처음·끝 이름 */
export interface HeadRow {
  key: string;
  name: string;
  right: string;
  dir: Dir;
  values: number[];
  /** 0을 지나는 값이면 0 점선을 긋는다 */
  zero: boolean;
  /** 점이 적은 줄(소식 글 속 값)은 처음과 끝을 글로 단다 */
  first?: string;
  last?: string;
  /** 화면 읽기 글 */
  label: string;
}

/**
 * 소식 글 속 값 글자. 값이 증감(0을 사이에 두거나 음수가 있는 줄, '지난주 +0.01% → 이번 주 −0.01%')이면 ▲·▼, 수준(물가 2.4%·실업률 4.2%)이면 부호 없이.
 * 2026-12-04 리뷰: 모든 양수 %에 ▲가 붙어 물가 2.3%(내림)가 '파랑 ▲2.3%'가 됐다
 */
function seriesValue(v: number, unit: string, change: boolean): string {
  const n = Math.abs(v);
  const num = unit === "%" ? String(n) : n.toLocaleString("ko-KR");
  const sign = change ? (v > 0 ? "▲" : v < 0 ? "▼" : "") : v < 0 ? "−" : "";
  return `${sign}${num}${unit}`;
}

/** 때를 가리키는 말('10월'·'3분기'·'지난주'·'올해 9월 말') */
const TIME_WORD =
  /(?:첫|둘|셋|넷|다섯)째\s?주|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)|(?:한|두|세|네|석|넉)\s?(?:주|달|해)\s전|일주일\s전|(?:지난|이번)?\s?[월화수목금토일]요일|\d{4}년|(?<!\d)20\d{2}(?!\d)|\d{1,2}월|[1-4]\s?(?:[~∼]\s?[1-4]\s?)?분기|상반기|하반기|\d{1,2}일|\d+\s?(?:주일?|달|개월|년|일|분기)\s?전|(?:지난|이번|전|직전)\s?(?:해|달|주|분기)|올해|내년|내후년|작년|재작년|전년|전월|전주|전일|전날|최근|현재|이전|이달|어제|오늘|직전/g;
/** 때에 붙어도 되는 말('2027년 전망'·'9월 말') */
const TIME_TAIL = /전망|예상|추정|잠정|확정|실제|기준|누적|초순|중순|하순|말|초|까지|들어|부터|이후|[\d\s~∼.,·()-]/g;
/**
 * 점들이 한 가지 것을 때 차례로 잰 값인지. '나스닥·S&P500·다우'나 '전체·민간·공공'처럼 서로 다른 것을 견준 값은 선으로 이으면 흐름처럼 읽힌다
 * (2026-12-27 점검: 건설 계약액 시트가 전체 +28.4% → 민간 +37.8% → 공공 −5.6%를 꺾은선으로 그려 계약액이 뚝 떨어진 것처럼 보였다)
 */
export function isTimeline(labels: readonly string[]): boolean {
  if (new Set(labels).size < labels.length) return false;
  const rest = labels.map((l) => (l.match(TIME_WORD) ? l.replace(TIME_WORD, "").replace(TIME_TAIL, "") : null));
  return rest.every((r) => r !== null && r === rest[0]);
}

/** 머리 그래프 오른쪽 글을 하루 등락으로 바꾸는 지수와 그 크기(2%) */
const DAY_MOVE_KEYS: MarketKey[] = ["kospi", "kosdaq"];
const DAY_MOVE = 0.02;

/**
 * 머리 근거 그래프(머리 B, 2026-12-04 사용자 '근거 그래프가 없으면 이미지로'): 제목이 짚은 흐름의 ECOS 지표(한 달 흐름) → 소식 글 속 같은 지표의 날짜별 값.
 * 두 줄까지. 날짜별 숫자가 셋보다 적으면 줄을 만들지 않는다(빈 배열이면 화면은 사진으로).
 * 2026-12-05 사용자 '직선으로 하지 말고 꺾은선으로 해': 점 둘(11월 27일 → 12월 4일)은 어떻게 그려도 곧은 선 하나라 그래프로 치지 않는다
 */
export function headRows(flow: Flow | undefined): HeadRow[] {
  if (!flow) return [];
  const rows: HeadRow[] = [];
  for (const m of flow.markets ?? []) {
    if (rows.length >= 2 || m.points.length < 3) continue;
    const monthly = MARKET_SERIES[m.key].cycle === "M";
    const first = m.points[0]!;
    const last = m.points.at(-1)!;
    const span = monthly ? `${m.points.length - 1}개월` : "한 달";
    // 지수가 하루에 2% 넘게 움직인 날은 그날 등락이 소식이라 오른쪽 글도 하루 등락(2026-12-11 사용자 '급락인데 무슨 한달 사이에 상승 그래프인게 말이되냐??':
    // 코스닥이 그날 −3.5%인데 한 달 전과 견주면 '▲0.4% 한 달'이라 급락 제목 아래 빨간 오름 글이 섰다). 선은 그대로 한 달, 끝이 꺾여 내려간다
    const prev = m.points.at(-2)!;
    const day = !monthly && DAY_MOVE_KEYS.includes(m.key) && Math.abs((last.value - prev.value) / prev.value) >= DAY_MOVE ? moveText(m.key, prev.value, last.value) : null;
    const mv = day ?? moveText(m.key, first.value, last.value);
    const edge = monthly || day ? null : monthEdge(m.points);
    const right = `${formatMarket(m.key, last.value)} ${edge ?? `${mv.text} ${day ? "하루" : span}`}`;
    rows.push({
      key: m.key,
      name: `${SHORT_NAME[m.key]}, ${span}`,
      right,
      dir: mv.dir,
      values: m.points.map((p) => p.value),
      zero: false,
      label: `${SHORT_NAME[m.key]} ${span} 흐름, ${right}`,
    });
  }
  const s = flow.series;
  // 위에서 한 달 흐름으로 그린 지표를 소식 글 속 값으로 또 그리지 않는다(2026-12-05 사용자 '차트 위치도 이상해':
  // '코스피, 한 달' 아래 '코스피 11월 27일 → 12월 4일' 두 점 선이 또 나와, 급락 제목 옆에 빨간 오름선이 섰다)
  const norm = (t: string) => t.replace(/\s|지수/g, "");
  const drawn = (flow.markets ?? []).filter((m) => rows.some((r) => r.key === m.key)).map((m) => norm(SHORT_NAME[m.key]));
  const dup = !!s && drawn.some((n) => norm(s.name).includes(n) || n.includes(norm(s.name)));
  if (s && !dup && s.points.length >= 3 && rows.length < 2 && isTimeline(s.points.map((p) => p.label))) {
    const vals = s.points.map((p) => p.value);
    const first = s.points[0]!;
    const last = s.points.at(-1)!;
    const diff = last.value - first.value;
    const dir: Dir = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
    // 0을 사이에 두는 값(지난주 +0.01% → 이번 주 −0.01%)이면 0 점선. 음수가 있으면 증감 줄로 본다(▲▼)
    const crosses = Math.min(...vals) <= 0 && Math.max(...vals) >= 0;
    const change = Math.min(...vals) < 0;
    rows.push({
      key: `series:${s.name}`,
      name: s.name,
      // 끝 날짜는 그래프 아래 끝 점 밑에 단다(오른쪽 값 옆에 또 쓰지 않게)
      right: seriesValue(last.value, s.unit, change),
      dir,
      values: vals,
      zero: crosses,
      first: `${first.label} ${seriesValue(first.value, s.unit, change)}`,
      last: last.label,
      label: `${s.name}, ${s.points.map((p) => `${p.label} ${seriesValue(p.value, s.unit, change)}`).join(", ")}`,
    });
  }
  return rows;
}

/** 'D-day'·'D-3' */
export function dDay(date: string, today: string): string {
  const n = daysBetween(today, date);
  return n <= 0 ? "D-day" : `D-${n}`;
}

/**
 * 일정 줄 아래 날짜 글: 오늘·내일·'12월 10일'. 오늘·내일 일정에 발표 시각(한국 시각)을 알면 그 자리에 시각을('22:30'·'오전', 2026-12-26 점검:
 * 미국 발표는 밤 10시 30분, FOMC는 새벽이라 'D-day 오늘'만으로는 언제 결과가 나오는지 몰랐다). 위 줄 D-day·D-1이 날을 말해 준다
 */
export function railDate(date: string, today: string, clock?: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return clock ?? "오늘";
  if (n === 1) return clock ?? "내일";
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

/** 이번 주 일정 줄 하나(리포트 일정 또는 이슈의 확인거리) */
export interface RailItem {
  key: string;
  date: string;
  title: string;
  /** 아래 작은 글('예상 8만 5천 명') */
  sub: string;
  /** 발표 시각(한국 시각 '22:30'·'오전'). 모르면 없다 */
  clock?: string;
  follow: { kind: "report"; start: string; index: number; on: boolean; open: boolean } | { kind: "insight"; flow: number; text: string };
}

/** 리포트 일정(그 주 report_outlooks) 가운데 앞으로의 것: 화면에 보낼 모양 */
export interface WeekEvent {
  start: string;
  index: number;
  date: string;
  title: string;
  watch?: { label: string; value: string };
  /** 시장 예상 값('2.8%로 동결', 오늘 화면 '오늘 일정' 줄이 쓴다, 2026-12-19 사용자 시안 C1 '머리 아래 한 줄' 고름). 소식에 없으면 없다 */
  expect?: string;
  /** 시장 예상 옆 직전 값('2.7%', 2026-12-24 core/expect-prev). 모르면 없다 */
  expectPrev?: string;
  /** 발표 시각(한국 시각, 발표 일정 표에서 온 일정만 안다). 모르면 없다 */
  clock?: { text: string; min: number };
  on: boolean;
  /** 결과 알림을 걸 수 있는지(결과가 아직 안 나왔다) */
  open: boolean;
}

/** 막 나온 일정 결과 한 줄(오늘 화면 '오늘 일정' 자리, 2026-12-26) */
export interface JustOut {
  start: string;
  index: number;
  /** 일정 이름('일본은행 금융정책회의') */
  title: string;
  /** 결과 한 줄('1.5%로 인상, 예상대로') */
  short: string;
  /** 결과를 알아챈 때(ms) */
  at: number;
}

/**
 * 확인거리 글 앞의 날짜('12월 10일 ')를 뗀다(날짜는 줄 왼쪽에 따로 보인다).
 * 날짜 뒤에 토씨가 붙으면('12일부터 적용되는 석유 최고가격') 떼지 않는다: 2026-12-12 '부터 적용되는 석유 최고가격'으로 남았다
 */
export function withoutDate(text: string): string {
  return text.replace(/^(\d{1,2}월\s?)?\d{1,2}일(\s?(오전|오후|밤|새벽)\s?\d{1,2}(시|:\d{2}))?(\s+|$)/, "").trim() || text;
}

type Followup = NonNullable<BriefingInsight["followups"]>[number];

/**
 * 이번 주 일정 맨 위 결과 줄(지난 브리핑 확인거리의 결과): 같은 소식(id)이거나 같은 일정이면 한 줄만, 회원이 결과를 기다린 줄 먼저.
 * 2026-12-10 사용자 '이번 주 일정에도 기준금리 관련된게 거의 중복된 일정이잖아': 그날 아침 '12월 9일 연준의 올해 마지막 기준금리 결정'과
 * '12월 9일 연준 기준금리 발표'가 같은 결과 문장으로 두 줄, 전날 아침엔 같은 소식이 확인거리 셋으로 세 줄이었다(이미 저장된 브리핑도 화면에서 합친다)
 */
export function railResults(followups: readonly Followup[] | undefined): Followup[] {
  const out: Followup[] = [];
  for (const f of [...(followups ?? [])].sort((a, b) => Number(!!b.asked) - Number(!!a.asked))) {
    if (out.some((o) => o.id === f.id || o.result === f.result || sameStory(o.watch, f.watch))) continue;
    out.push(f);
  }
  return out;
}

/**
 * 이번 주 일정 줄(메인 '이번 주 일정', 2026-12-04 시안): 리포트 일정 중 오늘부터 7일 안 + 이슈 분석 확인거리 중 날짜가 7일 안인 것.
 * 같은 일정이면(하루 차이까지, 미국 발표는 한국 날짜로 하루 밀린다) 리포트 일정만, 확인거리끼리도 한 줄만. 결과 줄(results)에 이미 나온 일정은 빼고
 * (2026-12-10: 결과가 나온 연준 금리 결정 옆에 '미국 FOMC' D-day 줄이 또 있었다, core/same-story). 날짜 차례로 네 개까지
 */
export function railItems(events: WeekEvent[], flows: Flow[], today: string, max = 4, results: readonly Followup[] = []): RailItem[] {
  const until = (d: string) => daysBetween(today, d) >= 0 && daysBetween(today, d) <= 7;
  const near = (a: string, b: string) => Math.abs(daysBetween(a, b)) <= 1;
  const same = (o: RailItem, date: string, title: string) => near(o.date, date) && sameStory(o.title, title);
  const done = (date: string, title: string) => daysBetween(today, date) <= 1 && results.some((r) => sameStory(r.watch, title));
  const out: RailItem[] = events
    .filter((e) => until(e.date) && !done(e.date, e.title))
    .map((e) => ({
      key: `r${e.start}:${e.index}`,
      date: e.date,
      title: e.title,
      // '볼 숫자:' 같은 설명 말 없이 숫자만(2026-12-04 사용자 '설명글은 넣지 마')
      sub: e.watch?.value ? `${e.watch.label ? `${e.watch.label} ` : ""}${tidyAmount(e.watch.value)}` : "",
      ...(e.clock ? { clock: e.clock.text } : {}),
      follow: { kind: "report", start: e.start, index: e.index, on: e.on, open: e.open },
    }));
  const squash = (s: string) => s.replace(/\s+/g, "");
  flows.forEach((f, k) =>
    (f.watch ?? []).forEach((w, j) => {
      const date = f.watchDates?.[j];
      // 이번 주 일정 줄에는 결과 알림을 걸 수 있는 일정만(과정·통계·결과를 못 집는 일은 시트의 '다음에 볼 것'에만)
      if (!date || !until(date) || !watchFollowable(w, date)) return;
      const title = withoutDate(w);
      if (done(date, title)) return;
      const words = title.split(/\s+/).filter((x) => x.length >= 2);
      // 리포트 일정과 같은 날에 낱말 둘 이상이 겹치거나, 이름이 달라도 같은 일정(FOMC·연준 금리 결정)이면 한 줄만
      if (out.some((o) => (o.date === date && words.filter((x) => squash(o.title).includes(squash(x))).length >= 2) || same(o, date, title))) return;
      if (out.some((o) => o.follow.kind === "insight" && o.title === title)) return;
      const clock = watchClock(title, date);
      out.push({ key: `i${k}:${j}`, date, title, sub: f.title, ...(clock ? { clock: clock.text } : {}), follow: { kind: "insight", flow: k, text: w } });
    }),
  );
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, max);
}

