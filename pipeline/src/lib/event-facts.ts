import {
  FRED_RELEASE, indicatorOf, KR_TRADE_SEED, krGdpLast, krLast, monthBefore, pastReleases, reactionOf, reportedMonth, splitFor,
  type EventFacts, type EventLast, type Indicator,
} from '@maengo/core/event-facts';
import { printsOf, recordsOf, sideOf, splitMode, type PathRecords, type SectorSpot, type SidedRelease } from '@maengo/core/event-record';
import { fetchFredSeries, fetchFredVintages, fredLast, prevAsOf, rateMove, type FredGet, type FredObs } from '@maengo/core/expect-prev';
import { addDays } from '@maengo/core/kst';
import { dayMoves, hasPast, marketDays, pastDays, type DayMove, type PastKind } from '@maengo/core/market-days';
import { parseEcos, type MarketPoint } from '@maengo/core/markets';
import type { Outlook } from '@maengo/core/outlook';
import { db } from './db';
import { env } from './env';
import { krxContext } from './krx-index';

// 일정마다 붙이는 확인된 사실을 통계에서 받는다(2026-12-27, 규칙·셈은 core/event-facts): 직전 값(ECOS·FRED), 지난 발표 뒤 코스피(ECOS 3년 치), 갈래의 기준 숫자.
// 하나라도 못 받으면 그 칸만 비운다(일정은 그대로 만든다). 한 번 만들 때 같은 시리즈는 한 번만 받는다.

const TIMEOUT_MS = 8_000;
const ymd = (d: string) => d.replaceAll('-', '');
const quarterOf = (d: string) => `${d.slice(0, 4)}Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}`;
const quiet = async <T>(what: string, job: Promise<T>): Promise<T | undefined> => {
  try {
    return await job;
  } catch (e) {
    // 주소에 키가 들어 있어 메시지만 남긴다
    console.warn('[event-facts] 받기 실패', what, String((e as Error)?.message ?? e).slice(0, 100));
    return undefined;
  }
};

async function ecos(stat: string, cycle: 'D' | 'M' | 'Q', from: string, to: string, items: string): Promise<MarketPoint[]> {
  if (!env.ecosKey) return [];
  const res = await fetch(`https://ecos.bok.or.kr/api/StatisticSearch/${encodeURIComponent(env.ecosKey)}/json/kr/1/1000/${stat}/${cycle}/${from}/${to}/${items}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseEcos(await res.json());
}

/** 미국 지표의 지난 발표일(FRED 발표 기록, 최근 26번) */
async function fredReleases(id: number, before: string): Promise<string[]> {
  if (!env.fredKey) return [];
  const url =
    `https://api.stlouisfed.org/fred/release/dates?release_id=${id}&api_key=${encodeURIComponent(env.fredKey)}&file_type=json` +
    `&realtime_start=${addDays(before, -900)}&realtime_end=${addDays(before, -1)}&sort_order=desc&limit=30`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { release_dates?: { date?: string }[] };
  return (json.release_dates ?? []).map((r) => String(r.date ?? '')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
}

/** 지난 일정에 저장한 수출 결과에서 증가율('전년 대비 12.3% 증가'). month는 'YYYY-MM' */
async function tradeResult(month: string): Promise<string | undefined> {
  const day = `${addDays(`${month}-28`, 7).slice(0, 7)}-01`;
  const { data, error } = await db.from('report_outlooks').select('data').gte('start_date', addDays(day, -6)).lte('start_date', day);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    const o = row.data as Outlook | null;
    const k = (o?.events ?? []).findIndex((e) => e.date === day && indicatorOf(e.title) === 'kr_trade');
    const r = o?.results?.[String(k)];
    const m = r && /(\d+(?:\.\d+)?)\s?%\s?(증가|늘|감소|줄)/.exec([r.actual, r.short, r.headline].filter(Boolean).join(' '));
    if (m) return `${m[1]}% ${/증가|늘/.test(m[2]!) ? '증가' : '감소'}`;
  }
  return undefined;
}

/** 지난 발표를 갈래로 가를 때 보는 미국 시리즈(직전 값 칸과 같은 기준, core/expect-prev) */
const US_SERIES: Partial<Record<Indicator, { id: string; metric: 'yoy' | 'mom' | 'diff' }>> = {
  us_cpi: { id: 'CPIAUCNS', metric: 'yoy' },
  us_pce: { id: 'PCEPI', metric: 'yoy' },
  us_gdp_pce: { id: 'PCEPI', metric: 'yoy' },
  us_ppi: { id: 'PPIFIS', metric: 'mom' },
  us_retail: { id: 'RSAFS', metric: 'mom' },
  us_jobs: { id: 'PAYEMS', metric: 'diff' },
};

export interface FactsTarget {
  date: string;
  /** 후보 글이나 일정 제목(첫 쉼표 앞 이름으로 지표를 안다) */
  title: string;
  expect?: string;
}

/**
 * 일정들의 사실. before(그 주 월요일) 앞의 코스피만 쓰고, 직전 값은 일정 하루 전까지 알려진 것만 읽어 결과가 새지 않는다.
 * dayPast는 그 주에 배당락·마지막 거래일·새해 첫 장·동시 만기가 있으면 지난 세 번 그날 코스피
 */
export async function eventFacts(targets: readonly FactsTarget[], start: string, today: string): Promise<{ facts: (EventFacts | undefined)[]; dayPast?: Partial<Record<PastKind, DayMove[]>>; /** 업종 위치와 며칠 마감 기준인지 */ sectors?: { asOf: string; list: SectorSpot[] } }> {
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, make: () => Promise<T>): Promise<T | undefined> => {
    if (!memo.has(key)) memo.set(key, quiet(key, make()));
    return memo.get(key) as Promise<T | undefined>;
  };
  const kospi = () => once('코스피', () => ecos('802Y001', 'D', ymd(addDays(start, -1130)), ymd(addDays(start, -1)), '0001000')).then((p) => dayMoves(p ?? []));
  const monthly = (stat: string, item: string) => once(`ECOS ${stat}`, () => ecos(stat, 'M', ymd(addDays(start, -1600)).slice(0, 6), ymd(addDays(start, 6)).slice(0, 6), item)).then((p) => p ?? []);

  const lastOf = async (k: Indicator, date: string): Promise<EventLast[] | undefined> => {
    const get: FredGet = async (id) => {
      if (!env.fredKey) return [];
      const asOf = prevAsOf(date, today);
      return (await once(`FRED ${id} ${asOf}`, () => fetchFredSeries(env.fredKey, id, asOf))) ?? [];
    };
    const one = (l: EventLast | undefined) => (l ? [l] : undefined);
    switch (k) {
      case 'us_cpi':
        return one(await fredLast('cpi', get));
      case 'us_ppi':
        return one(await fredLast('ppi', get));
      case 'us_retail':
        return one(await fredLast('retail', get));
      case 'us_jobs':
        return one(await fredLast('jobs', get));
      case 'us_gdp':
        return one(await fredLast('gdp', get));
      case 'us_pce':
        return one(await fredLast('pce', get));
      case 'us_gdp_pce': {
        const [gdp, pce] = await Promise.all([fredLast('gdp', get), fredLast('pce', get)]);
        const both = [...(gdp ? [{ name: '성장률', ...gdp }] : []), ...(pce ? [{ name: '물가', ...pce }] : [])];
        return both.length ? both : undefined;
      }
      case 'fomc':
      case 'minutes': {
        const now = await fredLast('fomc', get);
        return now ? [{ name: '지금 금리', value: now.value }] : undefined;
      }
      case 'bok': {
        const p = await once(`기준금리 ${date}`, () => ecos('722Y001', 'D', ymd(addDays(date, -30)), ymd(addDays(date, -1)), '0101000'));
        const v = p?.at(-1)?.value;
        return v === undefined ? undefined : [{ name: '지금 금리', value: `${v.toFixed(2)}%` }];
      }
      case 'kr_cpi':
        return one(krLast(k, date, await monthly('901Y009', '0')));
      case 'kr_gdp':
        return one(krGdpLast(date, (await once('ECOS 성장률', () => ecos('200Y102', 'Q', quarterOf(addDays(date, -400)), quarterOf(addDays(date, -1)), '10111'))) ?? []));
      case 'kr_activity':
        return one(krLast(k, date, await monthly('901Y033', 'A00/2')));
      case 'kr_trade': {
        const want = monthBefore(reportedMonth(k, date));
        const stat = krLast(k, date, await monthly('901Y118', 'T002'));
        const said = stat ? undefined : ((await once(`수출 결과 ${want}`, () => tradeResult(want))) ?? KR_TRADE_SEED[want]);
        return one(stat ?? (said ? { value: said, basis: '전년 대비', period: `${Number(want.slice(5, 7))}월` } : undefined));
      }
      default:
        return undefined;
    }
  };

  const krx = () => once('업종 지수', () => krxContext(start)).then((x) => x ?? { semi: [], spots: [] });

  /** 결과가 같은 쪽으로 나왔던 지난 발표들. 갈래 기준(split)과 같은 셈으로 가른다 */
  const recordsFor = async (k: Indicator, split: [string, string] | undefined, last: readonly EventLast[] | undefined, moves: readonly DayMove[]): Promise<PathRecords | undefined> => {
    const mode = splitMode(k, split, last);
    if (!mode) return undefined;
    const from = addDays(start, -1130);
    const yesterday = addDays(start < today ? start : today, -1);
    let list: SidedRelease[] = [];
    let after = false;
    const us = US_SERIES[k];
    if (mode === 'rate') {
      if (!env.fredKey) return undefined;
      const obs = (await once('FRED 2년 금리', () => fetchFredSeries(env.fredKey, 'DGS2', yesterday, 900))) ?? [];
      const past = pastReleases(k, start);
      after = past.after;
      list = past.dates.flatMap((on) => {
        const at = obs.findIndex((o) => o.date === on);
        const prev = obs[at + 1];
        return at >= 0 && prev ? [{ on, side: sideOf('sign', Math.round((obs[at]!.value - prev.value) * 100), 0) }] : [];
      });
    } else if (us) {
      if (!env.fredKey) return undefined;
      const rows = (await once(`FRED 기록 ${us.id}`, () => fetchFredVintages(env.fredKey, us.id, { from, to: yesterday, since: addDays(from, -460) }))) ?? [];
      after = true;
      list = printsOf(rows, us.metric).map((p) => ({ on: p.on, side: sideOf(mode, p.value, p.prev) }));
    } else if (k === 'kr_trade' || k === 'kr_cpi' || k === 'kr_activity') {
      const points = await (k === 'kr_trade' ? monthly('901Y118', 'T002') : k === 'kr_cpi' ? monthly('901Y009', '0') : monthly('901Y033', 'A00/2'));
      const rate = (ym: string) => {
        const base = k === 'kr_activity' ? monthBefore(ym) : `${Number(ym.slice(0, 4)) - 1}${ym.slice(4)}`;
        const [a, b] = [ym, base].map((m) => points.find((p) => p.date === m)?.value);
        return a && b ? Math.round((a / b - 1) * 1000) / 10 : undefined;
      };
      const dates = k === 'kr_trade' ? Array.from({ length: 37 }, (_, i) => new Date(Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 10)).filter((d) => d < start && d > from).sort() : pastReleases(k, start).dates;
      list = dates.flatMap((on) => {
        const ym = reportedMonth(k, on);
        const [value, prev] = [rate(ym), rate(monthBefore(ym))];
        return value === undefined || prev === undefined ? [] : [{ on, side: sideOf(mode, value, prev) }];
      });
    }
    return list.length ? recordsOf(list, after, moves, (await krx()).semi, start) : undefined;
  };

  const facts = await Promise.all(
    targets.map(async (t): Promise<EventFacts | undefined> => {
      const k = indicatorOf(t.title);
      if (!k) return undefined;
      const [last, moves, us, rates] = await Promise.all([
        lastOf(k, t.date),
        kospi(),
        FRED_RELEASE[k] ? once(`FRED 발표일 ${FRED_RELEASE[k]}`, () => fredReleases(FRED_RELEASE[k]!, start)) : undefined,
        // 최근에 올렸는지 내렸는지(의사록 갈래). 회의가 여섯 주에 한 번이라 두 해 치 일별 값
        k === 'minutes' && env.fredKey ? once('FRED 정책금리', () => fetchFredSeries(env.fredKey, 'DFEDTARU', prevAsOf(t.date, today), 700)) : undefined,
      ]);
      const split = splitFor(k, last, { date: t.date, expect: t.expect, rateMove: rateMove((rates ?? []) as readonly FredObs[]) });
      const reaction = reactionOf(pastReleases(k, start, us ?? []), moves, start);
      const records = await recordsFor(k, split, last, moves);
      return last || split || reaction ? { ...(last ? { last } : {}), ...(split ? { split } : {}), ...(reaction ? { reaction } : {}), ...(records ? { records } : {}) } : undefined;
    }),
  );

  const kinds = [...new Set(marketDays(start).map((d) => d.kind))].filter(hasPast);
  const dayPast: Partial<Record<PastKind, DayMove[]>> = {};
  if (kinds.length) {
    const moves = await kospi();
    for (const kind of kinds) {
      const days = pastDays(kind, moves, start);
      if (days.length) dayPast[kind] = days;
    }
  }
  const { spots, asOf } = await krx();
  return { facts, ...(Object.keys(dayPast).length ? { dayPast } : {}), ...(spots.length && asOf ? { sectors: { asOf, list: spots } } : {}) };
}
