import { expectLine } from "@maengo/core/expect";
import { addDays, kstDate } from "@maengo/core/kst";
import { briefingOps } from "@maengo/core/market-days";
import type { WeekEvent } from "./issue-view";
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
/** 퇴근길 브리핑이 열리는 때(17:10)부터 시장 운영 소식도 퇴근길 것(내일 이야기)으로 */
const PM_FROM = 17 * 60 + 10;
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
