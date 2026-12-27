// '결과에 따라' 갈래마다 붙는 지난 기록과 업종 위치(2026-12-27 사용자 '결과에 따라에 들어가는 내용이 너무 당연한거 … 주가나 앞으로 시장에 어떤 영향을 줄 지 분석해주는게 낫지 않아?').
// '물가가 높으면 물가 부담 지속'은 조건을 말만 바꾼 것이고 기록과도 달랐다(최근 3년 미국 물가가 직전보다 높게 나온 15번 가운데 11번은 다음 장 코스피가 올랐다).
// 그래서 ① 결과가 같은 쪽으로 나왔던 지난 발표 뒤 다음 장 코스피·반도체가 몇 번 올랐는지 ② 업종이 지금 많이 오른 자리인지 빠진 자리인지를 코드가 세어 주고, AI는 그 위에서 분석만 쓴다.
// 견줄 업종은 반도체 하나로 미리 정해 둔다(여러 업종을 다 재 보고 튀는 것만 고르면 우연을 근거처럼 보이게 된다). 같이 움직인 기록일 뿐 까닭이나 예측이 아니다.
// 여기는 순수 함수(DB·네트워크 없음). 받는 쪽은 pipeline/src/lib/event-facts.ts

import { daysBetween } from './calendar';
import type { Indicator, EventLast } from './event-facts';
import type { DayMove } from './market-days';

/** 그쪽으로 나왔던 지난 발표들의 기록 */
export interface PathRecord {
  /** 지난 발표 수 */
  of: number;
  /** 그 가운데 다음 장(장 전 발표면 그날) 코스피가 오른 횟수 */
  kospi: number;
  /** 같은 날 반도체 업종 지수가 오른 횟수. 자료가 모자라면 없다 */
  semi?: number;
  /** 코스피 등락의 가운데 값(%). 화면엔 안 보이고 AI에게만 */
  mid: number;
}
/** 갈래(split) 차례대로. 여덟 번이 안 되는 쪽은 null */
export type PathRecords = [PathRecord | null, PathRecord | null];

/** 이보다 적으면 보이지 않는다 */
export const RECORD_MIN = 8;
/** 기록을 세는 기간 이름(코스피·업종 지수를 3년 치 받는다) */
export const RECORD_SPAN = '지난 3년';

/** 0: 앞 갈래(높거나 늘 때), 1: 뒤 갈래, null: 같거나 모름 */
export type Side = 0 | 1 | null;
export interface SidedRelease {
  /** 발표일(미국 지표는 미국 날짜) */
  on: string;
  side: Side;
}

/**
 * 갈래를 무엇으로 갈랐는지: 'versus' 직전 값보다 높고 낮음, 'sign' 늘고 줄음, 'rate' 의사록이 나온 날 미국 2년 금리.
 * 시장 예상이 기준이면 지난 예상치를 모르니 기록을 붙이지 않는다(null)
 */
export function splitMode(k: Indicator | null, split: readonly [string, string] | undefined, last: readonly EventLast[] | undefined): 'versus' | 'sign' | 'rate' | null {
  if (!k || !split) return null;
  if (k === 'minutes') return 'rate';
  if (/보다/.test(split[0])) {
    const said = /\d[\d.,]*(?:만(?:\s?[\d,]+)?)?/.exec(split[0])?.[0];
    return !/예상/.test(split[0]) && said && last?.some((l) => l.value.includes(said)) ? 'versus' : null;
  }
  return 'sign';
}

export const sideOf = (mode: 'versus' | 'sign' | 'rate', value: number, prev: number): Side => {
  const d = mode === 'versus' ? value - prev : value;
  return Math.abs(d) < 1e-9 ? null : d > 0 ? 0 : 1;
};

/** FRED 관측 한 줄: 그 값이 알려져 있던 때(realtime) */
export interface Vintage {
  /** 관측 달('YYYY-MM-01') */
  date: string;
  from: string;
  to: string;
  value: number;
}
const monthsBack = (date: string, n: number) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 10);

/**
 * 달마다 처음 발표된 날의 값과, 그날 알려져 있던 앞 달 값(뒤에 고쳐진 값으로 가르지 않게). 자료 맨 앞 시점에 이미 있던 달은 발표일을 몰라 뺀다.
 * 한 번에 두 달 치가 나온 날은 최근 달만. yoy·mom은 소수 첫째 자리(발표되는 자리)로 맞춘다
 */
export function printsOf(rows: readonly Vintage[], metric: 'yoy' | 'mom' | 'diff'): { on: string; value: number; prev: number }[] {
  if (!rows.length) return [];
  const begin = rows.reduce((a, r) => (r.from < a ? r.from : a), rows[0]!.from);
  const first = new Map<string, string>();
  for (const r of rows) if (!first.has(r.date) || r.from < first.get(r.date)!) first.set(r.date, r.from);
  const at = (date: string, on: string) => rows.find((r) => r.date === date && r.from <= on && on <= r.to)?.value;
  const calc = (date: string, on: string): number | undefined => {
    const a = at(date, on);
    const b = at(monthsBack(date, metric === 'yoy' ? 12 : 1), on);
    if (a === undefined || !b) return undefined;
    return metric === 'diff' ? a - b : Math.round((a / b - 1) * 1000) / 10;
  };
  const out = new Map<string, { on: string; value: number; prev: number }>();
  for (const [date, on] of [...first].sort(([a], [b]) => a.localeCompare(b))) {
    if (on === begin) continue;
    const value = calc(date, on);
    const prev = calc(monthsBack(date, 1), on);
    if (value !== undefined && prev !== undefined) out.set(on, { on, value, prev });
  }
  return [...out.values()].sort((a, b) => a.on.localeCompare(b.on));
}

/** 갈래마다 지난 기록. after: 그날 장이 끝난 뒤 나와 다음 거래일부터 본다. moves는 날짜 오름차순 */
export function recordsOf(releases: readonly SidedRelease[], after: boolean, kospi: readonly DayMove[], semi: readonly DayMove[], before: string): PathRecords | undefined {
  const semiAt = new Map(semi.map((m) => [m.date, m.pct]));
  const seen = new Set<string>();
  const sides: [DayMove[], DayMove[]] = [[], []];
  for (const r of releases) {
    const m = kospi.find((x) => (after ? x.date > r.on : x.date >= r.on));
    if (r.side === null || !m || m.date >= before || daysBetween(r.on, m.date) > 10 || seen.has(m.date)) continue;
    seen.add(m.date);
    sides[r.side].push(m);
  }
  const one = (days: readonly DayMove[]): PathRecord | null => {
    if (days.length < RECORD_MIN) return null;
    const sorted = days.map((d) => d.pct).sort((a, b) => a - b);
    const h = sorted.length >> 1;
    const mid = sorted.length % 2 ? sorted[h]! : (sorted[h - 1]! + sorted[h]!) / 2;
    const chips = days.map((d) => semiAt.get(d.date)).filter((v): v is number => v !== undefined);
    return { of: days.length, kospi: days.filter((d) => d.pct > 0).length, mid: Math.round(mid * 10) / 10, ...(chips.length === days.length ? { semi: chips.filter((v) => v > 0).length } : {}) };
  };
  const out: PathRecords = [one(sides[0]), one(sides[1])];
  return out[0] || out[1] ? out : undefined;
}

/** 화면 줄: '지난 3년 15번 중 코스피 11번, 반도체 10번 상승'. 의사록은 무엇으로 갈랐는지 쓴다 */
export function recordLine(r: PathRecord, how = ''): string {
  return `${RECORD_SPAN} ${how}${r.of}번 중 코스피 ${r.kospi}번${r.semi === undefined ? '' : `, 반도체 ${r.semi}번`} 상승`;
}
/** 의사록 갈래는 글이 아니라 공개된 날 미국 2년 금리가 오르고 내린 것으로 갈랐다 */
export const recordHow = (k: Indicator | null, side: 0 | 1): string => (k === 'minutes' ? `금리가 ${side ? '내린' : '오른'} ` : '');

/** 두 갈래 뒤 코스피가 달랐는지. 스무 번 안팎의 기록이라 오른 비율이 30%p 넘게 벌어져야 다르다고 본다 */
export function recordVerdict(rs: PathRecords): string {
  const [a, b] = rs;
  if (!a || !b) return '한쪽 기록이 모자라 두 갈래를 견줄 수 없음';
  const d = a.kospi / a.of - b.kospi / b.of;
  if (Math.abs(d) < 0.3) return '두 갈래 뒤 코스피가 오른 비율이 비슷함. 이 결과 하나로 코스피 방향이 갈리지 않았음';
  return `${d > 0 ? '앞' : '뒤'} 갈래 뒤에 코스피가 더 자주 올랐음`;
}

/** 이렇게 나온 뒤 코스피가 어땠는지 한마디. 아무 날이나 골라도 절반 넘게 오르므로 열에 일곱 반은 넘어야 '대체로'라고 한다 */
export function branchVerdict(r: PathRecord): string {
  const say = (up: number) => (up / r.of >= 0.75 ? '대체로 올랐음' : up / r.of <= 0.35 ? '대체로 내렸음' : '오를 때도 내릴 때도 있었음');
  return `코스피는 ${say(r.kospi)}${r.semi === undefined ? '' : `, 반도체는 ${say(r.semi)}`}`;
}

/**
 * 지표가 국내 증시에 닿는 길(2026-12-27). AI에게 업종을 스스로 고르게 하자 '물가가 높으면 은행주 부담'처럼 어긋난 연결을 지어냈다(은행·보험은 금리가 오르면 이자·운용 수익이 늘어 덜 눌린다).
 * 널리 받아들여지는 연결만 적는다. 글은 여기 적힌 업종에서 고른다
 */
// 이 글이 AI의 말버릇이 된다: '실적 눈높이가 먼저 움직이고'·'먼저 숨을 돌리고'라고 적어 두니 화면 글도 그렇게 나왔다(2026-12-27 '아 문장 너무 어색하다. 원고처럼').
// 그래서 약어 투 대신 왜 그런지를 사람 말로 적는다
const RATES = '금리가 더 오를 것 같으면 먼 앞날에 벌 이익을 보고 사는 반도체·인터넷·2차전지·제약·바이오와, 대출이 많아 이자가 늘어나는 건설이 먼저 흔들린다. 이자 수입이 느는 은행·보험은 덜 흔들린다. 금리 걱정이 줄면 눌려 있던 반도체·인터넷·2차전지·제약·바이오·건설이 먼저 오르기 쉽고, 은행·보험은 이자로 버는 이익이 줄 것 같아 뒤처지기 쉽다. 미국 금리가 오르면 달러가 비싸지면서 외국인이 국내 주식을 파는 일도 많다';
const DEMAND = '강하면 미국 사람들이 물건을 많이 산다는 뜻이라 자동차·반도체 같은 수출주에 좋지만, 미국 금리가 더 오를 걱정도 함께 커진다. 약하면 금리 걱정은 줄지만 수출이 줄 것이라는 걱정이 먼저 온다. 좋은 점과 나쁜 점이 섞여 있어 시장이 한쪽으로 크게 움직이기는 어렵다';
const REACH: Readonly<Record<Indicator, string>> = {
  us_cpi: RATES,
  us_ppi: RATES,
  us_pce: RATES,
  us_gdp_pce: RATES,
  fomc: RATES,
  minutes: `${RATES}. 의사록은 이미 끝난 회의를 적은 기록이라 새로운 내용이 많지 않고, 회의 뒤에 물가나 고용 숫자가 나왔으면 시장은 그쪽을 더 본다`,
  us_jobs: DEMAND,
  us_retail: DEMAND,
  us_gdp: DEMAND,
  bok: '금리를 올리면 대출이 많은 건설과 주식 거래가 줄 수 있는 증권이 먼저 흔들리고, 이자 수입이 느는 은행·보험은 덜 흔들린다. 그대로 두거나 내리면 건설·증권이 먼저 오르기 쉽고, 은행·보험은 이자로 버는 이익이 줄 것 같아 뒤처지기 쉽다. 결정 자체보다 총재가 기자회견에서 다음 금리를 어떻게 말하는지에 시장이 더 크게 움직인다',
  boj: '금리를 올리면 엔화가 비싸진다. 일본 회사와 겨루는 자동차·기계 수출주에는 유리하지만, 싼 엔화를 빌려 여러 나라에 투자했던 자금이 돌아가면 국내 증시 전체에는 부담이 된다',
  ecb: '유로화와 달러 값을 움직여 원/달러 환율에 영향을 준다. 국내 업종을 바로 움직이는 힘은 약하다',
  kr_cpi: '높으면 한국은행이 금리를 더 올리거나 높은 금리를 오래 끌고 갈 걱정에, 대출이 많은 건설과 주식 거래가 줄 수 있는 증권, 먼 앞날의 이익을 보고 사는 인터넷이 먼저 흔들린다. 이자 수입이 느는 은행·보험은 덜 흔들린다. 먹거리·기름값 때문에 높은 것이면 식품·생활용품 회사도 재료비가 늘고 사람들이 덜 사게 된다. 낮으면 건설·증권·인터넷이 먼저 오르기 쉽고, 은행·보험은 이자로 버는 이익이 줄 것 같아 뒤처지기 쉽다',
  kr_activity: '생산이 늘면 반도체·자동차·철강·에너지·화학 회사들이 더 많이 만들어 팔았을 가능성이 크고, 소비가 늘면 식품·생활용품과 유통, 투자가 늘면 기계·건설에 좋다. 한 달 넘게 지난 달의 숫자라 시장을 크게 움직이는 일은 드물다',
  kr_gdp: '수출이 이끌었으면 반도체·자동차에, 국내 소비와 투자가 이끌었으면 유통·식품·생활용품·건설에 좋다. 성장률이 높으면 한국은행이 높은 금리를 오래 끌고 갈 수 있고, 낮으면 금리 걱정은 줄지만 국내에서 장사하는 회사들의 실적 걱정이 먼저 온다. 이미 지난 분기의 숫자라 시장을 크게 움직이는 일은 드물다',
  kr_trade: '우리 수출에서 가장 큰 몫이 반도체라, 수출이 잘 나오면 반도체 회사들이 더 벌 것이라는 기대가 커지고 못 나오면 실망이 커진다. 자동차·에너지·화학·철강이 그다음이다. 1~10일·1~20일 잠정 수출이 먼저 나와서 큰 흐름은 발표 전에 이미 알려져 있다',
};
const RATE_FIRST = ['반도체', '인터넷', '2차전지', '제약·바이오', '건설'];
const DEMAND_FIRST = ['자동차', '반도체', '수출주'];
/**
 * 가장 먼저 반응하는 업종. 갈래 글의 첫 문장은 이 가운데 하나를 부른다(2026-12-27): 두지 않으면 '수출이 직전보다 낮으면'에 반도체를 두고 '자동차·화학은 반응이 제한될 여지'부터 썼다.
 * 유럽중앙은행은 바로 닿는 업종이 없어 두지 않는다
 */
const FIRST: Readonly<Partial<Record<Indicator, readonly string[]>>> = {
  us_cpi: RATE_FIRST, us_ppi: RATE_FIRST, us_pce: RATE_FIRST, us_gdp_pce: RATE_FIRST, fomc: RATE_FIRST, minutes: RATE_FIRST,
  us_jobs: DEMAND_FIRST, us_retail: DEMAND_FIRST, us_gdp: DEMAND_FIRST,
  bok: ['건설', '증권'], boj: ['자동차', '기계', '수출주'], kr_cpi: ['건설', '증권', '인터넷'], kr_trade: ['반도체'],
  kr_activity: ['반도체', '자동차', '철강', '에너지·화학', '식품·생활용품', '유통', '기계', '건설'],
  kr_gdp: ['반도체', '자동차', '유통', '식품·생활용품', '건설'],
};
/** 소개의 첫 문장이 이 일정 이야기로 들리려면 있어야 할 말. 승부처가 아닌 일정은 화면에 첫 문장만 나온다 */
const PRICE = /물가|값|가격|월세|전세|집세|요금|기름|석유류|농산물|먹거리/;
const ABOUT: Readonly<Record<Indicator, RegExp>> = {
  us_cpi: PRICE, us_ppi: PRICE, us_pce: PRICE, kr_cpi: PRICE,
  us_gdp_pce: /물가|값|가격|성장|경제|경기|소비/,
  us_jobs: /고용|일자리|일할 사람|실업|취업|임금|채용|해고/,
  us_retail: /소비|판매|지갑|쇼핑|매출|장사/,
  us_gdp: /성장|경제|경기|소비|수출|투자/, kr_gdp: /성장|경제|경기|소비|수출|투자/,
  fomc: /연준|금리/, minutes: /연준|금리/, bok: /한국은행|한은|금리/, boj: /일본|엔화|금리/, ecb: /유럽|유로|금리/,
  kr_activity: /생산|공장|소비|판매|매출|투자|만들어/,
  kr_trade: /수출|수입|무역|팔리|팔려|팔렸/,
};
export const aboutEvent = (k: Indicator | null, sentence: string): boolean => !k || ABOUT[k].test(sentence);
export const firstSectors = (k: Indicator | null): readonly string[] => (k && FIRST[k]) || [];
export const reachText = (k: Indicator | null): string | undefined => (k ? REACH[k] : undefined);

// ---- 업종 위치 ----

/** 업종 하나가 지금 어디쯤인지: 최근 스무 거래일·예순 거래일 등락(%) */
export interface SectorSpot {
  name: string;
  m1: number;
  m3: number;
}
/** 글에 쓰는 이름 → 거래소 지수 이름(공공데이터포털 지수시세정보) */
export const SECTOR_INDEX: Readonly<Record<string, string>> = {
  코스피: '코스피', 코스닥: '코스닥', 반도체: 'KRX 반도체', 자동차: 'KRX 자동차', 은행: 'KRX 은행', 증권: 'KRX 증권', 보험: 'KRX 보험', 건설: 'KRX 건설', 철강: 'KRX 철강',
  '에너지·화학': 'KRX 에너지화학', 조선: 'KRX 조선 TOP10 지수', '식품·생활용품': 'KRX 필수소비재', '제약·바이오': 'KRX 헬스케어', 인터넷: 'KRX 인터넷 TOP 10 지수', '2차전지': 'KRX 2차전지 TOP 10 지수', 운송: 'KRX 운송', '전력·가스': 'KRX 유틸리티',
};

interface IndexRow {
  basDt?: string;
  idxNm?: string;
  clpr?: string | number;
}
/** 공공데이터포털 지수시세정보 답의 줄들(날짜 오름차순) */
export function parseIndexRows(json: unknown): { date: string; name: string; close: number }[] {
  const item = (json as { response?: { body?: { items?: { item?: unknown } } } } | null)?.response?.body?.items?.item;
  return ((Array.isArray(item) ? item : item ? [item] : []) as IndexRow[])
    .filter((r) => /^\d{8}$/.test(String(r.basDt ?? '')) && Number(r.clpr) > 0)
    .map((r) => ({ date: String(r.basDt).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'), name: String(r.idxNm ?? ''), close: Number(r.clpr) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** 세 날(지금·한 달 전·석 달 전)의 지수로 업종 위치 */
export function sectorSpots(now: readonly { name: string; close: number }[], m1: readonly { name: string; close: number }[], m3: readonly { name: string; close: number }[]): SectorSpot[] {
  const at = (rows: readonly { name: string; close: number }[], idx: string) => rows.find((r) => r.name === idx)?.close;
  const pct = (a: number, b: number) => Math.round((a / b - 1) * 1000) / 10;
  return Object.entries(SECTOR_INDEX).flatMap(([name, idx]) => {
    const [a, b, c] = [at(now, idx), at(m1, idx), at(m3, idx)];
    return a && b && c ? [{ name, m1: pct(a, b), m3: pct(a, c) }] : [];
  });
}
/** 그 일정이 닿는 업종만 골라 지금 위치 한 줄 */
export function reachSpots(k: Indicator | null, list: readonly SectorSpot[] | undefined): string | undefined {
  const reach = reachText(k);
  const mine = reach ? (list ?? []).filter((s) => reach.includes(s.name)) : [];
  return mine.length ? spotLines(mine).join(' / ') : undefined;
}
/** 글에 옮기기 좋게 정수로(글이 '35% 빠진'이라고 쓰면 숫자 검사가 34.9와 다르다고 뺐다, 2026-12-27) */
const signedPct = (v: number) => `${Math.round(v) < 0 ? '−' : Math.round(v) > 0 ? '+' : ''}${Math.abs(Math.round(v))}%`;
export const spotLines = (list: readonly SectorSpot[]): string[] => list.map((s) => `${s.name}: 한 달 ${signedPct(s.m1)}, 석 달 ${signedPct(s.m3)}`);

// ---- 글 속 업종 등락 대조 ----

const DOWN_WORD = /빠|내린|내려|내렸|하락|밀린|밀려|떨어|급락|−|-\d/;
const UP_WORD = /오른|올라|올랐|상승|뛴|뛰어|급등|\+/;
/** '한 달 새 23% 올라'·'석 달 새 35% 하락'·'스무 거래일 …'의 숫자 */
const SPOT_MOVE = /(한\s?달|석\s?달|세\s?달|3개월|1개월)\s?(?:새|동안|간|사이)?\s?(?:에\s?)?(?:약\s?|각각\s?)?([+−-]?\d+(?:\.\d+)?)\s?%(?=([^.]{0,14}))/g;

/**
 * 업종 이름과 등락 숫자가 짝이 맞는지(2026-12-27 시험: '석 달 새 24% 내린 코스피 건설주'. −24%는 코스피이고 건설은 −11%였다. 숫자가 자료 어딘가에 있기만 하면 통과했다).
 * 한 문장 안에서 그 숫자 가까이에 적힌 업종 하나의 값과 반올림해 견준다. 업종 이름이 있으면 '코스피'·'코스닥'은 시장 이름으로 본다. 어긋난 구절(없으면 null)
 */
export function spotClash(text: string, list: readonly SectorSpot[] | undefined): string | null {
  if (!list?.length || !/달|개월/.test(text)) return null;
  const names = list.map((s) => s.name).sort((a, b) => b.length - a.length);
  // '에너지·화학'은 '화학주'로, '제약·바이오'는 '바이오주'로도 쓴다
  const at = (part: string) =>
    names.flatMap((name) => [name, ...(name.includes('·') ? name.split('·').filter((x) => x.length > 1) : [])].flatMap((n) => [...part.matchAll(new RegExp(n.replace('·', '[·・]?'), 'g'))].map((m) => ({ name, i: m.index! }))));
  // 앞 문장이 말한 업종('반도체주는 …. 석 달 새 35% 밀려 …'의 뒤 문장은 반도체 이야기다)
  let before: string | null = null;
  for (const part of text.split(/(?<=[^\d])\.\s*|\n/)) {
    const all = at(part);
    const sectors = all.filter((x) => x.name !== '코스피' && x.name !== '코스닥');
    for (const m of part.matchAll(SPOT_MOVE)) {
      const near = (list0: typeof all) => list0.reduce((a, b) => (Math.abs(b.i - m.index!) < Math.abs(a.i - m.index!) ? b : a)).name;
      // '석 달 새 12% 오른 은행주'는 뒤에 바로 붙은 업종의 숫자다('건설주와 달리 석 달 새 12% 오른 은행주', 2026-12-27 검토)
      const rest = part.slice(m.index! + m[0].length);
      const verb = /^\s?(?:넘게\s|가까이\s|가량\s)?(?:오른|내린|빠진|뛴|밀린|떨어진|(?:하락|상승|급등|급락)한)\s(?!사이|뒤|후|동안|반면|데|가운데|만큼|상태|것)/.exec(rest);
      const owner = verb && sectors.find((x) => { const gap = x.i - (part.length - rest.length + verb[0].length); return gap >= 0 && gap <= 4; });
      const names0 = owner ? [owner.name] : sectors.length ? [near(sectors)] : [...(before ? [before] : []), ...(all.length ? [near(all)] : [])];
      // '코스피가 석 달 새 24% 빠진 사이 건설주는 11% 하락'의 24%는 코스피 값이다(2026-12-27 검토). 앞에 '코스피가'·'코스닥은'이 있고 그 값과 맞으면 맞는 말
      const said = owner ? undefined : [...part.slice(0, m.index!).matchAll(/(코스피|코스닥)(?:\s?지수)?(?:가|는|은|이|도)\s/g)].at(-1);
      const lead = said && !sectors.some((x) => x.i > said.index! && x.i < m.index!) ? said[1] : undefined;
      const check = (name: string) => {
        const spot = list.find((s) => s.name === name)!;
        const value = /^(?:한|1)/.test(m[1]!) ? spot.m1 : spot.m3;
        const tail = m[3]!;
        const off = Math.abs(Math.abs(Number(m[2]!.replace('−', '-'))) - Math.abs(value)) > 1.01;
        const turned = (DOWN_WORD.test(tail) && !UP_WORD.test(tail) && value > 0.5) || (UP_WORD.test(tail) && !DOWN_WORD.test(tail) && value < -0.5);
        return off || turned ? `${name} ${m[0].trim()}(실제 ${signedPct(value)})` : null;
      };
      if (lead && list.some((s) => s.name === lead) && !check(lead)) continue;
      const wrong = names0.map(check);
      if (wrong.length && wrong.every(Boolean)) return wrong[0]!;
    }
    before = sectors.at(-1)?.name ?? before;
  }
  return null;
}
