import 'server-only';
import { isMarketClosedDate, lastTradingDay } from '@maengo/core/kst';
import type { DailyBar } from '@maengo/core/market-call';
import {
  closeBoard,
  ewyLine,
  flowLine,
  flowStreakLine,
  foreignStreak,
  fxLine,
  krCloseLine,
  parseDaily,
  parseQuote,
  parseTrend,
  previewQuotes,
  sectorLine,
  us10yLine,
  usCloseLine,
  type CloseBoard,
  type FlowDay,
  type NaverDaily,
  type NaverIndustry,
  type NaverQuote,
  type NaverTrend,
  type TapeQuote,
} from '../market-tape';
import { db } from './db';

// 장 앞뒤 숫자판(lib/market-tape.ts 머리말). 이슈 분석을 만들 때 한 번 받아 AI에게 데이터 줄로 준다.
// 네이버 증권 JSON(키 없음, 비공식, lib/server/markets.ts liveClose와 같은 곳)이라 실패하면 그 줄 없이 간다. 공통 브리핑이라 같은 숫자를 10분 동안 다시 쓴다.
// 야간선물(코스피200)은 무료로 받을 곳을 못 찾았다(한국투자증권 Open API는 계좌·앱 키가 있어야 한다, 2026-12-24 조사)
// 같은 날 화인 에이전트(회사 AX 투자관리 PoC) 모닝 노트에서 옮긴 것: 외국인 수급은 며칠 이어진 방향으로(연속 일수·5거래일 합계),
// 퇴근길 주도 업종은 업종 등락 위·아래로. 화인 쪽 원천인 ZUM·딥서치 데이터는 쓰지 않는다(사용자 2026-12-24 '줌이랑 딥서치 api 데이터는 안쓸거야')

/** 숫자판 줄과, 공통 이슈 분석에 남겨 다음 날 연속 일수를 세는 그날 수급 */
export interface Tape {
  lines: string[];
  flow: FlowDay | null;
  /** 출근길만: 오늘의 증시 예상 칸에 보일 밤사이 숫자와 기준 줄(2026-12-25) */
  preview?: { quotes: TapeQuote[]; basis: string } | null;
  /** 퇴근길만: 오늘 장 마감 칸(숫자·누가·어디가, 2026-12-25) */
  close?: CloseBoard | null;
  /** 퇴근길만: 코스피 일별 시세(아침 예상 채점, 최근 것 25거래일쯤) */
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
const industries = async () => (await getJson<{ groups?: NaverIndustry[] }>('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100'))?.groups ?? null;
const marketIndex = async (category: 'exchange' | 'bond', code: string) =>
  (await getJson<{ result?: NaverQuote }>(`https://m.stock.naver.com/front-api/marketIndex/productDetail?category=${category}&reutersCode=${encodeURIComponent(code)}`))?.result ?? null;

/**
 * 출근길(장 전) 숫자: 밤사이 뉴욕 3대 지수·필라델피아 반도체, 미국 상장 한국 ETF, 미 국채 10년, 원/달러, 전 거래일 코스피 외국인·기관·개인 순매수.
 * 증권사 장 전 시황이 보는 차례 그대로다(야간선물만 없다)
 */
export async function overnightTape(date: string): Promise<Tape> {
  const [nasdaq, sp500, dow, sox, ewy, us10y, fx, trend] = await Promise.all([
    usIndex('.IXIC'),
    usIndex('.INX'),
    usIndex('.DJI'),
    usIndex('.SOX'),
    getJson<NaverQuote>('https://api.stock.naver.com/stock/EWY/basic'),
    marketIndex('bond', 'US10YT=RR'),
    marketIndex('exchange', 'FX_USDKRW'),
    krTrend('KOSPI'),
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
  // 화면 칸은 우리 뉴스가 읽는 차례(다우·S&P500·나스닥 → 반도체 → 한국 ETF → 원/달러)
  const preview = previewQuotes(
    [
      { name: '다우', q: parseQuote(dow) },
      { name: 'S&P500', q: parseQuote(sp500) },
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    parseQuote(ewy),
    parseQuote(fx),
    date,
  );
  // 전 거래일 수급: 출근길엔 오늘 장이 아직 안 열려 마지막 거래일 값이 나온다
  const lastDay = lastTradingDay(date);
  const flow = parseTrend(trend);
  const today = flow?.day === lastDay ? flow : null;
  const streak = today ? flowStreakLine('코스피', [...(await flowHistory(lastDay)), today], tradingDays(lastDay, 6)) : null;
  return {
    lines: [us, ewyLine(parseQuote(ewy), date), us10yLine(parseQuote(us10y), date), fxLine(parseQuote(fx), date), flowLine('전 거래일 코스피', trend, lastDay), streak].filter((x): x is string => !!x),
    flow: today,
    preview,
  };
}

/** 퇴근길(장 마감) 숫자: 오늘 코스피·코스닥 종가, 투자자별 순매수(잠정)와 외국인 연속 일수, 업종 등락 위·아래, 원/달러. 장이 쉬는 날은 비어 있다 */
export async function closeTape(date: string): Promise<Tape> {
  if (isMarketClosedDate(date)) return { lines: [], flow: null };
  const [kospi, kosdaq, kospiTrend, kosdaqTrend, fx, sectors, history, bars] = await Promise.all([
    krIndex('KOSPI'),
    krIndex('KOSDAQ'),
    krTrend('KOSPI'),
    krTrend('KOSDAQ'),
    marketIndex('exchange', 'FX_USDKRW'),
    industries(),
    flowHistory(date),
    krDaily('KOSPI'),
  ]);
  const flow = parseTrend(kospiTrend);
  const today = flow?.day === date ? flow : null;
  // 업종 등락은 장이 끝난 뒤 값만(장중이면 마감 시황이 아니다)
  const closed = parseQuote(kospi)?.closed && parseQuote(kospi)?.day === date;
  const days = tradingDays(date, 6);
  const close = closeBoard(
    { kospi: parseQuote(kospi), kosdaq: parseQuote(kosdaq), fx: parseQuote(fx), flow: today, streak: today ? foreignStreak([...history, today], days) : null, sectors: closed ? sectors : null },
    date,
  );
  return {
    close,
    bars,
    lines: [
      krCloseLine('코스피', parseQuote(kospi), date),
      krCloseLine('코스닥', parseQuote(kosdaq), date),
      flowLine('코스피', kospiTrend, date),
      today ? flowStreakLine('코스피', [...history, today], tradingDays(date, 6)) : null,
      flowLine('코스닥', kosdaqTrend, date),
      closed ? sectorLine(sectors) : null,
      fxLine(parseQuote(fx), date),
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
      // 그날 퇴근길(그날 수급) 또는 다음 거래일 출근길(전 거래일 수급)에 남아 있다
      const { data, error } = await db.from('briefing_insights').select('flow:data->tapeFlow').like('ids', '%|common').in('date', [d, plusDay(d)]).not('data->>tapeFlow', 'is', null).limit(4);
      if (error) {
        console.warn('[market-tape] 지난 수급 읽기 실패', error.message);
        return null;
      }
      return ((data ?? []) as { flow: FlowDay | null }[]).map((r) => r.flow).find((f) => f?.day === d) ?? null;
    }),
  );
  return rows.filter((r): r is FlowDay => !!r);
}

const plusDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
