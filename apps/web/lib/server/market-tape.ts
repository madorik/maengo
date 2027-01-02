import 'server-only';
import { indexPeriod, PERIOD_KEYS, periodsFromNotes, type IndexPeriod } from '@maengo/core/index-period';
import { addDays, isMarketClosedDate, lastTradingDay } from '@maengo/core/kst';
import { closeOdds, type DailyBar, type OddsForecast } from '@maengo/core/market-call';
import { stockLine, US_STOCKS, type StockMove } from '../market-preview';
import {
  closeBoard,
  ewyLine,
  flowLine,
  flowStreakLine,
  foreignStreak,
  fxLine,
  krCloseLine,
  parseCloses,
  parseDaily,
  parseOfficialCloses,
  oilSettle,
  parseQuote,
  parseTrend,
  previewQuotes,
  quoteNote,
  quoteStats,
  recordLine,
  sectorLine,
  us10yLine,
  usCloseLine,
  withNotes,
  type CloseBoard,
  type DailyClose,
  type FlowDay,
  type NaverDaily,
  type NaverIndustry,
  type NaverQuote,
  type NaverTrend,
  type Quote,
  type TapeQuote,
} from '../market-tape';
import type { MarketKey } from '../market-board';
import { db } from './db';
import { fxCloseOf } from './fx-close';

// 장 앞뒤 숫자판(lib/market-tape.ts 머리말). 이슈 분석을 만들 때 한 번 받아 AI에게 데이터 줄로 준다.
// 네이버 증권 JSON(키 없음, 비공식, lib/server/markets.ts liveClose와 같은 곳)이라 실패하면 그 줄 없이 간다. 공통 브리핑이라 같은 숫자를 10분 동안 다시 쓴다.
// 야간선물(코스피200)은 무료로 받을 곳을 못 찾았다(한국투자증권 Open API는 계좌·앱 키가 있어야 한다, 2026-12-24 조사)
// 같은 날 화인 에이전트(회사 AX 투자관리 PoC) 모닝 노트에서 옮긴 것: 외국인 수급은 며칠 이어진 방향으로(연속 일수·5거래일 합계),
// 퇴근길 주도 업종은 업종 등락 위·아래로. 화인 쪽 원천인 ZUM·딥서치 데이터는 쓰지 않는다(사용자 2026-12-24 '줌이랑 딥서치 api 데이터는 안쓸거야')

/** 숫자판 줄과, 공통 이슈 분석에 남겨 다음 날 연속 일수를 세는 그날 수급 */
export interface Tape {
  lines: string[];
  flow: FlowDay | null;
  /** 출근길만: 밤사이 숫자 칸과 기준 줄(2026-12-25) */
  preview?: { quotes: TapeQuote[]; basis: string; day: string } | null;
  /** 출근길만: 오늘 코스피 종가가 오를·내릴 비율과 그 재료(2026-12-29, core/market-call closeOdds). 기록이 모자라거나 시세가 늦으면 null */
  odds?: OddsForecast | null;
  /** 출근길만: 밤사이 마감한 뉴욕 종목(오늘 움직일 포인트의 근거) */
  stocks?: StockMove[];
  /** 마지막 거래일 외국인 순매수가 며칠째인지 */
  streak?: { sign: number; run: number } | null;
  /** 퇴근길만: 오늘 장 마감 칸(숫자·누가·어디가, 2026-12-25) */
  close?: CloseBoard | null;
  /** 코스피 일별 시세(출근길은 직전 거래일 예상, 퇴근길은 아침 예상 채점) */
  bars?: DailyBar[];
}

const TIMEOUT_MS = 3_000;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

async function getJson<T>(url: string): Promise<T | null> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return (await hit.value) as T | null;
  const value = (async () => {
    try {
      // 장 마감 직후 값이 바로 들어와야 해서 데이터 캐시에 두지 않는다(위 메모리 캐시만)
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (e) {
      console.warn('[market-tape] 받기 실패', url.replace(/^https:\/\/[^/]+/, ''), String((e as Error)?.message ?? e).slice(0, 120));
      cache.delete(url);
      return null;
    }
  })();
  cache.set(url, { at: Date.now(), value });
  return value;
}

const usIndex = (code: string) => getJson<NaverQuote>(`https://api.stock.naver.com/index/${code}/basic`);
const krIndex = (code: 'KOSPI' | 'KOSDAQ') => getJson<NaverQuote>(`https://m.stock.naver.com/api/index/${code}/basic`);
const krTrend = (code: 'KOSPI' | 'KOSDAQ') => getJson<NaverTrend>(`https://m.stock.naver.com/api/index/${code}/trend`);
/** 지수 일별 시세(시초가·종가). 아침 예상 채점과 급변 알림 기준(pipeline/src/breaking.ts도 같은 주소)이 쓴다 */
export const krDaily = async (code: 'KOSPI' | 'KOSDAQ', n = 25) => parseDaily(await getJson<NaverDaily[]>(`https://m.stock.naver.com/api/index/${code}/price?pageSize=${n}&page=1`));
/** 비율 계산에 쓰는 코스피 일별 시초가·종가 180거래일(한 쪽 60개가 상한). 종가 1년치(krCloses)와 같은 주소라 한 번만 받는다 */
const kospiBars = async (pages = 3): Promise<DailyBar[]> =>
  (await Promise.all(Array.from({ length: pages }, (_, i) => getJson<NaverDaily[]>(`https://m.stock.naver.com/api/index/KOSPI/price?pageSize=60&page=${i + 1}`)))).flatMap((p) => parseDaily(p));
/** 밤사이 뉴욕 종목 마감 값(못 받은 종목은 뺀다) */
const usStocks = () => Promise.all(US_STOCKS.map(async (s) => ({ ref: s.ref, name: s.name, q: parseQuote(await getJson<NaverQuote>(`https://api.stock.naver.com/stock/${s.code}/basic`)) })));
/** 일별 종가 끝에 지금 받은 마감 값을 잇는다(일별 목록에 어젯밤 줄이 늦게 올라와도 계산이 하루 밀리지 않게) */
const withLatest = (h: readonly DailyClose[], q: Quote | null): DailyClose[] => (q?.closed ? [...h.filter((d) => d.day < q.day), { day: q.day, close: q.value }] : [...h]);
const industries = async () => (await getJson<{ groups?: NaverIndustry[] }>('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100'))?.groups ?? null;
/**
 * 일별 종가 1년치 남짓(한 쪽 60개가 상한이라 다섯 쪽, 약 14개월). 칸 아래 작은 줄과 AI 기록 줄(lib/market-tape quoteStats, 2026-12-26)에 쓴다.
 * 몇 쪽 못 받으면 받은 것만(최근 쪽이 없거나 1년이 안 차면 계산하는 쪽이 말하지 않는다)
 */
async function closes(url: (page: number) => string, count = 5): Promise<DailyClose[]> {
  const pages = await Promise.all(Array.from({ length: count }, (_, i) => i + 1).map((p) => getJson<unknown>(url(p))));
  const rows = pages.flatMap((p) => (Array.isArray(p) ? p : Array.isArray((p as { result?: unknown } | null)?.result) ? (p as { result: unknown[] }).result : []));
  return parseCloses(rows as { localTradedAt?: string; closePrice?: string }[]);
}
const usCloses = (code: string) => closes((p) => `https://api.stock.naver.com/index/${code}/price?page=${p}&pageSize=60`);
const ewyCloses = () => closes((p) => `https://api.stock.naver.com/stock/EWY/price?page=${p}&pageSize=60`);
const krCloses = (code: 'KOSPI' | 'KOSDAQ') => closes((p) => `https://m.stock.naver.com/api/index/${code}/price?pageSize=60&page=${p}`);
const fxCloses = () => closes((p) => `https://m.stock.naver.com/front-api/marketIndex/prices?category=exchange&reutersCode=FX_USDKRW&page=${p}&pageSize=60`);

/**
 * 그날 원/달러를 오후 3시 30분 마감 값으로(2026-12-27). 네이버 값은 은행 고시라 마감 뒤에도 새벽까지 움직여 뉴스의 '3.5원 내린 1,335.4원'과 달랐다
 * (12-24: 17시 5분 −3.1원, 새벽 +1.7원). 마감 값을 못 찾으면 네이버 값 그대로
 */
export async function fxAtClose(date: string, live: Quote | null): Promise<Quote | null> {
  const c = await fxCloseOf(date).catch(() => null);
  if (!c) return live;
  return { value: c.value, change: c.change, pct: Math.round((c.change / (c.value - c.change)) * 10_000) / 100, day: date, time: '15:30', closed: true };
}

/** 칸마다 기록 계산: 칸 아래 작은 줄(이름 → 글)과 AI에게 줄 기록 줄. 값이 없거나 장이 안 끝난 칸은 뺀다 */
function records(list: readonly { name: string; q: Quote | null; h: DailyClose[]; kind?: 'index' | 'fx'; closed?: boolean }[]): { notes: Map<string, string | undefined>; line: string | null } {
  const stats = list.map(({ name, q, h, kind, closed = true }) => ({ name, kind, s: q && (!closed || q.closed) ? quoteStats(h, { day: q.day, value: q.value }) : null }));
  return { notes: new Map(stats.map((x) => [x.name, quoteNote(x.s, x.kind)])), line: recordLine(stats) };
}

const marketIndex = async (category: 'exchange' | 'bond' | 'energy', code: string) =>
  (await getJson<{ result?: NaverQuote }>(`https://m.stock.naver.com/front-api/marketIndex/productDetail?category=${category}&reutersCode=${encodeURIComponent(code)}`))?.result ?? null;

const US_CODE: Partial<Record<MarketKey, string>> = { nasdaq: '.IXIC', sp500: '.INX', dow: '.DJI', sox: '.SOX' };

/** 증시 화면(2026-12-26)의 지금 값. 위 숫자판과 같은 곳·같은 10분 캐시. 못 받으면 null */
export async function marketQuote(key: MarketKey): Promise<Quote | null> {
  if (key === 'kospi' || key === 'kosdaq') return parseQuote(await krIndex(key === 'kospi' ? 'KOSPI' : 'KOSDAQ'));
  if (key === 'usdkrw') return parseQuote(await marketIndex('exchange', 'FX_USDKRW'));
  if (key === 'us10y') return parseQuote(await marketIndex('bond', 'US10YT=RR'));
  if (key === 'wti') return parseQuote(await marketIndex('energy', 'CLcv1'));
  return parseQuote(await usIndex(US_CODE[key]!));
}

/** 증시 화면 그래프의 최근 일별 종가(60거래일). WTI는 네이버가 로그인을 요구해 없다 */
export async function marketCloses(key: MarketKey): Promise<DailyClose[]> {
  if (key === 'wti') return [];
  const page = (p: number) => {
    if (key === 'kospi' || key === 'kosdaq') return `https://m.stock.naver.com/api/index/${key.toUpperCase()}/price?pageSize=60&page=${p}`;
    if (key === 'usdkrw') return `https://m.stock.naver.com/front-api/marketIndex/prices?category=exchange&reutersCode=FX_USDKRW&page=${p}&pageSize=60`;
    if (key === 'us10y') return `https://m.stock.naver.com/front-api/marketIndex/prices?category=bond&reutersCode=US10YT%3DRR&page=${p}&pageSize=60`;
    return `https://api.stock.naver.com/index/${US_CODE[key]}/price?page=${p}&pageSize=60`;
  };
  return closes(page, 1);
}

/** 지금 읽히는 유가 정산가(그날 것일 때만) */
export const oilSettleOf = async (day: string): Promise<number | null> => oilSettle(await marketIndex('energy', 'CLcv1'), day);

const OFFICIAL_MS = 60 * 60 * 1000;
const official = new Map<string, { at: number; value: DailyClose[] }>();

/**
 * 네이버가 막혔을 때 쓰는 코스피·코스닥 공식 종가(금융위원회 지수시세정보, 공공데이터포털 15094807, 키 DATA_GO_KR_API_KEY, 하루 1만 번 무료, 2026-12-26).
 * 다음 영업일 오후 1시 뒤에야 올라와 평소엔 쓰지 않는다. 공공누리 1유형이라 쓴 화면엔 출처를 적는다(OFFICIAL_SOURCE).
 * 주소에 키가 들어 있으니 주소를 기록에 남기지 않는다
 */
export async function officialCloses(key: MarketKey): Promise<DailyClose[]> {
  const apiKey = process.env.DATA_GO_KR_API_KEY?.trim();
  if (!apiKey || (key !== 'kospi' && key !== 'kosdaq')) return [];
  const hit = official.get(key);
  if (hit && Date.now() - hit.at < OFFICIAL_MS) return hit.value;
  const name = key === 'kospi' ? '코스피' : '코스닥';
  const begin = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
  const query = new URLSearchParams({ serviceKey: apiKey, resultType: 'json', numOfRows: '80', pageNo: '1', idxNm: name, beginBasDt: begin });
  try {
    const res = await fetch(`https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3/getStockMarketIndex_V3?${query}`, { signal: AbortSignal.timeout(6_000), cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const value = parseOfficialCloses(await res.json(), name);
    if (value.length) official.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    console.warn('[market-tape] 공식 지수 받기 실패', key, String((e as Error)?.name ?? ''), String((e as Error)?.message ?? '').replaceAll(apiKey, '***').slice(0, 80));
    return [];
  }
}

/**
 * 출근길(장 전) 숫자: 밤사이 뉴욕 3대 지수·필라델피아 반도체, 미국 상장 한국 ETF, 미 국채 10년, 원/달러, 전 거래일 코스피 외국인·기관·개인 순매수.
 * 증권사 장 전 시황이 보는 차례 그대로다(야간선물만 없다)
 */
export async function overnightTape(date: string): Promise<Tape> {
  const [nasdaq, sp500, dow, sox, ewy, us10y, fx, trend, stockQuotes, bars, hist] = await Promise.all([
    usIndex('.IXIC'),
    usIndex('.INX'),
    usIndex('.DJI'),
    usIndex('.SOX'),
    getJson<NaverQuote>('https://api.stock.naver.com/stock/EWY/basic'),
    marketIndex('bond', 'US10YT=RR'),
    marketIndex('exchange', 'FX_USDKRW'),
    krTrend('KOSPI'),
    usStocks(),
    kospiBars(),
    Promise.all([usCloses('.DJI'), usCloses('.INX'), usCloses('.IXIC'), usCloses('.SOX'), ewyCloses(), fxCloses()]),
  ]);
  const us = usCloseLine(
    [
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: 'S&P500', q: parseQuote(sp500) },
      { name: '다우', q: parseQuote(dow) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    date,
  );
  // 화면 칸은 뉴욕 지수(S&P 500·나스닥·반도체) → 국내 증시와 가까운 것(SK하이닉스(미국)·한국 ETF·원/달러)
  const preview = previewQuotes(
    [
      { name: '다우', q: parseQuote(dow) },
      { name: 'S&P 500', q: parseQuote(sp500) },
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    stockQuotes.find((x) => x.ref === 'SKHY')?.q ?? null,
    parseQuote(ewy),
    parseQuote(fx),
    date,
  );
  // 칸 아래 작은 줄과 AI 기록 줄(1년 새 최고·평소 폭의 몇 배·며칠째, 2026-12-26)
  const [hDow, hSp, hNas, hSox, hEwy, hFx] = hist;
  const rec = records([
    { name: '다우', q: parseQuote(dow), h: hDow },
    { name: 'S&P 500', q: parseQuote(sp500), h: hSp },
    { name: '나스닥', q: parseQuote(nasdaq), h: hNas },
    { name: '필라델피아 반도체', q: parseQuote(sox), h: hSox },
    { name: '한국 ETF', q: parseQuote(ewy), h: hEwy },
    { name: '원/달러', q: parseQuote(fx), h: hFx, kind: 'fx', closed: false },
  ]);
  // 전 거래일 수급: 출근길엔 오늘 장이 아직 안 열려 마지막 거래일 값이 나온다
  const lastDay = lastTradingDay(date);
  const flow = parseTrend(trend);
  const today = flow?.day === lastDay ? flow : null;
  const history = today ? [...(await flowHistory(lastDay)), today] : [];
  const days = tradingDays(lastDay, 6);
  const streakLine = today ? flowStreakLine('코스피', history, days) : null;
  // 화면 숫자 칸과 같은 뉴욕 마감일 것만
  const stocks = preview ? stockQuotes.flatMap((x) => (x.q?.closed && x.q.day === preview.day ? [{ ref: x.ref, name: x.name, pct: x.q.pct }] : [])) : [];
  // 오늘 비율 계산. 화면 칸의 뉴욕 마감일까지 다 들어 있을 때만 쓴다(하루 밀린 값으로 예상하지 않게)
  const made = isMarketClosedDate(date) ? null : closeOdds({ kospi: bars, ewy: withLatest(hEwy, parseQuote(ewy)), sox: withLatest(hSox, parseQuote(sox)), nasdaq: withLatest(hNas, parseQuote(nasdaq)) }, date, lastDay);
  const odds = made && made.usDay === preview?.day ? made : null;
  if (!isMarketClosedDate(date)) console.info('[market-tape] 비율 계산', JSON.stringify(odds ?? { none: made ? `뉴욕 ${made.usDay} ≠ ${preview?.day}` : `시세 ${bars.length}일, 마지막 ${bars.map((b) => b.day).sort().at(-1) ?? '없음'}` }));
  return {
    lines: [
      us,
      preview ? stockLine(stocks, preview.day) : null,
      ewyLine(parseQuote(ewy), date),
      us10yLine(parseQuote(us10y), date),
      fxLine(parseQuote(fx), date),
      rec.line,
      flowLine('전 거래일 코스피', trend, lastDay),
      streakLine,
    ].filter((x): x is string => !!x),
    flow: today,
    preview: preview && { ...preview, quotes: withNotes(preview.quotes, rec.notes) },
    odds,
    stocks,
    streak: today ? foreignStreak(history, days) : null,
    bars,
  };
}

/** 퇴근길(장 마감) 숫자: 오늘 코스피·코스닥 종가, 투자자별 순매수(잠정)와 외국인 연속 일수, 업종 등락 위·아래, 원/달러. 장이 쉬는 날은 비어 있다 */
export async function closeTape(date: string): Promise<Tape> {
  if (isMarketClosedDate(date)) return { lines: [], flow: null };
  const [kospi, kosdaq, kospiTrend, kosdaqTrend, fx, sectors, history, bars, hist] = await Promise.all([
    krIndex('KOSPI'),
    krIndex('KOSDAQ'),
    krTrend('KOSPI'),
    krTrend('KOSDAQ'),
    marketIndex('exchange', 'FX_USDKRW'),
    industries(),
    flowHistory(date),
    krDaily('KOSPI'),
    Promise.all([krCloses('KOSPI'), krCloses('KOSDAQ'), fxCloses()]),
  ]);
  const fxQ = await fxAtClose(date, parseQuote(fx));
  const flow = parseTrend(kospiTrend);
  const today = flow?.day === date ? flow : null;
  // 업종 등락은 장이 끝난 뒤 값만(장중이면 마감 시황이 아니다)
  const closed = parseQuote(kospi)?.closed && parseQuote(kospi)?.day === date;
  const days = tradingDays(date, 6);
  // 칸 아래 작은 줄과 AI 기록 줄(2026-12-26). 오늘 마감한 지수만
  const [hKospi, hKosdaq, hFx] = hist;
  const todayQ = (raw: NaverQuote | null) => {
    const q = parseQuote(raw);
    return q?.closed && q.day === date ? q : null;
  };
  const rec = records([
    { name: '코스피', q: todayQ(kospi), h: hKospi },
    { name: '코스닥', q: todayQ(kosdaq), h: hKosdaq },
    { name: '원/달러', q: fxQ?.day === date ? fxQ : null, h: hFx, kind: 'fx', closed: false },
  ]);
  const board = closeBoard(
    { kospi: parseQuote(kospi), kosdaq: parseQuote(kosdaq), fx: fxQ, flow: today, streak: today ? foreignStreak([...history, today], days) : null, sectors: closed ? sectors : null },
    date,
  );
  const close = board && { ...board, quotes: withNotes(board.quotes, rec.notes) };
  return {
    close,
    bars,
    lines: [
      krCloseLine('코스피', parseQuote(kospi), date),
      krCloseLine('코스닥', parseQuote(kosdaq), date),
      rec.line,
      flowLine('코스피', kospiTrend, date),
      today ? flowStreakLine('코스피', [...history, today], tradingDays(date, 6)) : null,
      flowLine('코스닥', kosdaqTrend, date),
      closed ? sectorLine(sectors) : null,
      fxLine(fxQ, date),
    ].filter((x): x is string => !!x),
    flow: today,
  };
}

/** day까지 거래일 n개(오래된 것부터) */
function tradingDays(day: string, n: number): string[] {
  const out = [day];
  while (out.length < n) out.unshift(lastTradingDay(out[0]!));
  return out;
}

/**
 * 지난 거래일들의 코스피 투자자별 순매수: 공통 이슈 분석(ids 끝 '|common')에 남긴 tapeFlow를 거래일마다 한 줄씩 읽는다(회원마다 같은 것이 복사돼 있어 날마다 하나만).
 * day 앞 거래일 5개. 못 읽으면 빈 배열(연속 일수 줄만 빠진다)
 */
async function flowHistory(day: string): Promise<FlowDay[]> {
  const days = tradingDays(day, 6).slice(0, -1);
  const rows = await Promise.all(
    days.map(async (d) => {
      // 그날 퇴근길(그날 수급) 또는 다음 거래일 출근길(전 거래일 수급)에 남아 있다. 어느 날 수급인지까지 골라 읽는다:
      // 회원마다 복사된 줄이 백 줄 넘게 있어 아무 네 줄만 읽으면 전날 수급만 걸려 '외국인 나흘째 순매수'가 빠질 수 있었다(2027-01-02 점검)
      const { data, error } = await db.from('briefing_insights').select('flow:data->tapeFlow').like('ids', '%|common').in('date', [d, plusDay(d)]).eq('data->tapeFlow->>day', d).limit(1);
      if (error) {
        console.warn('[market-tape] 지난 수급 읽기 실패', error.message);
        return null;
      }
      return (data as { flow: FlowDay | null }[] | null)?.[0]?.flow ?? null;
    }),
  );
  return rows.filter((r): r is FlowDay => !!r);
}

/**
 * 지수 여섯 개의 한 주·한 달·올해 등락(2026-12-27, @maengo/core/index-period): 기사에 적힌 'S&P 500 한 주 7% 반등'(실제 1.8%)을 그대로 쓰지 않게 우리가 센다.
 * 국내 지수는 출근길이면 어제까지·퇴근길이면 오늘 마감까지, 뉴욕 지수는 늘 어젯밤 마감까지. 숫자판과 같은 일별 종가(같은 10분 캐시)이고,
 * 네이버가 막혀 못 받은 지수는 증시 화면에 적어 둔 종가(market_notes 14일)로. 그래도 없으면 그 지수만 빠진다. 던지지 않는다
 */
export async function indexPeriods(date: string, pm: boolean): Promise<IndexPeriod[]> {
  const us = addDays(date, -1);
  const kr = pm ? date : us;
  const list = [
    { key: 'kospi', until: kr, closes: krCloses('KOSPI') },
    { key: 'kosdaq', until: kr, closes: krCloses('KOSDAQ') },
    { key: 'nasdaq', until: us, closes: usCloses('.IXIC') },
    { key: 'sp500', until: us, closes: usCloses('.INX') },
    { key: 'dow', until: us, closes: usCloses('.DJI') },
    { key: 'sox', until: us, closes: usCloses('.SOX') },
  ];
  const got = await Promise.all(list.map(async (x) => ({ ...x, period: indexPeriod(PERIOD_KEYS[x.key]!, await x.closes.catch(() => []), x.until) })));
  const missing = got.filter((x) => !x.period);
  if (!missing.length) return got.map((x) => x.period!);
  const { data, error } = await db.from('market_notes').select('day,key,value').in('key', missing.map((x) => x.key)).lte('day', kr);
  if (error) console.warn('[market-tape] 적어 둔 종가 읽기 실패', error.message);
  const rows = (data ?? []) as { day: string; key: string; value: number }[];
  return got.flatMap((x) => (x.period ? [x.period] : periodsFromNotes(rows.filter((r) => r.key === x.key && r.day <= x.until), x.until)));
}

const plusDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
