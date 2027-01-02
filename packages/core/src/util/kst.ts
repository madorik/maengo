// 모든 날짜 키는 KST 기준이다. 서버가 어느 시간대에서 돌든 결과가 같아야 한다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function kstParts(now: Date) {
  const k = new Date(now.getTime() + KST_OFFSET_MS);
  return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(), wd: k.getUTCDay(), h: k.getUTCHours(), min: k.getUTCMinutes() };
}

/**
 * 브리핑 알림 시각(KST, 'HH:MM'). 2026-12-01 사용자: 출퇴근 시간 설정은 빼고 모두에게 같은 시각에 보낸다(아침 8시 10분·오후 5시 10분).
 * 2026-12-07 사용자 '7시 10분으로 하자': 아침을 7시 10분으로 당겼다(아침 첫 듣기 23번 중 8번이 8시 전, 그 전엔 어제 퇴근길만 들렸다).
 * 배송 시각은 DB(profiles.notify_at·notify_at_pm → plan_deliveries)가 정하므로 이 값을 바꾸면 마이그레이션으로 같이 맞춘다(20261201180000·20261207220000)
 */
export const BRIEFING_TIMES = { am: '07:10', pm: '17:10' } as const;

/**
 * 알림 시각 고르기(2026-12-08 사용자 '브리핑은 지금처럼 정해진 시간에 바로 보이더라도, 알림만 설정된 시간으로 보내는거야'):
 * 브리핑은 모두 BRIEFING_TIMES에 만들어져 바로 보이고, 알림만 회원이 고른 시각(profiles.notify_at·notify_at_pm)에 간다.
 * 10분 단위, 브리핑보다 먼저 알릴 수는 없어 시작은 브리핑 시각. DB plan_deliveries(20261209120000)도 같은 범위로 자른다.
 * 2026-12-09 사용자 '알림 시간을 폭 넓게 설정할 수 있게해줘. 오전 브리핑은 12시까지, 오후는 24시까지'(처음엔 09:50·20:00):
 * 밤에 앱을 쓰는 결제자(22~01시)가 07:10·17:10 알림을 한 번도 누르지 않았다. '24:00'은 그날 퇴근길 알림을 다음 날 0시에 보낸다
 * (DB time·날짜 + '24:00'이 다음 날 0시, 배송은 그 줄을 자정 넘어서도 보낸다 pipeline/src/lib/retry.ts pushDeadline)
 */
export const PUSH_TIME_RANGE = { am: { from: BRIEFING_TIMES.am, to: '12:00' }, pm: { from: BRIEFING_TIMES.pm, to: '24:00' } } as const;
export const PUSH_TIME_STEP_MIN = 10;

const clockMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** 고를 수 있는 알림 시각인지('HH:MM', 그 slot의 범위 안, 10분 단위) */
export function isPushTime(slot: 'am' | 'pm', value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return false;
  const t = clockMin(value);
  const r = PUSH_TIME_RANGE[slot];
  return t % PUSH_TIME_STEP_MIN === 0 && t >= clockMin(r.from) && t <= clockMin(r.to);
}

/** DB 값('07:10:00')을 알림 시각으로. 범위 밖이거나 이상하면 브리핑 시각 */
export function pushTimeOf(slot: 'am' | 'pm', raw: string | null | undefined): string {
  const v = String(raw ?? '').slice(0, 5);
  return isPushTime(slot, v) ? v : BRIEFING_TIMES[slot];
}

/**
 * 오늘(KST) 알림 시각('08:00')에서 graceMs가 지나기 전인지. 하루 맹고는 알림 시각에 지급하므로(2026-10-14 사용자 결정)
 * 00시가 지나도 알림 시각 전에는 오늘 맹고를 만들지 않는다. 처음 받는 사람은 예외(바로 받기)
 * graceMs는 배송을 기다리는 시간(알림 뒤 10분). 시·분만 비교하면 00:00~00:09에 '어제 23:5x'로 보여 모두 알림 뒤가 됐다:
 * 그래서 now의 KST 날짜에 알림 시각을 붙인 절대 시각과 비교한다(23:55 알림이면 다음 날 00:05까지 기다린다)
 */
export function beforeNotify(notifyAt: string, now: Date = new Date(), graceMs = 0): boolean {
  return now.getTime() < notifyTimeMs(notifyAt, now) + graceMs;
}

/** now의 KST 날짜에 알림 시각('07:10')을 붙인 절대 시각(ms) */
export function notifyTimeMs(notifyAt: string, now: Date = new Date()): number {
  const [h = 0, m = 0] = notifyAt.split(':').map(Number);
  const k = kstParts(now);
  return Date.UTC(k.y, k.m - 1, k.d, h, m) - KST_OFFSET_MS;
}

/**
 * 가장 최근에 브리핑이 열린 때(BRIEFING_TIMES 07:10·17:10 KST 중 now 이전 것, ms). 앱 화면은 이 값이 바뀌면 받아 둔 화면을 버리고 새로 받는다
 * (2026-12-09 다녀온 화면 기억 5분, apps/web/components/providers/TodayProvider.tsx)
 */
export function lastBriefingOpenMs(now: Date = new Date()): number {
  const t = now.getTime();
  const am = notifyTimeMs(BRIEFING_TIMES.am, now);
  const pm = notifyTimeMs(BRIEFING_TIMES.pm, now);
  if (t >= pm) return pm;
  if (t >= am) return am;
  return pm - 24 * 60 * 60 * 1000;
}

/** 다음에 브리핑이 열릴 때(ms) */
export function nextBriefingOpenMs(now: Date = new Date()): number {
  const t = now.getTime();
  const am = notifyTimeMs(BRIEFING_TIMES.am, now);
  const pm = notifyTimeMs(BRIEFING_TIMES.pm, now);
  if (t < am) return am;
  if (t < pm) return pm;
  return am + 24 * 60 * 60 * 1000;
}

/** 'YYYY-MM-DD'에 n일을 더한다(KST 날짜 문자열 그대로 계산) */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' */
export function kstDate(now: Date = new Date()): string {
  const { y, m, d } = kstParts(now);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD'(KST 날짜)가 토·일인지 */
export function isWeekendDate(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/**
 * 평일인데 국내 증시(한국거래소)가 쉬는 날과 그 이름(2026-12-13 브리핑 큰 제목 점검: 12-25·12-31·1-1을 평일로 다뤄 '오늘 장' 전제로 제목을 썼다).
 * usClosed: 미국 증시도 쉬는 날. 2027년은 정부 달력(2026-06 발표: 설 2/7 일요일 → 2/9 대체) 기준이라 거래소 휴장일 공지(보통 12월 말)가 나오면 맞춰 본다.
 * 노동절·제헌절은 2026-04부터 관공서 공휴일이고 대체 공휴일도 붙는다(2027년은 둘 다 토요일 → 5/3·7/19, 월력요항 2026-06-29, 2026-12-27 확인).
 * 토·일에 걸친 공휴일(6/6·8/15·10/3·10/9 등)은 주말로 이미 쉬니 넣지 않는다. 임시공휴일·선거일은 정해지면 더한다
 */
export const MARKET_HOLIDAYS: Readonly<Record<string, { name: string; usClosed?: boolean; workday?: true }>> = {
  '2026-12-25': { name: '성탄절', usClosed: true },
  '2026-12-31': { name: '연말 휴장', workday: true },
  '2027-01-01': { name: '신정', usClosed: true },
  '2027-02-08': { name: '설 연휴' },
  '2027-02-09': { name: '설 대체 공휴일' },
  '2027-03-01': { name: '삼일절' },
  '2027-05-03': { name: '노동절 대체 공휴일' },
  '2027-05-05': { name: '어린이날' },
  '2027-05-13': { name: '부처님 오신 날' },
  '2027-07-19': { name: '제헌절 대체 공휴일' },
  '2027-08-16': { name: '광복절 대체 공휴일' },
  '2027-09-14': { name: '추석 연휴' },
  '2027-09-15': { name: '추석' },
  '2027-09-16': { name: '추석 연휴' },
  '2027-10-04': { name: '개천절 대체 공휴일' },
  '2027-10-11': { name: '한글날 대체 공휴일' },
  '2027-12-27': { name: '성탄절 대체 공휴일' },
  '2027-12-31': { name: '연말 휴장', workday: true },
};

/** 평일 공휴일인지(MARKET_HOLIDAYS 가운데 거래소만 쉬는 연말 휴장(workday)은 뺀다: 회사는 나가는 날) */
export const isPublicHoliday = (date: string) => {
  const h = MARKET_HOLIDAYS[date];
  return !!h && !h.workday;
};

/** 국내 증시가 쉬는 날인지(토·일·휴장일) */
export const isMarketClosedDate = (date: string) => isWeekendDate(date) || date in MARKET_HOLIDAYS;

/** date 앞의 마지막 거래일(국내 증시가 열린 날) */
export function lastTradingDay(date: string): string {
  let d = addDays(date, -1);
  while (isMarketClosedDate(d)) d = addDays(d, -1);
  return d;
}

/**
 * 브리핑 알림(푸시)을 보내는 날인지. 토·일에는 보내지 않는다(2026-12-13 사용자 '토일 주말에는 경제 뉴스 기사가 거의 안올라와. 토, 일은 푸시알림 보내지마').
 * 평일 공휴일도 보내지 않는다(2026-12-25 사용자 '공휴일 알림도 쉬자': 성탄절 아침에도 알림 25건이 평소처럼 나갔다). 연말 휴장(12-31)은 공휴일이 아니라 보낸다.
 * 브리핑은 쉬는 날에도 열리고 받은 알림 목록(종)에도 남는다. 출퇴근 브리핑은 그 브리핑 날짜로 본다(금요일 퇴근길 24:00 알림은 토요일 0시에 간다)
 */
export const isPushDay = (date: string) => !isWeekendDate(date) && !isPublicHoliday(date);

/** 이 날 앞에서 마지막으로 알림이 간 날(월요일이면 금요일, 1-4면 12-31) */
export function prevPushDay(date: string): string {
  let d = addDays(date, -1);
  while (!isPushDay(d)) d = addDays(d, -1);
  return d;
}

/** 마지막으로 알림이 간 날 저녁(17:10, ms). 그 뒤에 나온 결과는 아직 아침 알림으로 전하지 않았다(쉬는 날을 건너뛴다) */
export const lastPushEvening = (date: string): number => Date.parse(`${prevPushDay(date)}T17:10:00+09:00`);

/**
 * today 다음으로 알림이 가는 날과 그 이름('내일' 또는 그 요일 '월요일'·'목요일'). 금·토나 공휴일 전날에 '내일 알려 드릴까요?'라고 묻지 않게
 * (12-31 목요일이면 1-1 신정·주말을 건너 '월요일')
 */
export function nextPushDay(today: string): { date: string; label: string } {
  let date = addDays(today, 1);
  while (!isPushDay(date)) date = addDays(date, 1);
  return { date, label: date === addDays(today, 1) ? '내일' : `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}요일` };
}

/** '10월 9일 목요일 아침' */
export function kstGreetingDate(now: Date = new Date()): string {
  const { m, d, wd, h } = kstParts(now);
  const part = h < 5 ? '새벽' : h < 11 ? '아침' : h < 17 ? '오후' : '저녁';
  return `${m}월 ${d}일 ${WEEKDAYS[wd]}요일 ${part}`;
}

function hourLabel(h: number): string {
  if (h === 0) return '밤 12시';
  if (h === 12) return '낮 12시';
  return `${h < 12 ? '오전' : '오후'} ${h % 12}시`;
}

/** 글 작성 시각 → '방금' | '오늘 오전 9시' | '어제 오후 3시' | '10월 6일' */
export function publishedLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (now.getTime() - at.getTime() < 60 * 60 * 1000) return '방금';
  const today = kstDate(now);
  const day = kstDate(at);
  const { h, m, d } = kstParts(at);
  if (day === today) return `오늘 ${hourLabel(h)}`;
  if (day === kstDate(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return `어제 ${hourLabel(h)}`;
  return `${m}월 ${d}일`;
}

/** 피드 날짜 'YYYY-MM-DD' → '오늘' | '어제' | '10월 6일 화요일' */
export function kstDayLabel(date: string, now: Date = new Date()): string {
  const today = kstDate(now);
  if (date === today) return '오늘';
  if (date === kstDate(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return '어제';
  return kstDateLabel(date);
}

/** 'YYYY-MM-DD' → '12월 3일 목요일'(오늘·어제로 바꾸지 않는다) */
export function kstDateLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEKDAYS[d.getUTCDay()]}요일`;
}

/** '07:00' → '아침 7시', '12:00' → '낮 12시', '21:30' → '밤 9시 30분', '00:30' → '밤 12시 30분', '05:10' → '새벽 5시 10분' */
/** 시(0~24)의 때 이름: 0·24시 밤, 새벽, 아침, 12시 낮, 오후, 저녁, 밤. 알림 시각 바퀴 왼쪽 글자도 이것(오전·오후로는 낮 12시·자정이 헷갈린다) */
export function dayPartOf(h: number): string {
  return h === 0 || h >= 24 ? '밤' : h < 6 ? '새벽' : h < 12 ? '아침' : h === 12 ? '낮' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤';
}

export function notifyTimeLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  const part = dayPartOf(h);
  const hour = h === 0 ? 12 : h <= 12 ? h : h - 12;
  return `${part} ${hour}시${m ? ` ${m}분` : ''}`;
}
