// 일정마다 붙이는 확인된 사실(2026-12-27 사용자 '모두 다 하고', 이번 주 일정 검토 2~5번): 직전 값, 결과에 따라 갈리는 기준 숫자, 우리 증시에 반영되는 때, 지난 발표 뒤 코스피,
// 그 주 승부처를 고르는 무게. 2주치 일정 21개를 보니 직전 값은 하나도 없고 갈래는 '강하면·약하면'처럼 무엇보다인지 알 수 없었다.
// 숫자는 모두 통계 원자료로 코드가 센다(한국은행 ECOS·미국 FRED, 받는 쪽은 pipeline/src/lib/event-facts.ts). AI는 이 값을 받아 뜻만 쓴다.
// 여기는 순수 함수(DB·네트워크 없음). outlook·outlook-review·deep이 쓰므로 그 셋을 들이지 않는다.

import { BOJ_DECISIONS, BOK_RATE_DECISIONS, FOMC_DECISIONS, KR_RELEASES, daysBetween, plusDays, releaseClock } from './calendar';
import { basisOf, BASIS_LABEL } from './expect-prev';
import { openingLabel, type DayMove } from './market-days';
import type { PathRecords } from './event-record';
import { isMarketClosedDate } from './util/kst';

/** 아는 지표·결정 */
export type Indicator =
  | 'us_jobs' | 'us_cpi' | 'us_ppi' | 'us_retail' | 'us_gdp' | 'us_pce' | 'us_gdp_pce'
  | 'fomc' | 'minutes' | 'bok' | 'boj' | 'ecb'
  | 'kr_cpi' | 'kr_activity' | 'kr_trade' | 'kr_gdp';

const nameOf = (title: string) => title.split(/[,，]/)[0]!;

/** 일정 이름(첫 쉼표 앞)이 가리키는 지표. 모르면 null */
export function indicatorOf(title: string): Indicator | null {
  const n = nameOf(title);
  if (/의사록/.test(n)) return /한국은행|금통위/.test(n) ? null : 'minutes';
  if (/FOMC|연준.*(?:금리|회의|결정)/.test(n)) return 'fomc';
  if (/금통위|금융통화|한국은행.*(?:기준금리|금리\s?결정)/.test(n)) return 'bok';
  if (/일본은행|BOJ/.test(n)) return 'boj';
  if (/유럽중앙은행|ECB/.test(n)) return 'ecb';
  if (/미국|美/.test(n)) {
    const gdp = /GDP|국내총생산/.test(n);
    const pce = /PCE|개인소비지출/.test(n);
    if (gdp && (pce || /물가/.test(n))) return 'us_gdp_pce';
    if (gdp) return 'us_gdp';
    if (pce) return 'us_pce';
    if (/고용\s?(?:보고서|지표)|비농업/.test(n)) return 'us_jobs';
    if (/생산자물가|PPI/.test(n)) return 'us_ppi';
    if (/소비자물가|CPI/.test(n)) return 'us_cpi';
    if (/소매\s?판매/.test(n)) return 'us_retail';
    return null;
  }
  if (/중국|일본|유럽|유로|독일|프랑스|영국|대만|인도|베트남|캐나다|호주|싱가포르|브라질|멕시코|러시아/.test(n)) return null;
  if (/산업활동|산업\s?생산|광공업/.test(n)) return 'kr_activity';
  if (/(?:GDP|국내총생산|성장률).*(?:속보|발표)|(?:한국|국내)\s?(?:\d분기\s?)?(?:실질\s?)?(?:GDP|국내총생산|성장률)/.test(n) && !/전망|목표|잠정/.test(n)) return 'kr_gdp';
  if (/소비자물가|^(?:한국|국내)\s?(?:\d+월\s?)?물가$/.test(n.trim())) return 'kr_cpi';
  if (/수출입\s?(?:동향|실적)?|수출\s?(?:동향|실적)|^(?:한국|국내)?\s?(?:\d+월\s?)?수출(?:\s?(?:발표|통계|집계|지표))?$/.test(n.trim())) return 'kr_trade';
  return null;
}

/**
 * 그 주 승부처를 고르는 무게: 발표 뒤 증시가 '앞 20일 하루 평균'의 몇 배 움직였는지의 가운데 값(2026-12-27, 최근 2년 24~26번).
 * 미국 지표는 그날 나스닥과 다음 날 코스피의 평균, 수출은 그날(쉬면 다음 거래일) 코스피. 아무 날이나 고르면 0.8이다.
 * 금리 결정은 미리 알려져 그날엔 덜 움직이지만(0.45) 그 뒤 몇 주의 방향을 정해 맨 앞에 둔다. 국내 물가·산업활동은 확인한 발표가 셋뿐이라 보통 날 값(0.8).
 * 모르는 일정(관세·예산·실적)은 1.0으로 두고 AI가 매긴 차례를 따른다
 */
const WEIGHT: Readonly<Record<Indicator, number>> = {
  fomc: 1.4, bok: 1.4, us_cpi: 1.31, us_jobs: 1.26, kr_trade: 1.08, boj: 1.05, minutes: 1.0,
  us_ppi: 0.87, us_gdp_pce: 0.85, us_pce: 0.81, kr_cpi: 0.8, kr_activity: 0.8, kr_gdp: 0.8, ecb: 0.8, us_gdp: 0.76, us_retail: 0.72,
};
/** 코스피·나스닥 방향을 한 회사가 바꾸는 실적 */
const BIG_EARNINGS = /(?:삼성전자|SK하이닉스|엔비디아|TSMC|마이크론).*(?:실적|어닝)/;

export function eventWeight(title: string): number {
  const k = indicatorOf(title);
  if (k) return WEIGHT[k];
  return BIG_EARNINGS.test(nameOf(title)) ? 1.2 : 1;
}

// ---- 직전 값 ----

/** 지난번에 나온 값 하나 */
export interface EventLast {
  /** 값이 둘이거나(성장률·물가) 직전 값이 아닌 것(의사록 옆 지금 금리)의 이름. 없으면 '직전' */
  name?: string;
  /** '2.7%'·'2.1% 감소'·'11만 9,000명'·'3.75~4.00%' */
  value: string;
  /** '전년 대비'·'전월 대비'·'연율' */
  basis?: string;
  /** 무슨 달 값인지 '11월'·'3분기' */
  period?: string;
  /** 숫자의 기준이 달라졌을 때 한마디('새 지수 기준') */
  note?: string;
}

/** 자료·글에 쓰는 꼴: '11월 2.7%(전년 대비)' */
/** 월 지표에서 다음에 나올 달('11월' → '12월'). 달이 아니면 null */
export function nextPeriod(period: string): string | null {
  const m = Number(/^(\d{1,2})월$/.exec(period)?.[1]);
  return m ? `${(m % 12) + 1}월` : null;
}

export const lastText = (l: EventLast): string => `${[l.name, l.period].filter(Boolean).join(' ')} ${l.value}${l.basis ? `(${[l.basis, l.note].filter(Boolean).join(', ')})` : ''}`.trim();

/** 그 지표가 이번에 발표하는 달('YYYY-MM', 국내 월 지표). 소비자물가는 월말에 나오면 그달(12월·연간), 월초면 지난달. 나머지는 지난달 */
export function reportedMonth(k: 'kr_cpi' | 'kr_activity' | 'kr_trade', date: string): string {
  if (k === 'kr_cpi' && Number(date.slice(8, 10)) >= 25) return date.slice(0, 7);
  return plusDays(`${date.slice(0, 7)}-01`, -1).slice(0, 7);
}
export const monthBefore = (ym: string): string => plusDays(`${ym}-01`, -1).slice(0, 7);
const monthName = (ym: string) => `${Number(ym.slice(5, 7))}월`;

/** 변화율 글: 늘고 주는 지표는 '2.1% 감소', 물가는 오름이면 값만('2.7%') */
const change = (v: number, up: string, down: string) => (Math.abs(v) < 0.05 ? '0.0%' : `${Math.abs(v).toFixed(1)}%${v < 0 ? ` ${down}` : up && ` ${up}`}`);

/**
 * 소비자물가 기준 연도를 바꾼 달의 직전 값(2026-12-27). 통계 당국이 12-18에 2025년 기준 새 지수를 내면서 11월 상승률이 2.7%에서 2.8%가 됐고, 12-31 발표부터 새 지수를 쓴다.
 * 한국은행 통계는 아직 2020년 기준이라 그대로 계산하면 2.7%와 견주게 된다(2.8%가 나오면 그대로인데 '높게'가 된다)
 */
const KR_CPI_REBASED: Readonly<Record<string, string>> = { '2026-11': '2.8%' };

/** 국내 성장률 속보의 직전 값: 바로 앞 분기의 전 분기 대비(계절조정 실질). points는 한국은행 분기 통계('2026Q3'). 앞 분기 값이 없으면 없다(2027-01-21 4분기 속보부터) */
export function krGdpLast(date: string, points: readonly { date: string; value: number }[]): EventLast | undefined {
  // 속보는 분기가 끝난 다음 달에 나온다(1월 → 지난해 4분기). 직전 값은 그 앞 분기
  const [y, m] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
  const said = y * 4 + Math.floor((m - 1) / 3) - 1;
  const want = `${Math.floor((said - 1) / 4)}Q${((said - 1) % 4) + 1}`;
  const v = points.find((p) => p.date === want)?.value;
  return v === undefined ? undefined : { value: change(v, '', '감소'), basis: '전 분기 대비', period: `${want.slice(-1)}분기` };
}

/** 국내 월 지표의 직전 값: 이번에 발표하는 달의 앞 달 값이 있을 때만(묵은 달을 직전이라 하지 않게). points는 지수나 금액('YYYY-MM') */
export function krLast(k: 'kr_cpi' | 'kr_activity' | 'kr_trade', date: string, points: readonly { date: string; value: number }[]): EventLast | undefined {
  const want = monthBefore(reportedMonth(k, date));
  if (k === 'kr_cpi' && KR_CPI_REBASED[want]) return { value: KR_CPI_REBASED[want], basis: '전년 대비', period: monthName(want), note: '새 지수 기준' };
  const base = k === 'kr_activity' ? monthBefore(want) : `${Number(want.slice(0, 4)) - 1}${want.slice(4)}`;
  const [a, b] = [want, base].map((m) => points.find((p) => p.date === m)?.value);
  if (!a || !b) return undefined;
  const pct = (a / b - 1) * 100;
  if (k === 'kr_activity') return { value: change(pct, '증가', '감소'), basis: '전월 대비', period: monthName(want) };
  if (k === 'kr_trade') return { value: change(pct, '증가', '감소'), basis: '전년 대비', period: monthName(want) };
  return { value: change(pct, '', '하락'), basis: '전년 대비', period: monthName(want) };
}

/**
 * 확인해 적어 둔 수출 증가율(전년 대비). 한국은행 통계가 한 달 넘게 늦어 1일 발표의 앞 달 값이 비어 있다(2026-12-27: 10월까지).
 * 11월은 산업통상부 12-01 발표(1,216억 4천만 달러, 100.2% 증가). 다음 달부터는 지난 일정의 결과가 이어받는다(pipeline lib/event-facts)
 */
export const KR_TRADE_SEED: Readonly<Record<string, string>> = { '2026-11': '100.2% 증가' };

// ---- 결과에 따라: 기준 숫자 ----

/** 값 속 % 하나 */
const percentIn = (s: string) => {
  const all = [...s.matchAll(/(\d+(?:\.\d+)?)\s?%/g)];
  return all.length === 1 ? `${all[0]![1]}%` : undefined;
};
const WORSE = /감소|하락|역성장|마이너스/;

/**
 * '결과에 따라' 두 갈래의 조건(앞이 높거나 늘 때). 시장 예상이 같은 기준으로 있으면 예상, 없으면 직전 값이 기준이다.
 * 아는 지표만, 값이 없으면 undefined(AI가 쓴 조건 그대로). 20자 안(갈래 조건 거르기)
 */
export function splitFor(k: Indicator | null, last: readonly EventLast[] | undefined, opts: { date: string; expect?: string; rateMove?: 'up' | 'down' }): [string, string] | undefined {
  const l = last?.[0];
  // 시장 예상은 직전 값과 같은 기준일 때만(물가 전년 대비에 전월 대비 예상을 섞지 않게)
  const basis = opts.expect ? basisOf(opts.expect) : { core: false };
  const same = !!opts.expect && !basis.core && !WORSE.test(opts.expect) && !!l?.basis && (basis.basis ? BASIS_LABEL[basis.basis] === l.basis : false);
  const expected = same ? percentIn(opts.expect!) : undefined;
  const fit = (pair: [string, string]): [string, string] | undefined => (pair.every((s) => s.length <= 20) ? pair : undefined);
  const versus = (v: string | undefined, head = ''): [string, string] | undefined => (v ? fit([`${head}${v}보다 높으면`, `${head}${v}보다 낮으면`]) : undefined);
  switch (k) {
    case 'us_cpi':
    case 'us_ppi':
    case 'us_pce':
    case 'kr_cpi':
    case 'us_gdp':
    case 'kr_gdp':
      if (expected) return versus(expected, '예상 ');
      if (l && WORSE.test(l.value)) return k === 'us_gdp' || k === 'kr_gdp' ? ['다시 성장하면', '또 뒷걸음치면'] : ['물가가 다시 오르면', '또 내리면'];
      return l ? versus(percentIn(l.value)) : undefined;
    case 'us_gdp_pce': {
      const p = last?.find((x) => x.name === '물가');
      return p && !WORSE.test(p.value) ? versus(percentIn(p.value), '물가가 ') : undefined;
    }
    case 'us_jobs': {
      const said = opts.expect && /명/.test(opts.expect) && !WORSE.test(opts.expect) && !/[~–]/.test(opts.expect) ? opts.expect : undefined;
      const v = said ?? (l && !WORSE.test(l.value) ? l.value : undefined);
      return v ? fit([`${v}보다 많으면`, `${v}보다 적으면`]) : l ? ['일자리가 다시 늘면', '또 줄면'] : undefined;
    }
    case 'us_retail':
      if (expected) return versus(expected, '예상 ');
      return l ? (WORSE.test(l.value) ? ['소비가 다시 늘면', '또 줄면'] : l.value === '0.0%' ? ['소비가 다시 늘면', '줄어들면'] : ['소비가 또 늘면', '줄어들면']) : undefined;
    case 'kr_activity': {
      if (!l) return undefined;
      const m = `${Number(reportedMonth('kr_activity', opts.date).slice(5, 7))}월`;
      return WORSE.test(l.value) ? [`${m} 생산이 다시 늘면`, '두 달째 줄면'] : [`${m} 생산도 늘면`, '줄어들면'];
    }
    case 'kr_trade': {
      const v = l && percentIn(l.value);
      if (!l || !v) return undefined;
      return WORSE.test(l.value) ? ['수출이 다시 늘면', '또 줄면'] : fit([`증가율이 ${v}보다 높으면`, `${v}보다 낮으면`]);
    }
    case 'minutes':
      return opts.rateMove === 'up' ? ['더 올리자는 뜻이 강하면', '멈추자는 뜻이 강하면'] : opts.rateMove === 'down' ? ['더 내리자는 뜻이 강하면', '멈추자는 뜻이 강하면'] : undefined;
    default:
      return undefined;
  }
}

/** 무엇보다 높고 낮은지 알 수 없는 조건('예상보다 강하면'·'낮으면'). 시장 예상이 화면에 있으면 괜찮다 */
export const bareCondition = (when: string, expect?: string): boolean =>
  !/\d/.test(when) && /^(?:(?:지표|결과|수치|물가|수출|성장|고용|소비)(?:가|이)?\s?)?(?:(?:시장\s?)?예상(?:보다|을|치를)?\s?)?(?:강|약|높|낮|많|적|웃돌|밑돌|좋|나쁘)[가-힣]*면$/.test(when.trim()) && !(expect && /예상/.test(when));

// ---- 우리 증시에 반영되는 때 ----

export interface ReactsAt {
  /** 반영되는 거래일 */
  date: string;
  /** 'open': 그날 장이 열릴 때, 'live': 장중 발표 */
  when: 'open' | 'live';
  /** '오전 9시'·'오전 10시'·'장중' */
  label: string;
}

const CLOSE_MIN = 15 * 60 + 30;
/** 이 일정이 국내 증시에 처음 반영되는 때: 장 열기 전 발표면 그날 장, 장중이면 바로, 장이 끝난 뒤나 쉬는 날이면 다음 장. 발표 시각을 모르면 undefined */
export function reactsAt(e: { date: string; title: string; source?: string }, closed: (d: string) => boolean = isMarketClosedDate): ReactsAt | undefined {
  const c = releaseClock(e);
  if (!c) return undefined;
  const open = openingLabel(e.date, closed) === '오전 10시' ? 10 * 60 : 9 * 60;
  if (!closed(e.date) && c.min >= open && c.min < CLOSE_MIN) return { date: e.date, when: 'live', label: '장중' };
  let d = e.date;
  if (closed(d) || c.min >= CLOSE_MIN) do d = plusDays(d, 1); while (closed(d));
  return { date: d, when: 'open', label: openingLabel(d, closed) };
}

// ---- 지난 발표 뒤 코스피 ----

/** 지난 발표 뒤 처음 열린 장의 코스피. 같이 움직였다는 기록일 뿐 까닭이라는 뜻은 아니다 */
export interface EventReaction {
  /** 최근 셋(최근 것부터) */
  days: DayMove[];
  /** 최근 2년에 평소(앞 20일 하루 평균)의 1.5배 넘게 움직인 횟수와 센 횟수. 열두 번이 안 되면 없다 */
  big?: number;
  of?: number;
}

/** FOMC 결정일(미국 날짜, 3년 치 연준 일정). 앞으로의 날짜는 calendar FOMC_DECISIONS */
const FOMC_PAST = ['2024-01-31', '2024-03-20', '2024-05-01', '2024-06-12', '2024-07-31', '2024-09-18', '2024-11-07', '2024-12-18', '2025-01-29', '2025-03-19', '2025-05-07', '2025-06-18', '2025-07-30', '2025-09-17', '2025-10-29', '2025-12-10', '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28'];
/** FOMC 의사록 공개일(미국 날짜) */
const MINUTES_PAST = ['2024-01-03', '2024-02-21', '2024-04-10', '2024-05-22', '2024-07-03', '2024-08-21', '2024-10-09', '2024-11-26', '2025-01-08', '2025-02-19', '2025-04-09', '2025-05-28', '2025-07-09', '2025-08-20', '2025-10-08', '2025-11-19', '2025-12-30', '2026-02-18', '2026-04-08', '2026-05-20', '2026-07-08', '2026-08-19', '2026-10-07', '2026-11-18'];
/** 지난 발표일(한국 날짜). 물가·산업활동은 국가데이터처 2026년 공표일정(mods.go.kr, 2026-12-27 확인), 금통위는 기사로 확인. 앞으로의 날짜는 calendar 표가 지나면서 저절로 이어진다 */
const KR_PAST: Readonly<Record<'kr_cpi' | 'kr_activity' | 'bok', readonly string[]>> = {
  kr_cpi: ['2026-02-03', '2026-03-06', '2026-04-02', '2026-05-06', '2026-06-02', '2026-07-02', '2026-08-04', '2026-09-02', '2026-10-02', '2026-11-03', '2026-12-02'],
  kr_activity: ['2026-01-30', '2026-03-04', '2026-03-31', '2026-04-30', '2026-05-29', '2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30'],
  bok: ['2026-08-27', '2026-10-22', '2026-11-26'],
};

/** 일본은행 지난 회의 둘째 날(boj.or.jp 회의 일정, 2026-12-27 확인). 결과는 한국 시각 낮 12시쯤, 우리 장 가운데 나온다 */
const BOJ_PAST = [
  '2024-01-23', '2024-03-19', '2024-04-26', '2024-06-14', '2024-07-31', '2024-09-20', '2024-10-31', '2024-12-19',
  '2025-01-24', '2025-03-19', '2025-05-01', '2025-06-17', '2025-07-31', '2025-09-19', '2025-10-30', '2025-12-19',
  '2026-01-23', '2026-03-19', '2026-04-28', '2026-06-16', '2026-07-31', '2026-09-18', '2026-10-30',
];

/** 미국 지표의 FRED 발표 번호(지난 발표일을 받는다). 묶은 GDP·PCE는 물가 쪽 */
export const FRED_RELEASE: Partial<Record<Indicator, number>> = { us_jobs: 50, us_cpi: 10, us_ppi: 46, us_retail: 9, us_gdp: 53, us_pce: 54, us_gdp_pce: 54 };

/** 지난 발표일(after: 그날 장이 끝난 뒤 나와 다음 거래일부터 본다). 미국 지표는 부르는 쪽이 FRED로 받아 준다(us) */
export function pastReleases(k: Indicator, before: string, us: readonly string[] = []): { dates: string[]; after: boolean } {
  const old = (list: readonly string[]) => [...new Set(list)].filter((d) => d < before).sort();
  if (FRED_RELEASE[k]) return { dates: old(us), after: true };
  switch (k) {
    case 'fomc':
      return { dates: old([...FOMC_PAST, ...FOMC_DECISIONS]).filter((d) => plusDays(d, 1) < before), after: true };
    case 'minutes':
      return { dates: old([...MINUTES_PAST, ...FOMC_DECISIONS.map((d) => plusDays(d, 21))]).filter((d) => plusDays(d, 1) < before), after: true };
    case 'bok':
      return { dates: old([...KR_PAST.bok, ...BOK_RATE_DECISIONS]), after: false };
    case 'boj':
      return { dates: old([...BOJ_PAST, ...BOJ_DECISIONS]), after: false };
    case 'kr_cpi':
    case 'kr_activity':
      return { dates: old([...KR_PAST[k], ...KR_RELEASES.filter((r) => indicatorOf(r.label) === k).map((r) => r.date)]), after: false };
    case 'kr_trade':
      return { dates: Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(Number(before.slice(0, 4)), Number(before.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 10)).filter((d) => d < before).sort(), after: false };
    default:
      return { dates: [], after: false };
  }
}

const NORMAL_DAYS = 20;
/** 지난 발표마다 처음 열린 장의 등락률. moves는 코스피 일별 등락(날짜 오름차순). 셋이 안 되면 undefined */
export function reactionOf(past: { dates: readonly string[]; after: boolean }, moves: readonly DayMove[], before: string): EventReaction | undefined {
  const hits: { at: number; m: DayMove }[] = [];
  for (const d of past.dates) {
    const at = moves.findIndex((m) => (past.after ? m.date > d : m.date >= d));
    const m = moves[at];
    // 긴 연휴 뒤 첫 장까지는 그 발표가 처음 반영된 날이다. 그보다 벌어지면 자료가 빈 것
    if (!m || m.date >= before || daysBetween(d, m.date) > 10 || hits.some((h) => h.at === at)) continue;
    hits.push({ at, m });
  }
  if (hits.length < 3) return undefined;
  const days = hits.slice(-3).reverse().map((h) => h.m);
  const counted = hits.slice(-24).filter((h) => h.at >= NORMAL_DAYS);
  if (counted.length < 12) return { days };
  const big = counted.filter((h) => {
    const usual = moves.slice(h.at - NORMAL_DAYS, h.at).reduce((a, m) => a + Math.abs(m.pct), 0) / NORMAL_DAYS;
    return Math.abs(h.m.pct) >= usual * 1.5;
  }).length;
  return { days, big, of: counted.length };
}

/** '+1.2%'·'−0.4%' */
export const moveLabel = (pct: number): string => `${pct < 0 && pct <= -0.05 ? '−' : pct >= 0.05 ? '+' : ''}${Math.abs(pct).toFixed(1)}%`;
const plainDay = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** AI에게 주는 줄: '12월 1일 +1.2%, 11월 2일 +2.2%, 10월 1일 +1.9%' */
export const reactionText = (r: EventReaction): string => r.days.map((d) => `${plainDay(d.date)} ${moveLabel(d.pct)}`).join(', ');

/** 일정 하나에 붙는 사실 묶음 */
export interface EventFacts {
  last?: EventLast[];
  split?: [string, string];
  reaction?: EventReaction;
  /** 결과가 같은 쪽으로 나왔던 지난 발표 뒤 증시(split 차례, core/event-record) */
  records?: PathRecords;
}

// ---- 볼 숫자가 그 일정의 것인지 ----

/** 서로 다른 지표를 가리키는 말. 일정 이름에 없는 지표의 숫자를 붙이지 않는다(2026-12-27: 산업활동·소비자물가에 둘 다 소비자심리지수가 붙었다) */
const OTHER: readonly RegExp[] = [/심리지수|소비심리|기대심리/, /소비자물가|CPI/, /생산자물가|PPI/, /PCE/, /산업\s?생산|산업활동|광공업/, /수출|수입|무역/, /GDP|성장률/, /고용|일자리|실업/, /소매/];
/** 지난주 지수 등락은 어느 일정의 볼 숫자도 아니다('FOMC 의사록'에 'S&P500 지난주 +1.8%', 2026-12-27) */
const INDEX_WEEK = /지난주|주간|S&P|나스닥|다우|코스피|코스닥/;
export const watchFits = (title: string, label: string): boolean => {
  if (indicatorOf(title) && INDEX_WEEK.test(label)) return false;
  const mine = OTHER.filter((re) => re.test(nameOf(title)));
  return !mine.length || !OTHER.some((re) => re.test(label) && !mine.includes(re));
};

/** 글에서 월 지표를 부르는 말 */
const MONTHLY: Partial<Record<Indicator, string>> = {
  kr_trade: '(?:한국\\s)?수출', kr_cpi: '(?:한국\\s)?(?:소비자)?물가', kr_activity: '(?:한국\\s)?산업(?:활동|생산)',
  us_jobs: '미국\\s(?:고용|비농업|일자리)', us_cpi: '미국\\s(?:소비자물가|CPI)', us_ppi: '미국\\s(?:생산자물가|PPI)', us_pce: '미국\\s(?:PCE|개인소비지출)', us_retail: '미국\\s소매\\s?판매',
};
/** 직전 값을 이번 결과의 기준으로 말한 것('100.2% 웃돌면'·'100.2% 증가 이어질까') */
const AS_LINE = /넘|웃돌|밑돌|높|낮|이상|이하|못|재현|이어|다시|지킬|지키|유지|까(?=$|[\s,.])/;

/**
 * 월 지표의 달을 맞춘다(2026-12-27, 1월 1일에 나오는 12월 수출을 '1월 수출 100.2%'라고 썼다. 100.2%는 11월 값).
 * 발표하는 달을 썼으면 이번에 나오는 달로, 직전 값을 이번 결과처럼 붙였으면 그 숫자를 뺀다('12월 수출 100.2%, 반도체 기대' → '12월 수출, 반도체 기대').
 * 직전 달이라고 바로 쓴 글과, 직전 값을 기준으로 말한 글은 그대로 둔다
 */
export function fixDataMonth(text: string, events: readonly { title: string; last?: readonly EventLast[] }[]): string {
  let t = text;
  for (const e of events) {
    const k = indicatorOf(e.title);
    const name = k && MONTHLY[k];
    const last = e.last?.[0];
    const due = last?.period ? nextPeriod(last.period) : null;
    if (!name || !last?.period || !due) continue;
    const value = /\d[\d.,]*%/.exec(last.value)?.[0];
    const re = new RegExp(`(?<!\\d)(\\d{1,2}월)(?=\\s${name})`, 'g');
    for (let m = re.exec(t); m; m = re.exec(t)) {
      if (m[1] === last.period) continue;
      const from = m.index + m[1]!.length;
      let rest = t.slice(from);
      const line = rest.split(/\.\s/)[0]!;
      const at = value ? line.indexOf(value) : -1;
      // 이름과 숫자 사이에 다른 달이 있으면 그 달의 숫자다('12월 수출, 11월 100.2% 뒤')
      if (at >= 0 && !/\d{1,2}월/.test(line.slice(0, at)) && !AS_LINE.test(line.slice(at + value!.length))) rest = `${rest.slice(0, at).trimEnd()}${rest.slice(at + value!.length)}`;
      t = `${t.slice(0, m.index)}${due}${rest}`;
      re.lastIndex = m.index + due.length;
    }
  }
  return t;
}
