import { addDays, kstDate } from '@maengo/core/kst';

// 장중 급변 알림(pipeline/src/breaking.ts)의 시간 계산·제목 다듬기. DB·네트워크 없이 시험한다(__tests__/breaking-time.test.ts)

/** 장 시간(KST 분) */
const OPEN_MIN = 9 * 60;
const CLOSE_MIN = 15 * 60 + 40;
export const kstMinutes = (now: Date) => ((now.getUTCHours() + 9) % 24) * 60 + now.getUTCMinutes();
/** KST 요일(0 일요일) */
const kstWeekday = (now: Date) => new Date(now.getTime() + 9 * 3600_000).getUTCDay();

/** 지금 장 시간인지(평일 09:00~15:40 KST). 공휴일은 따로 보지 않는다(급변 기사가 없으니 보내지 않는다) */
export function marketOpen(now: Date): boolean {
  const d = kstWeekday(now);
  const m = kstMinutes(now);
  return d >= 1 && d <= 5 && m >= OPEN_MIN && m < CLOSE_MIN;
}

/** 다음 장 시작(다음 평일 09:00 KST). 오늘 장 전이면 오늘 09:00 */
export function nextOpen(now: Date): Date {
  let day = kstDate(now);
  if (kstMinutes(now) >= OPEN_MIN) day = addDays(day, 1);
  for (;;) {
    const at = new Date(`${day}T09:00:00+09:00`);
    const d = kstWeekday(at);
    if (d >= 1 && d <= 5) return at;
    day = addDays(day, 1);
  }
}

/** 알림 제목: 통신사 머리표([속보] 등)와 공백을 정리 */
export const breakingTitle = (title: string) =>
  title
    .replace(/^\s*[[【(<]\s*(속보|1보|2보|종합|단독)\s*[\]】)>]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

