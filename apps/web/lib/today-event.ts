import { addDays, kstDate } from "@maengo/core/kst";
import type { WeekEvent } from "./issue-view";

// 오늘 화면 머리 아래 '오늘 일정' 한 줄(2026-12-19 사용자 시안 C1 '머리 아래 한 줄' 고름).
// 결제는 이번 주 리포트에서 나오는데(핫부스터 reason 'report' 2/7, 'listen'·'revisit' 0/10) Free는 리포트를 거의 열지 않아(지난주 30명 중 3명)
// 오늘 화면에서 오늘 일정 → 그 결과(리포트)로 가는 길을 한 줄 낸다. 일정·시장 예상은 리포트와 같은 것(weekRailEvents)을 쓴다.

// 발표 시각은 결과 알림도 쓰게 core/calendar로 옮겼다(2026-12-26)
export { eventClock, watchClock, type EventClock } from "@maengo/core/calendar";

/**
 * 오늘 화면에 보일 오늘 일정 하나: 오늘(KST) 일정 가운데 결과가 아직 안 나온 것(open)만, 앞으로 올 시각이 이른 것 먼저.
 * 시각이 이미 지난 일정은 뒤로(결과가 곧 나오니 남겨 둔다), 시각을 모르는 일정은 시각을 아는 것 뒤에 리포트 차례대로. 없으면 null(줄을 그리지 않는다)
 */
export function todayEvent(events: readonly WeekEvent[], now: Date = new Date()): WeekEvent | null {
  const today = kstDate(now);
  const nowMin = ((now.getUTCHours() + 9) % 24) * 60 + now.getUTCMinutes();
  const rank = (e: WeekEvent): [number, number, number] => [e.clock && e.clock.min < nowMin ? 1 : 0, e.clock?.min ?? Infinity, e.index];
  const list = events.filter((e) => e.date === today && e.open).sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || (x[1] === y[1] ? 0 : x[1] < y[1] ? -1 : 1) || x[2] - y[2];
  });
  return list[0] ?? null;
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
