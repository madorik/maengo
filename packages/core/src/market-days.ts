// 투자자 날짜(2026-12-27 사용자 '모두 다 하고', 이번 주 일정 검토 1번): 배당 기준·배당락·휴장·늦은 개장·선물옵션 만기처럼 결과를 기다리는 일정이 아니라
// '그날 시장이 어떻게 도는지'가 미리 정해진 날. 12-28 주에 배당 마지막 매수일(12/28)·배당락(12/29)·연말 휴장이 하나도 없었다.
// AI가 쓰지 않는다: 날짜는 거래일로 셈하고 글은 여기 적어 둔 것(뜻 두 줄, 사라·팔라는 말 없이). 그 주 일정 화면이 그릴 때마다 셈하고, 이번 주 일정을 쓰는 AI에게도 [증시 달력]으로 준다.
// 브리핑의 시장 운영 소식(core/calendar marketOps)과 같은 달력 규칙을 쓴다. 순수 함수(DB·네트워크 없음), 날짜는 KST 'YYYY-MM-DD'.

import { daysBetween, marketOps, nthWeekday, plusDays, quarterlyExpiries, usEarlyCloses, usMarketHolidays } from './calendar';
import type { MarketPoint } from './markets';
import { dayName } from './report';
import { isMarketClosedDate, isWeekendDate, MARKET_HOLIDAYS } from './util/kst';

export type MarketDayKind = 'dividend' | 'ex_dividend' | 'year_last' | 'closed' | 'year_first' | 'expiry' | 'us_expiry' | 'us_closed' | 'us_early' | 'us_dst';

export interface MarketDay {
  date: string;
  kind: MarketDayKind;
  /** 날짜 칸에 쓰는 이름('배당 막차') */
  name: string;
  /** 그날 페이지의 제목 */
  title: string;
  /** 뜻 두세 줄(합쇼체, 2026-12-27). 줄마다 한 가지 */
  text: string[];
  /** 그날 발표 일정이 있으면 페이지 맨 위 한 줄로만 */
  line: string;
  /** 이어지는 휴장의 둘째 날부터: 발표 일정이 없으면 따로 칸을 만들지 않는다 */
  follow?: true;
}

type Closed = (d: string) => boolean;

const step = (d: string, by: 1 | -1, closed: Closed) => {
  let x = plusDays(d, by);
  while (closed(x)) x = plusDays(x, by);
  return x;
};
/** 그 해 첫 거래일 */
const yearFirst = (y: number, closed: Closed) => step(`${y - 1}-12-31`, 1, closed);
const yearLast = (y: number, closed: Closed) => step(`${y + 1}-01-01`, -1, closed);

/** '1/4 월' */
export const shortDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${dayName(date)}`;

/** 그날 장이 여는 시각: 새해 첫 거래일만 오전 10시(증시 개장식) */
export const openingLabel = (date: string, closed: Closed = isMarketClosedDate): string => (yearFirst(Number(date.slice(0, 4)), closed) === date ? '오전 10시' : '오전 9시');

/** date 다음에 처음 여는 장: '1/4 월 오전 10시' */
const nextOpen = (date: string, closed: Closed) => {
  const d = step(date, 1, closed);
  return `${shortDay(d)} ${openingLabel(d, closed)}`;
};

/** 연말에 대주주로 잡히는 기준(종목당 보유액). 해마다 세법을 확인한 뒤 더한다(2026: 뉴스1 2026-12-20). 없는 해는 말하지 않는다 */
const MAJOR_HOLDER: Readonly<Record<number, string>> = { 2026: '50억 원' };
/** 미국 주식 매도가 올해 손익으로 잡히는 마지막 날(현지 체결일). 결제일 셈과 증권사 안내를 확인한 해만(2026: 뉴스1 2026-12-20) */
const US_TAX_LAST: Readonly<Record<number, string>> = { 2026: '2026-12-29' };

/** '연말 휴장'·'신정'·'설 연휴' → '국내 증시 연말 휴장'·'국내 증시 신정 휴장' */
const closedName = (date: string) => `국내 증시 ${(MARKET_HOLIDAYS[date]?.name ?? '').replace(/\s?휴장$/, '')} 휴장`.replace(/\s+/g, ' ');

/** 그 주(start 월요일~일요일)의 투자자 날짜. 날짜 차례 */
export function marketDays(start: string, closed: Closed = isMarketClosedDate): MarketDay[] {
  const end = plusDays(start, 6);
  const inWeek = (d: string) => d >= start && d <= end;
  const years = [...new Set([Number(start.slice(0, 4)), Number(end.slice(0, 4))])];
  const out: MarketDay[] = [];
  const put = (d: MarketDay) => void (inWeek(d.date) && out.push(d));

  for (const y of years) {
    const last = yearLast(y, closed);
    const ex = step(last, -1, closed);
    const buy = step(ex, -1, closed);
    const holder = MAJOR_HOLDER[y];
    put({
      date: buy,
      kind: 'dividend',
      name: '배당 막차',
      title: '올해 결산배당, 이날 산 주식까지',
      text: [
        '주식은 사고 나서 2거래일 뒤에 결제됩니다. 그래서 배당 기준일이 12월 말인 회사는 이날 산 주식까지 배당을 받습니다.',
        '배당 기준일을 내년으로 미룬 회사는 해당하지 않습니다. 회사마다 공시에서 확인할 수 있습니다.',
        ...(holder ? [`연말 대주주(한 종목 ${holder} 이상) 기준을 피하려는 매도도 이날까지 나옵니다.`] : []),
      ],
      line: '올해 결산배당은 이날 산 주식까지',
    });
    const tax = US_TAX_LAST[y];
    put({
      date: ex,
      kind: 'ex_dividend',
      name: '배당락',
      title: '배당락, 배당 몫만큼 낮게 출발하는 날',
      text: [
        '이날부터 산 주식은 올해 결산배당을 받지 못합니다.',
        '배당주는 배당 몫만큼 낮은 값에서 시작하기 때문에 하락이 곧 나쁜 소식은 아닙니다.',
        ...(tax === ex ? [`미국 주식은 현지 ${Number(tax.slice(8, 10))}일에 체결된 매도까지 올해 손익으로 잡힙니다. 마감 시각은 증권사마다 다릅니다.`] : []),
      ],
      line: '배당락일, 이날 산 주식부터 올해 결산배당 제외',
    });
    put({
      date: last,
      kind: 'year_last',
      name: '마지막 거래일',
      title: '올해 마지막 거래일',
      text: [`다음 장은 ${nextOpen(last, closed)}에 열립니다.`, '쉬는 동안 나온 발표와 뉴욕 증시 움직임은 새해 첫 장에 한꺼번에 반영됩니다.'],
      line: `올해 마지막 거래일, 다음 장은 ${nextOpen(last, closed)}`,
    });
    put({
      date: yearFirst(y, closed),
      kind: 'year_first',
      name: '새해 첫 장',
      title: '새해 첫 거래일, 오전 10시 개장',
      text: ['증시 개장식이 있어 평소보다 한 시간 늦게 시작하고, 끝나는 시각은 오후 3시 30분 그대로입니다.', '쉬는 동안 나온 발표와 뉴욕 증시 움직임이 이날 한꺼번에 반영됩니다.'],
      line: '새해 첫 거래일, 오전 10시 개장',
    });
    for (const date of quarterlyExpiries(y, closed)) {
      put({
        date,
        kind: 'expiry',
        name: '동시 만기',
        title: '선물·옵션 동시 만기',
        text: ['석 달에 한 번, 지수 선물과 옵션이 한꺼번에 끝나는 날입니다.', '장 마감 무렵 외국인·기관의 프로그램 매매가 몰려 뉴스 없이도 지수가 크게 움직일 수 있습니다.'],
        line: '선물·옵션 동시 만기, 장 마감 무렵 거래 집중',
      });
    }
    for (const h of usMarketHolidays(y)) {
      put({
        date: h.date,
        kind: 'us_closed',
        name: '미국 휴장',
        title: `미국 증시 휴장, ${h.name}`,
        text: ['이날 밤에는 뉴욕 증시가 열리지 않습니다.', '다음 날 국내 증시는 뉴욕 신호 없이 시작합니다.'],
        line: `이날 밤 미국 증시 휴장(${h.name})`,
      });
    }
    for (const date of usEarlyCloses(y)) {
      put({ date, kind: 'us_early', name: '미국 단축장', title: '미국 증시 단축 거래', text: ['뉴욕 증시가 현지 오후 1시(한국 새벽 3시)에 일찍 끝납니다.', '거래가 적어 작은 소식에도 크게 움직일 수 있습니다.'], line: '이날 밤 미국 증시 단축 거래, 새벽 3시 마감' });
    }
    const us = new Set(usMarketHolidays(y).map((h) => h.date));
    for (const m of [3, 6, 9, 12]) {
      let date = nthWeekday(y, m, 5, 3);
      while (us.has(date)) date = plusDays(date, -1);
      put({ date, kind: 'us_expiry', name: '미국 만기', title: '미국 선물·옵션 동시 만기', text: ['석 달에 한 번, 뉴욕 증시 막판에 거래가 몰리는 날입니다.', '국내 증시에는 다음 거래일에 반영됩니다.'], line: '이날 밤 미국 선물·옵션 동시 만기' });
    }
    // 서머타임은 일요일 새벽에 바뀐다: 바뀐 시각으로 처음 여는 월요일에
    const dst = (sunday: string, on: boolean) =>
      put({
        date: plusDays(sunday, 1),
        kind: 'us_dst',
        name: on ? '서머타임' : '서머타임 끝',
        title: on ? '미국 장, 이날부터 한 시간 빨라짐' : '미국 장, 이날부터 한 시간 늦어짐',
        text: on
          ? ['뉴욕 정규장이 밤 10시 30분에 시작해 새벽 5시에 끝납니다.', '미국 물가·고용 발표도 밤 9시 30분으로 한 시간 당겨집니다.']
          : ['뉴욕 정규장이 밤 11시 30분에 시작해 새벽 6시에 끝납니다.', '미국 물가·고용 발표도 밤 10시 30분으로 한 시간 늦어집니다.'],
        line: on ? '이날부터 뉴욕 정규장 밤 10시 30분 시작' : '이날부터 뉴욕 정규장 밤 11시 30분 시작',
      });
    dst(nthWeekday(y, 3, 0, 2), true);
    dst(nthWeekday(y, 11, 0, 1), false);
  }
  // 국내 휴장: 이어 쉬면 첫날에만 칸을 만들고, 다음 날부터는 발표 일정이 있을 때 한 줄로만
  for (let k = 0; k < 7; k++) {
    const date = plusDays(start, k);
    if (isWeekendDate(date) || !closed(date)) continue;
    const next = nextOpen(date, closed);
    const lastOff = plusDays(step(date, 1, closed), -1);
    let before = plusDays(date, -1);
    while (isWeekendDate(before)) before = plusDays(before, -1);
    put({
      date,
      kind: 'closed',
      name: '휴장',
      title: closedName(date),
      text: [`${daysBetween(date, lastOff) > 0 ? `이날부터 ${daysBetween(date, lastOff) + 1}일 쉬고, ` : ''}다음 장은 ${next}에 열립니다.`, '쉬는 동안 나온 발표와 뉴욕 증시 움직임은 다음 장에 한꺼번에 반영됩니다.'],
      line: `${closedName(date)}, 다음 장은 ${next}`,
      ...(closed(before) ? { follow: true as const } : {}),
    });
  }
  // 미국 휴장이 국내 휴장과 겹치면(신정·성탄) 한 줄로 충분하다
  return out.filter((d) => d.kind !== 'us_closed' || !closed(d.date)).sort((a, b) => a.date.localeCompare(b.date));
}

/** '1월 4일 월요일 오전 10시'(화면 한 줄과 앵커 원고가 같이 쓴다) */
const nextOpenLong = (date: string, closed: Closed) => {
  const d = step(date, 1, closed);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 ${dayName(d)}요일 ${openingLabel(d, closed)}`;
};

/**
 * 브리핑의 시장 운영 소식: 달력(core/calendar marketOps: 미국 휴장·동시만기·서머타임·늦은 개장)에 국내 휴장과 배당 막차·배당락·마지막 거래일을 더한다.
 * 2026-12-27 점검: 배당 막차(12-28)·배당락(12-29)·연말 휴장(12-31)이 든 주인데 일정 화면에만 있고, 출근길·퇴근길 브리핑에는 한 줄도 없었다.
 * 사실만(사라·팔라는 말 없이). 휴장이 이어지면 첫날 전 퇴근길과 쉬는 날 아침에
 */
export function briefingOps(date: string, slot: 'am' | 'pm', closed: Closed = isMarketClosedDate): string[] {
  const base = marketOps(date, slot, closed);
  const y = Number(date.slice(0, 4));
  const last = yearLast(y, closed);
  const ex = step(last, -1, closed);
  const buy = step(ex, -1, closed);
  const holiday = (d: string) => (MARKET_HOLIDAYS[d]?.name ?? '').replace(/\s?휴장$/, '');
  const off = (d: string) => `국내 증시 휴장${holiday(d) ? `(${holiday(d)})` : ''}, 다음 장은 ${nextOpenLong(d, closed)}`;
  const out: string[] = [];
  if (slot === 'am') {
    if (closed(date) && !isWeekendDate(date)) out.push(`오늘 ${off(date)}`);
    if (date === buy) out.push('올해 결산배당은 오늘 산 주식까지(배당 기준일이 12월 말인 회사)');
    if (date === ex) out.push('오늘 배당락, 오늘 산 주식부터 올해 결산배당 제외');
    if (date === last) out.push(`올해 마지막 거래일, 다음 장은 ${nextOpenLong(date, closed)}`);
    // 출근길만 듣는 사람도(Free 앵커는 출근길) 내일 장이 쉬는 것을 안다. 12-24 출근길 연습에 성탄절 휴장이 없었다(2026-12-27)
    const morrow = plusDays(date, 1);
    if (date !== last && !closed(date) && closed(morrow) && !isWeekendDate(morrow)) out.push(`내일 ${off(morrow)}`);
    return [...out, ...base];
  }
  if (date === ex) out.push('오늘 배당락일, 지수 등락에 배당 몫만큼의 하락 포함');
  const next = step(date, 1, closed);
  const tomorrow = next === plusDays(date, 1);
  // 다음 거래일 일은 오늘이 거래일이거나 바로 앞날일 때만(쉬는 날마다 되풀이하지 않게, marketOps와 같다)
  if (closed(date) && !tomorrow) return [...out, ...base];
  const dayOf = (d: string) => (d === plusDays(date, 1) ? '내일' : `${dayName(d)}요일`);
  if (next === buy) out.push(`올해 결산배당은 ${dayOf(next)} 산 주식까지(배당 기준일이 12월 말인 회사)`);
  if (next === ex) out.push(`${dayOf(next)} 배당락, 배당주는 배당 몫만큼 낮게 시작하는 날`);
  if (next === last) out.push(`${dayOf(next)} 올해 마지막 거래일`);
  let gap = plusDays(date, 1);
  while (gap < next && isWeekendDate(gap)) gap = plusDays(gap, 1);
  if (gap < next) {
    out.push(`${dayOf(gap)} ${off(gap)}`);
    // 새해 첫 거래일 늦은 개장은 '다음 장은 … 오전 10시'에 이미 있다
    return [...out, ...base.filter((x) => !/새해 첫 거래일/.test(x))];
  }
  return [...out, ...base];
}

/**
 * 출근길에 듣는 '마지막 뉴욕 장'이 밤사이가 아닐 때 그 요일('지난 금요일'). 밤사이 열렸으면 null.
 * 월요일 출근길 연습(12-14)이 금요일 장을 '전날 급락 뒤 …상승했습니다'라고 때 없이 읽었다. 12-28(월)은 금요일이 성탄절 휴장이라 목요일 장이 마지막이다
 */
export function lastUsSession(date: string): string | null {
  const y = Number(date.slice(0, 4));
  const off = new Set([...usMarketHolidays(y - 1), ...usMarketHolidays(y)].map((h) => h.date));
  let d = plusDays(date, -1);
  while (isWeekendDate(d) || off.has(d)) d = plusDays(d, -1);
  return d === plusDays(date, -1) ? null : `지난 ${dayName(d)}요일`;
}

/** 이번 주 일정을 쓰는 AI에게 주는 한 줄씩 */
export const marketDayLines = (days: readonly MarketDay[]): string[] => days.map((d) => `${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일(${dayName(d.date)}) ${d.line}`);

// ---- 지난 세 번 그날 코스피 ----

/** 어느 날의 등락률(%) */
export interface DayMove {
  date: string;
  pct: number;
}

/** 일별 값(날짜 오름차순) → 전 거래일 대비 등락률 */
export const dayMoves = (points: readonly MarketPoint[]): DayMove[] => points.slice(1).map((p, i) => ({ date: p.date, pct: (p.value / points[i]!.value - 1) * 100 }));

/** 지난 기록을 보여 줄 만한 종류(그날 거래가 있고 해마다·분기마다 되풀이되는 것) */
export const PAST_KINDS = ['ex_dividend', 'year_last', 'year_first', 'expiry'] as const satisfies readonly MarketDayKind[];
export type PastKind = (typeof PAST_KINDS)[number];
export const hasPast = (k: MarketDayKind): k is PastKind => (PAST_KINDS as readonly string[]).includes(k);

/** 같은 날(배당락·마지막 거래일·첫 거래일·동시 만기) 코스피가 움직인 정도, before 앞 최근 셋(최근 것부터). 쉰 날은 실제 거래일로 안다 */
export function pastDays(kind: PastKind, moves: readonly DayMove[], before: string): DayMove[] {
  const days = moves.filter((m) => m.date < before);
  if (days.length < 2) return [];
  const open = new Set(days.map((m) => m.date));
  const [from, to] = [days[0]!.date, days.at(-1)!.date];
  const closed: Closed = (d) => !open.has(d);
  const out: DayMove[] = [];
  for (let y = Number(before.slice(0, 4)); y >= Number(from.slice(0, 4)); y--) {
    const wanted: string[] = [];
    if (kind === 'expiry') wanted.push(...[12, 9, 6, 3].map((m) => nthWeekday(y, m, 4, 2)).filter((d) => d >= from && d <= to).map((d) => (closed(d) ? step(d, -1, closed) : d)));
    // 그해가 끝까지 들어 있을 때만 마지막 거래일을 안다
    else if (kind !== 'year_first' && `${y + 1}-01-01` <= to) {
      const last = yearLast(y, closed);
      wanted.push(kind === 'year_last' ? last : step(last, -1, closed));
    } else if (kind === 'year_first' && `${y}-01-01` > from && `${y}-01-01` <= to) wanted.push(yearFirst(y, closed));
    for (const d of wanted) {
      const hit = days.find((m) => m.date === d);
      if (hit && out.length < 3) out.push(hit);
    }
  }
  return out;
}
