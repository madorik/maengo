import 'server-only';
import { MARKET_SERIES, parseEcos, type InsightMarket, type MarketKey, type MarketPoint } from '@maengo/core/markets';
import { fetchRateNow, type RateNow } from '@maengo/core/rate-way';
import { plusDays } from '../econ-calendar';
import { fxCloseOf } from './fx-close';

// 오늘의 이슈 분석 '숫자로 보면'(2026-11-28): 흐름에 나온 지수·환율·금리를 한국은행 ECOS에서 받아 인사이트에 붙인다(만들 때 한 번).
// 키(ECOS_API_KEY)가 없거나 실패하면 그 지표 없이 간다. 같은 지표·같은 날은 모든 회원이 같아서 30분 동안 다시 쓴다(아침에 회원마다 만든다).
// 2026-11-28 확인: 토요일 밤에 금요일 종가가 올라와 있었다. 그날 장 마감 값이 언제 올라오는지는 모른다 → 화면은 값의 날짜를 같이 보인다.

const TIMEOUT_MS = 6_000;
const CACHE_MS = 30 * 60 * 1000;
/**
 * 일별은 거래일 한 달(기준금리는 한 달 치 그대로), 월별은 일곱 달.
 * 2026-12-04 형식 21: 머리 근거 그래프·숫자판 칸이 한 달 흐름과 '한 달 중 가장 높아요'를 보여 줘서 열흘에서 한 달(약 22거래일)로 늘렸다
 */
const DAILY_POINTS = 23;
const MONTHLY_POINTS = 7;
const cache = new Map<string, { at: number; value: Promise<InsightMarket | null> }>();

const ymd = (date: string) => date.replaceAll('-', '');

/**
 * ECOS가 아직 못 올린 그날 종가(2026-12-11 사용자 '급락인데 무슨 한달 사이에 상승 그래프인게 말이되냐??'): 퇴근길(17:10)에도 ECOS는 어제 종가까지라
 * '코스피 장중 4% 급락' 제목 아래 그래프가 12월 10일에서 끝나 '+2.1% 한 달' 오름선이 섰다(그날 코스피는 −5.36% 마감).
 * 코스피·코스닥은 장이 끝난(marketStatus CLOSE) 시세를, 원/달러는 외환 속보의 오후 3시 30분 기준가(lib/server/fx-close, 2026-12-27)를 그 거래일 점으로 붙인다. 못 받으면 없이 간다(급변 날은 briefing-insight가 그래프를 뺀다)
 */
const LIVE_CODE: Partial<Record<MarketKey, string>> = { kospi: 'KOSPI', kosdaq: 'KOSDAQ' };
const LIVE_TIMEOUT_MS = 3_000;

async function liveClose(key: MarketKey, date: string): Promise<MarketPoint | null> {
  if (key === 'usdkrw') {
    const fx = await fxCloseOf(date).catch(() => null);
    return fx && { date, value: fx.value };
  }
  const code = LIVE_CODE[key];
  if (!code) return null;
  try {
    // 장 마감 직후 값이 바로 들어와야 해서 데이터 캐시에 두지 않는다(묵은 '장중' 답을 한 번 더 주면 퇴근길이 어제에서 끝난다). 같은 날 같은 지표는 위 메모리 캐시가 30분 다시 쓴다
    const res = await fetch(`https://m.stock.naver.com/api/index/${code}/basic`, { signal: AbortSignal.timeout(LIVE_TIMEOUT_MS), cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { closePrice?: string; marketStatus?: string; localTradedAt?: string };
    const day = j.localTradedAt?.slice(0, 10) ?? '';
    const value = Number(String(j.closePrice ?? '').replaceAll(',', ''));
    if (j.marketStatus !== 'CLOSE' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > date || !Number.isFinite(value) || value <= 0) return null;
    return { date: day, value };
  } catch (e) {
    console.warn('[markets] 그날 종가 받기 실패', key, String((e as Error)?.message ?? e).slice(0, 120));
    return null;
  }
}

async function fetchSeries(key: MarketKey, date: string, apiKey: string): Promise<InsightMarket | null> {
  const s = MARKET_SERIES[key];
  const monthly = s.cycle === 'M';
  // 월별은 'YYYYMM'으로 열 달 전부터, 일별은 6주(기준금리는 한 달) 전부터(연휴가 끼어도 거래일 한 달이 들어오게)
  const from = monthly ? plusDays(date, -310).slice(0, 7).replace('-', '') : ymd(plusDays(date, key === 'base' ? -31 : -42));
  const to = monthly ? date.slice(0, 7).replace('-', '') : ymd(date);
  const url = `https://ecos.bok.or.kr/api/StatisticSearch/${encodeURIComponent(apiKey)}/json/kr/1/60/${s.stat}/${s.cycle}/${from}/${to}/${s.item}`;
  try {
    // 서버 여러 대가 같이 쓰는 Next 데이터 캐시(30분, 지나면 묵은 것을 바로 주고 뒤에서 새로 받는다). 메모리 캐시는 서버가 새로 뜨면 비어
    // 리포트·이슈 분석이 ECOS를 다시 기다렸다(2026-12-04 사용자 '리포트 뜨는 속도가 너무 느려'). Next 밖(스크립트)에서는 next 옵션을 무시한다
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: 1800 } } as RequestInit);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { RESULT?: { CODE?: string; MESSAGE?: string } };
    const all = parseEcos(json);
    if (!all.length && json.RESULT?.CODE && json.RESULT.CODE !== 'INFO-200') throw new Error(`${json.RESULT.CODE} ${json.RESULT.MESSAGE ?? ''}`);
    const lastDay = all.at(-1)?.date;
    if (!monthly && lastDay && lastDay < date) {
      const live = await liveClose(key, date);
      if (live && live.date > lastDay) all.push(live);
    }
    const points = key === 'base' ? all : all.slice(-(monthly ? MONTHLY_POINTS : DAILY_POINTS));
    return points.length >= 2 ? { key, points } : null;
  } catch (e) {
    console.warn('[markets] 이슈 지표 받기 실패', key, String((e as Error)?.message ?? e).slice(0, 120));
    return null;
  }
}

/** 브리핑 날짜(date, KST)까지의 지표들. 키가 없으면 빈 배열, 실패한 지표는 빠진다 */
export async function insightMarkets(keys: MarketKey[], date: string): Promise<InsightMarket[]> {
  const apiKey = process.env.ECOS_API_KEY?.trim();
  if (!apiKey || !keys.length) return [];
  const list = await Promise.all(
    keys.map((key) => {
      const id = `${key}|${date}`;
      const hit = cache.get(id);
      if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
      const value = fetchSeries(key, date, apiKey);
      cache.set(id, { at: Date.now(), value });
      void value.then((m) => {
        if (!m) cache.delete(id);
      });
      return value;
    }),
  );
  return list.filter((m): m is InsightMarket => !!m);
}

/** 연준·한국은행이 가장 최근에 기준금리를 바꾼 방향(core/rate-way, 여섯 시간 다시 쓴다). 키가 없거나 못 받으면 빈 것 */
export const ratesNow = (date: string): Promise<RateNow> =>
  fetchRateNow({ fredKey: process.env.FRED_API_KEY?.trim(), ecosKey: process.env.ECOS_API_KEY?.trim(), today: date });
