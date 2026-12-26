import 'server-only';
import { addDays, kstDate } from '@maengo/core/kst';
import { bigDays, chartGeo, headText, MARKET_KEYS, moveText, noteFor, signOf, valueText, whenText, type BigDay, type ChartGeo, type MarketKey, type MarketNote } from '../market-board';
import type { DailyClose, Quote } from '../market-tape';
import { db } from './db';
import { marketCloses, marketQuote } from './market-tape';
import { articleToken } from './share-token';

// 증시 화면(/market, /market/[key])이 읽는 값. 숫자는 네이버(10분 캐시), 까닭은 market_notes.
// 네이버가 막히면 마지막으로 적어 둔 마감 값(market_notes.value)으로 보인다(화면이 비지 않게).
// Free에게는 지난 날 까닭을 보내지 않는다(bigDays locked)

/** 그래프에 보이는 거래일 수(약 한 달) */
const CHART_DAYS = 22;
const KEEP_DAYS = 14;

export interface MarketRow {
  key: MarketKey;
  value: string;
  move: string;
  sign: number;
  when: string;
  why: string;
}

export interface MarketFocus extends MarketRow {
  head: string;
  chart: ChartGeo | null;
  big: BigDay[];
}

export interface MarketArticle {
  title: string;
  outlet: string;
  at: string;
  url: string;
  token?: string;
}

async function readNotes(keys?: readonly MarketKey[]): Promise<MarketNote[]> {
  let q = db.from('market_notes').select('day,key,value,pct,change,why,tag,sources').gte('day', addDays(kstDate(), -KEEP_DAYS));
  if (keys) q = q.in('key', [...keys]);
  const { data, error } = await q;
  if (error) console.warn('[market-board] 까닭 읽기 실패', error.message);
  return ((data ?? []) as MarketNote[]).map((n) => ({ ...n, value: Number(n.value), pct: Number(n.pct), change: n.change == null ? null : Number(n.change) }));
}

/** 네이버 값, 없으면 적어 둔 마지막 마감 값 */
function quoteOr(q: Quote | null, notes: readonly MarketNote[], key: MarketKey): Quote | null {
  if (q) return q;
  const last = notes.filter((n) => n.key === key).sort((a, b) => b.day.localeCompare(a.day))[0];
  return last ? { value: last.value, pct: last.pct, change: last.change, day: last.day, time: '', closed: true } : null;
}

function rowOf(key: MarketKey, q: Quote, notes: readonly MarketNote[]): MarketRow {
  return { key, value: valueText(key, q.value), move: moveText(key, q), sign: signOf(q), when: whenText(key, q), why: noteFor(notes, key, q)?.why ?? '' };
}

function focusOf(key: MarketKey, q: Quote, notes: readonly MarketNote[], closes: readonly DailyClose[], premium: boolean, n: number): MarketFocus {
  const row = rowOf(key, q, notes);
  const big = bigDays(notes, key, q.day, premium, n);
  // 오늘 값이 기록에 아직 없으면(장중·마감 직후) 이어 붙인다
  const line = closes.length ? [...closes.filter((c) => c.day < q.day), { day: q.day, close: q.value }].slice(-CHART_DAYS) : [];
  return { ...row, head: headText(key, q, row.why), big, chart: chartGeo(line, big) };
}

/** 증시 화면: 코스피 머리(그래프·크게 움직인 날)와 나머지 시장 줄 */
export async function marketBoard(premium: boolean): Promise<{ focus: MarketFocus | null; rows: Partial<Record<MarketKey, MarketRow>> }> {
  const [quotes, closes, notes] = await Promise.all([Promise.all(MARKET_KEYS.map(marketQuote)), marketCloses('kospi'), readNotes()]);
  const rows: Partial<Record<MarketKey, MarketRow>> = {};
  let focus: MarketFocus | null = null;
  MARKET_KEYS.forEach((key, i) => {
    const q = quoteOr(quotes[i]!, notes, key);
    if (!q) return;
    if (key === 'kospi') focus = focusOf(key, q, notes, closes, premium, 4);
    else rows[key] = rowOf(key, q, notes);
  });
  return { focus, rows };
}

/** 시장 하나: 그래프, 크게 움직인 날, 오늘 까닭의 근거 기사 */
export async function marketDetail(key: MarketKey, premium: boolean): Promise<{ focus: MarketFocus; articles: MarketArticle[] } | null> {
  const [quote, closes, notes] = await Promise.all([marketQuote(key), marketCloses(key), readNotes([key])]);
  const q = quoteOr(quote, notes, key);
  if (!q) return null;
  const sources = noteFor(notes, key, q)?.sources ?? [];
  // 맹고 요약이 있는 소식은 글 화면으로, 없으면 언론사 원문으로
  const ids = sources.map((s) => s.id).filter(Boolean);
  const { data } = ids.length ? await db.from('summaries').select('cluster_id').eq('tier', 'basic').in('cluster_id', ids) : { data: [] };
  const ours = new Set(((data ?? []) as { cluster_id: number }[]).map((r) => Number(r.cluster_id)));
  const used = new Set<number>();
  const articles = sources
    .filter((s) => !s.id || (used.has(s.id) ? false : (used.add(s.id), true)))
    .map((s) => ({ title: s.title, outlet: s.outlet, at: s.at, url: s.url, ...(ours.has(s.id) ? { token: articleToken(s.id) } : {}) }));
  return { focus: focusOf(key, q, notes, closes, premium, 6), articles };
}
