import { expectLine } from "@maengo/core/expect";
import { addDays, isPushDay, kstDate, lastPushEvening } from "@maengo/core/kst";
import { briefingOps } from "@maengo/core/market-days";
import type { JustOut, WeekEvent } from "./issue-view";
import { opsParts } from "./market-preview";

// 오늘 화면 머리 아래 '오늘 일정'(2026-12-19 사용자 시안 C1 '머리 아래 한 줄' 고름 → 2026-12-29 사용자 '오늘 있는 일정은 위에 표시해줘, 캘린더 아이콘도 오늘 날짜 보이는 색상있는 캘린더로').
// 12-29부터 이슈 분석 위에 따로 있던 시장 운영 소식(배당락·휴장·동시만기)도 여기로 합쳤다. 일정·시장 예상은 리포트와 같은 것(weekRailEvents)을 쓴다.
// 결제는 이번 주 리포트에서 나오는데(핫부스터 reason 'report' 2/7, 'listen'·'revisit' 0/10) Free는 리포트를 거의 열지 않아(지난주 30명 중 3명)
// 오늘 화면에서 오늘 일정 → 그 결과(리포트)로 가는 길을 낸다.

// 발표 시각은 결과 알림도 쓰게 core/calendar로 옮겼다(2026-12-26)
export { eventClock, watchClock, type EventClock } from "@maengo/core/calendar";

const kstMin = (now: Date) => ((now.getUTCHours() + 9) % 24) * 60 + now.getUTCMinutes();

/**
 * 오늘 화면에 보일 오늘 일정: 오늘(KST) 일정 가운데 결과가 아직 안 나온 것(open)만, 앞으로 올 시각이 이른 것 먼저.
 * 시각이 이미 지난 일정은 뒤로(결과가 곧 나오니 남겨 둔다), 시각을 모르는 일정은 시각을 아는 것 뒤에 리포트 차례대로
 */
export function todayEvents(events: readonly WeekEvent[], now: Date = new Date()): WeekEvent[] {
  const today = kstDate(now);
  const nowMin = kstMin(now);
  const rank = (e: WeekEvent): [number, number, number] => [e.clock && e.clock.min < nowMin ? 1 : 0, e.clock?.min ?? Infinity, e.index];
  return events.filter((e) => e.date === today && e.open).sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] < y[1] ? -1 : 1) || x[2] - y[2];
  });
}

const AM_FROM = 7 * 60 + 10;
/** 퇴근길 브리핑이 열리는 때(17:10)부터 시장 운영 소식도 퇴근길 것(내일 이야기)으로 */
const PM_FROM = 17 * 60 + 10;

/** 이보다 오래된 결과는 '막 나온'이 아니다 */
const JUST_OUT_MS = 20 * 3600_000;
/** '막 나온 결과'로 볼 시작 시각(ms): 20시간 전. 알림이 가는 날엔 마지막 알림 저녁까지 거슬러(월요일이면 금요일 밤 미국 고용, 2027-01-02) */
export const justOutSince = (now: Date): number => {
  const today = kstDate(now);
  return Math.min(now.getTime() - JUST_OUT_MS, isPushDay(today) ? lastPushEvening(today) : Infinity);
};

/**
 * 오늘 일정이 아직 남은 날에도 막 나온 결과 줄을 같이 보일지(2027-01-02): 이번 브리핑 차례에 나온 결과만. 퇴근길 전(17:10)에는 마지막 알림 저녁 뒤(보통 어제 17:10, 월요일이면 금요일), 그 뒤에는 오늘 07:10 뒤.
 * 아침 알림 제목이 밤사이 결과일 때(pipeline lib/result-news leadNight) 눌러 온 화면에 그 결과가 보여야 한다. 전엔 오늘 발표가 하나라도 남으면 결과 줄이 없었다.
 * 오늘 볼 일정이 없으면 나온 지 20시간 안의 결과를 늘 보인다(lib/server/report justOutResult)
 */
export function showJustOut(events: readonly WeekEvent[], out: JustOut | null, now: Date = new Date()): boolean {
  if (!out) return false;
  if (!todayEvents(events, now).length) return true;
  const today = kstDate(now);
  const at = (day: string, min: number) => Date.parse(`${day}T00:00:00+09:00`) + min * 60_000;
  return out.at >= (kstMin(now) >= PM_FROM ? at(today, AM_FROM) : isPushDay(today) ? lastPushEvening(today) : at(addDays(today, -1), PM_FROM));
}

/**
 * 결과 줄 아래 글: 위에 일정 이름이 이미 있으니 결과 한 줄 앞의 같은 이름은 떼고, '…'로 이은 뒷마디도 뺀다(한 줄이라 잘린다. 전체는 누르면 나오는 일정에 있다).
 * 'FOMC 의사록, 거의 전원이 추가 인상 지지…0.5%p 인상 언급' → '거의 전원이 추가 인상 지지'
 */
export function justOutLine(title: string, line: string): string {
  const rest = line.startsWith(`${title}, `) ? line.slice(title.length + 2) : line;
  const head = rest.split("…")[0]!.trim();
  return head.length >= 8 ? head : rest;
}

/** 오늘 볼 일정도 막 나온 결과도 없는 날: 사흘 안 가장 가까운 일정(결과 전) */
export function nextEvent(events: readonly WeekEvent[], now: Date = new Date()): WeekEvent | null {
  const today = kstDate(now);
  const until = addDays(today, 3);
  return (
    events
      .filter((e) => e.date > today && e.date <= until && e.open)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.clock?.min ?? Infinity) - (b.clock?.min ?? Infinity) || a.index - b.index)[0] ?? null
  );
}

/** 오늘 일정 줄 하나: 시장 운영 소식(배당락·휴장)이거나 이번 주 리포트 일정 */
export type AgendaRow = { kind: "ops"; date: string; title: string; note?: string } | { kind: "event"; date: string; title: string; note?: string; event: WeekEvent };

export interface Agenda {
  /** 달력 아이콘에 보일 날짜(YYYY-MM-DD). 오늘 것이 하나라도 있으면 오늘, 모두 앞일이면 그 가운데 가장 이른 날 */
  day: string;
  /** 오늘 것이 있는지(없으면 '다음 일정') */
  isToday: boolean;
  rows: AgendaRow[];
}

/** 한 번에 보일 줄 수 */
export const AGENDA_MAX = 3;
const WEEK = "일월화수목금토";

/** 시장 운영 소식 한 줄이 말하는 날: '내일 배당락'은 내일, '월요일 올해 마지막 거래일'은 다음 월요일, 나머지는 오늘 */
function opsDate(line: string, today: string): string {
  if (line.startsWith("내일 ")) return addDays(today, 1);
  const w = /^(?:이번 )?([일월화수목금토])요일 /.exec(line)?.[1];
  if (!w) return today;
  const gap = (WEEK.indexOf(w) - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7;
  return addDays(today, gap || 7);
}

const OPS_NAME = [/배당락/, /결산\s?배당/, /휴장/, /동시\s?만기/, /마지막 거래일/, /서머타임/];
const WEEKDAY = (d: string) => `${WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]}요일`;
/**
 * 일정 이름과 덧붙임: 리포트 제목은 '한국 11월 산업활동, 생산 반등하면 경기 기대' 꼴이라 한 줄에 다 안 들어가 앞마디를 이름으로, 덧붙임은 시장 예상(없으면 뒷마디).
 * 직전 값은 넣지 않는다(시각·종 옆 좁은 자리라 '직…'으로 잘렸다, 리포트에 있다)
 */
function eventParts(e: WeekEvent): { title: string; note: string } {
  const [, name, tail] = /^(.+?),\s+(.+)$/.exec(e.title) ?? [];
  return { title: name ?? e.title, note: e.expect ? expectLine(e.expect) : (tail ?? "") };
}

/**
 * 머리 아래 오늘 일정: 시장 운영 소식(배당락·휴장·동시만기)과 오늘 발표·회의를 한 달력 옆에 셋까지. 시장 운영 소식은 저장된 브리핑 것이 아니라 지금 날짜로 셈한다
 * (아침 7시 10분 전에 어제 퇴근길 브리핑을 보여 줄 때 '내일 배당락'이 남지 않게). 오늘 것이 하나도 없고 막 나온 결과도 없으면(out) 사흘 안 다음 일정 하나. 아무것도 없으면 null
 */
export function todayAgenda(events: readonly WeekEvent[], now: Date = new Date(), out = false): Agenda | null {
  const today = kstDate(now);
  const ops: AgendaRow[] = briefingOps(today, kstMin(now) < PM_FROM ? "am" : "pm").map((line) => ({ kind: "ops", date: opsDate(line, today), ...opsParts(line) }));
  // 리포트 일정에도 같은 것이 있으면 시장 운영 소식 한 줄만
  const told = (title: string) => OPS_NAME.some((re) => re.test(title) && ops.some((o) => re.test(o.title)));
  const todays: AgendaRow[] = todayEvents(events, now).filter((e) => !told(e.title)).map((e) => {
    const { title, note } = eventParts(e);
    return { kind: "event", date: today, title, ...(note ? { note } : {}), event: e };
  });
  // 오늘 것 먼저, 앞일(내일 배당락)은 뒤로
  const rows = [...ops.filter((r) => r.date === today), ...todays, ...ops.filter((r) => r.date !== today)].slice(0, AGENDA_MAX);
  if (!rows.length && !out) {
    const next = nextEvent(events, now);
    if (next) {
      const when = next.date === addDays(today, 1) ? "내일" : WEEKDAY(next.date);
      const { title, note } = eventParts(next);
      rows.push({ kind: "event", date: next.date, title, note: [when, note].filter(Boolean).join(", "), event: next });
    }
  }
  if (!rows.length) return null;
  const isToday = rows.some((r) => r.date === today);
  return { day: isToday ? today : rows.map((r) => r.date).sort()[0]!, isToday, rows };
}
