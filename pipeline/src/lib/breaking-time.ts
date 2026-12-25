import { addDays, isMarketClosedDate, kstDate } from '@maengo/core/kst';

// 장중 급변 알림(pipeline/src/breaking.ts)의 시간 계산·제목 다듬기. DB·네트워크 없이 시험한다(__tests__/breaking-time.test.ts)

/** 장 시간(KST 분) */
const OPEN_MIN = 9 * 60;
const CLOSE_MIN = 15 * 60 + 40;
export const kstMinutes = (now: Date) => ((now.getUTCHours() + 9) % 24) * 60 + now.getUTCMinutes();
/** KST 요일(0 일요일) */
const kstWeekday = (now: Date) => new Date(now.getTime() + 9 * 3600_000).getUTCDay();

/** 지금 장 시간인지(평일 09:00~15:40 KST). 휴장일(공휴일·연말 휴장)도 장이 아니다(2026-12-25 사용자 '공휴일 알림도 쉬자') */
export function marketOpen(now: Date): boolean {
  const d = kstWeekday(now);
  const m = kstMinutes(now);
  return d >= 1 && d <= 5 && !isMarketClosedDate(kstDate(now)) && m >= OPEN_MIN && m < CLOSE_MIN;
}

/**
 * 밤사이 해외 소식([배경])을 원인 재료로 넘겨도 되는 급변인지: 급변 기사가 오전 10시(KST) 전이면.
 * 그 뒤엔 밤사이 소식이 이미 시초가에 반영됐을 가능성이 커서, 오후 급락의 원인처럼 읽히면 기사에 없는 인과를 만든 셈이 된다
 * (2026-12-12 디스콰이엇 댓글 '오전 10시 이후 급변에는 배경을 빼는 편이 안전', 사용자 '먼저 고치고')
 */
const BACKGROUND_UNTIL_MIN = 10 * 60;
export const backgroundFits = (shockAt: Date) => kstMinutes(shockAt) < BACKGROUND_UNTIL_MIN;

/** 다음 장 시작(다음 거래일 09:00 KST, 휴장일은 건너뜀). 오늘 장 전이면 오늘 09:00 */
export function nextOpen(now: Date): Date {
  let day = kstDate(now);
  if (kstMinutes(now) >= OPEN_MIN) day = addDays(day, 1);
  for (;;) {
    const at = new Date(`${day}T09:00:00+09:00`);
    const d = kstWeekday(at);
    if (d >= 1 && d <= 5 && !isMarketClosedDate(day)) return at;
    day = addDays(day, 1);
  }
}

/** 알림 제목: 통신사 머리표([속보] 등)와 공백을 정리 */
export const breakingTitle = (title: string) =>
  title
    .replace(/^\s*[[【(<]\s*(속보|1보|2보|종합|단독)\s*[\]】)>]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();


/**
 * 장중 급변 알림으로 보내지 않는 제목(2026-12-17): 연합 시세 줄('[코스닥] 24.56p(3.35%) 내린 709.22(개장)')은 알림 제목으로 읽히지 않고,
 * 장 마감 기사('…(장종료)'·'…마감')는 17:10 퇴근길 브리핑이 다룬다. 급변 판정(core/feed isKoreaMarketShock)이 시세 줄·코스닥 뒤쪽 숫자까지 잡게 된 뒤
 * 지난 2주 15:31~15:32 마감 줄 셋이 1시간 반 뒤 퇴근길 앞에 알림을 하나 더 보내고, 12-11 09:01 시세 줄이 '코스피, 美 증시 급락에 3.95% 하락 출발'(09:02)보다 먼저 잡혔다
 */
export const notUrgentTitle = (title: string) => /^\s*\[(코스피|코스닥)\]\s*[\d.,]+\s?p\s?\(/.test(title) || /(장종료|마감)/.test(title);

/** 국내 장이 끝난(15:30 KST) 뒤 나온 기사인지: 마감 정리('코스피, 3.2% 올라 5,500선 탈환', 15:31)는 장중 급변이 아니다(2026-12-17). 작업은 15:40까지 돌아 15:30 전 기사를 마저 본다 */
export const afterClose = (at: Date) => kstMinutes(at) >= 15 * 60 + 30;
