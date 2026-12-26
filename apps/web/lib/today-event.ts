import { kstDate } from "@maengo/core/kst";
import type { WeekEvent } from "./issue-view";

// 오늘 화면 머리 아래 '오늘 일정' 한 줄(2026-12-19 사용자 시안 C1 '머리 아래 한 줄' 고름).
// 결제는 이번 주 리포트에서 나오는데(핫부스터 reason 'report' 2/7, 'listen'·'revisit' 0/10) Free는 리포트를 거의 열지 않아(지난주 30명 중 3명)
// 오늘 화면에서 오늘 일정 → 그 결과(리포트)로 가는 길을 한 줄 낸다. 일정·시장 예상은 리포트와 같은 것(weekRailEvents)을 쓴다.

/** 발표 시각('22:30', 한국 시각)과 견줄 하루 중 분(0~1439) */
export type EventClock = NonNullable<WeekEvent["clock"]>;

/**
 * 미국 서머타임인지(3월 둘째 일요일 ~ 11월 첫째 일요일, 날짜만 본다). 미국 발표는 동부 8시 30분·FOMC는 오후 2시라
 * 서머타임엔 한국 시각이 한 시간 당겨진다(밤 9:30·새벽 3시). 리포트의 '다음 주 일정'(report-view nextWeekNumbers)은 겨울 시각 한 가지로만 적어 둔다
 */
function usSummerTime(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  // 그 달 n번째 일요일의 날짜
  const sunday = (month: number, n: number) => 1 + ((7 - new Date(Date.UTC(y, month - 1, 1)).getUTCDay()) % 7) + (n - 1) * 7;
  return (m > 3 && m < 11) || (m === 3 && d >= sunday(3, 2)) || (m === 11 && d < sunday(11, 1));
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * 일정의 발표 시각(한국 시각). 발표 일정 표에서 온 일정(source 'calendar': 미국 지표·FOMC·금통위)만 안다.
 * 소식·브리핑 확인거리에서 온 일정은 시각을 몰라 없다(화면은 시각 자리에 날짜를 보인다). 금통위는 정확한 시각을 정해 두지 않아 '오전'
 */
export function eventClock(e: { date: string; title: string; source?: string }): EventClock | undefined {
  if (e.source !== "calendar") return undefined;
  const summer = usSummerTime(e.date);
  const at = (min: number): EventClock => ({ text: hhmm(min), min });
  if (/FOMC|연준/.test(e.title)) return at(summer ? 3 * 60 : 4 * 60);
  if (/한국은행|금통위|금융통화위원회/.test(e.title)) return { text: "오전", min: 10 * 60 };
  if (/고용보고서|비농업|소비자물가|CPI|생산자물가|PPI|소매판매|GDP|국내총생산|PCE|개인소비지출|실업수당|내구재/.test(e.title)) return at(summer ? 21 * 60 + 30 : 22 * 60 + 30);
  return undefined;
}

/**
 * 이슈 분석 확인거리(소식에서 온 일정)의 발표 시각(2026-12-26 일정 줄 시각). 확인거리 날짜는 발표하는 나라의 날짜라
 * 미국 지표(동부 8시 30분 = 한국 같은 날 밤)와 금통위(오전)만 안다. FOMC(동부 오후 2시)는 한국 날짜로 다음 날 새벽이라 날짜와 시각이 어긋나 쓰지 않는다.
 * 미국 지표는 '미국'·'美'가 제목에 있을 때만(한국 소비자물가·GDP는 오전 8시라 다르다)
 */
export function watchClock(title: string, date: string): EventClock | undefined {
  if (/FOMC|연준/.test(title)) return undefined;
  if (/한국은행|금통위|금융통화위원회/.test(title)) return { text: "오전", min: 10 * 60 };
  if (/미국|美/.test(title)) return eventClock({ date, title, source: "calendar" });
  return undefined;
}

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
