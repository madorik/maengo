import 'server-only';
import { addDays, kstDate } from '@maengo/core/kst';
import { bigDays, chartGeo, headText, latestNote, MARKET_KEYS, moveText, noteFor, signOf, titleKey, valueText, whenText, type BigDay, type ChartGeo, type MarketKey, type MarketNote, type NoteSource } from '../market-board';
import { tidyDetail, type MarketDetail } from '../market-review';
import type { DailyClose, Quote } from '../market-tape';
import { db } from './db';
import { marketCloses, marketQuote, officialCloses } from './market-tape';
import { articleToken } from './share-token';

// 증시 화면(/market, /market/[key])이 읽는 값. 숫자는 네이버(10분 캐시), 까닭은 market_notes.
// 네이버가 막히면 적어 둔 마감 값(market_notes.value)과 공식 종가(금융위원회, 코스피·코스닥만) 가운데 새것으로 보인다(화면이 비지 않게).
// Free에게는 지난 날 까닭·기사와 모든 날의 분석을 보내지 않는다(locked). 마지막 날의 까닭 한 줄과 기사는 모두에게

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
  /** 공식 종가를 썼을 때만 적는 출처 */
  source?: string;
}

const OFFICIAL_SOURCE = '자료: 금융위원회 지수시세정보(공공데이터포털)';

export interface MarketArticle {
  title: string;
  outlet: string;
  at: string;
  url: string;
  token?: string;
}

/** 하루의 '왜 그랬나': 까닭 한 줄, 기사로 쓴 분석, 읽은 기사 */
export interface MarketWhy {
  day: string;
  value: string;
  move: string;
  sign: number;
  why: string;
  detail: MarketDetail | null;
  /** 분석이 있는데 Premium이 아니라 보내지 않았다 */
  locked: boolean;
  articles: MarketArticle[];
}

const COLUMNS = 'day,key,value,pct,change,why,tag';

async function readNotes(key?: MarketKey): Promise<MarketNote[]> {
  let q = db.from('market_notes').select(key ? `${COLUMNS},sources,detail` : COLUMNS).gte('day', addDays(kstDate(), -KEEP_DAYS));
  if (key) q = q.eq('key', key);
  const { data, error } = await q;
  if (error) console.warn('[market-board] 까닭 읽기 실패', error.message);
  return ((data ?? []) as unknown as MarketNote[]).map((n) => ({ ...n, value: Number(n.value), pct: Number(n.pct), change: n.change == null ? null : Number(n.change) }));
}

/** 네이버 값, 없으면 적어 둔 마감 값과 공식 종가 가운데 새것. 유가는 장이 닫힌 동안 등락이 안 와서 적어 둔 것으로 채운다 */
function quoteOr(q: Quote | null, notes: readonly MarketNote[], key: MarketKey, backup: readonly DailyClose[] = []): Quote | null {
  const last = notes.filter((n) => n.key === key).sort((a, b) => b.day.localeCompare(a.day))[0];
  // 그날 원/달러는 까닭과 같은 오후 3시 30분 마감 값으로(은행 고시는 마감 뒤에도 움직여 '하락' 까닭 옆에 다른 숫자가 섰다). 날이 바뀌면 지금 값
  if (q && key === 'usdkrw' && last?.day === q.day && last.change != null) return { value: last.value, pct: last.pct, change: last.change, day: last.day, time: '15:30', closed: true };
  if (q) return q.change == null && last?.change != null && last.value === q.value ? { ...q, pct: last.pct, change: last.change } : q;
  const [prev, now] = backup.slice(-2);
  if (prev && now && (!last || now.day > last.day)) {
    const change = now.close - prev.close;
    return { value: now.close, change, pct: Math.round((change / prev.close) * 10_000) / 100, day: now.day, time: '', closed: true };
  }
  return last ? { value: last.value, pct: last.pct, change: last.change, day: last.day, time: '', closed: true } : null;
}

/** 네이버에서 지금 값이나 일별 종가를 못 받은 코스피·코스닥만 공식 종가를 받는다 */
const backupOf = async (key: MarketKey, missing: boolean) => (missing ? officialCloses(key) : []);

function rowOf(key: MarketKey, q: Quote, notes: readonly MarketNote[]): MarketRow {
  return { key, value: valueText(key, q.value), move: moveText(key, q), sign: signOf(q), when: whenText(key, q), why: noteFor(notes, key, q)?.why ?? '' };
}

function focusOf(key: MarketKey, q: Quote, notes: readonly MarketNote[], closes: readonly DailyClose[], premium: boolean, n: number, source?: string): MarketFocus {
  const row = rowOf(key, q, notes);
  const big = bigDays(notes, key, latestNote(notes, key, q.day)?.day ?? q.day, premium, n);
  // 오늘 값이 기록에 아직 없으면(장중·마감 직후) 이어 붙인다
  const line = closes.length ? [...closes.filter((c) => c.day < q.day), { day: q.day, close: q.value }].slice(-CHART_DAYS) : [];
  return { ...row, head: headText(key, q, row.why), big, chart: chartGeo(line, big), ...(source ? { source } : {}) };
}

/** 증시 화면: 코스피 머리(그래프·크게 움직인 날)와 나머지 시장 줄 */
export async function marketBoard(premium: boolean): Promise<{ focus: MarketFocus | null; rows: Partial<Record<MarketKey, MarketRow>> }> {
  const [quotes, closes, notes] = await Promise.all([Promise.all(MARKET_KEYS.map(marketQuote)), marketCloses('kospi'), readNotes()]);
  const rows: Partial<Record<MarketKey, MarketRow>> = {};
  let focus: MarketFocus | null = null;
  const backups = await Promise.all(MARKET_KEYS.map((key, i) => backupOf(key, !quotes[i] || (key === 'kospi' && !closes.length))));
  const source = backups.some((b) => b.length) ? OFFICIAL_SOURCE : undefined;
  MARKET_KEYS.forEach((key, i) => {
    const q = quoteOr(quotes[i]!, notes, key, backups[i]);
    if (!q) return;
    if (key === 'kospi') focus = focusOf(key, q, notes, closes.length ? closes : backups[i]!, premium, 4, source);
    else rows[key] = rowOf(key, q, notes);
  });
  return { focus, rows };
}

/** 맹고 요약이 있는 소식은 글 화면으로, 없으면 언론사 원문으로 */
async function articlesOf(sources: readonly NoteSource[]): Promise<MarketArticle[]> {
  const ids = sources.map((s) => s.id).filter(Boolean);
  const { data } = ids.length ? await db.from('summaries').select('cluster_id').eq('tier', 'basic').in('cluster_id', ids) : { data: [] };
  const ours = new Set(((data ?? []) as { cluster_id: number }[]).map((r) => Number(r.cluster_id)));
  const used = new Set<number | string>();
  const once = (k: number | string) => !used.has(k) && !!used.add(k);
  return sources
    .filter((s) => once(titleKey(s.title)) && (!s.id || once(s.id)))
    .map((s) => ({ title: s.title, outlet: s.outlet, at: s.at, url: s.url, ...(ours.has(s.id) ? { token: articleToken(s.id) } : {}) }));
}

async function whyOf(n: MarketNote, premium: boolean, open: boolean): Promise<MarketWhy> {
  const base = { day: n.day, value: valueText(n.key, n.value), move: moveText(n.key, n), sign: signOf(n) };
  if (!premium && !open) return { ...base, why: '', detail: null, locked: true, articles: [] };
  return { ...base, why: n.why, detail: premium && n.detail ? tidyDetail(n.detail) : null, locked: !premium && !!n.detail, articles: await articlesOf(n.sources) };
}

/** 시장 하나: 그래프, 마지막 날의 까닭·분석·기사, 크게 움직인 날 */
export async function marketDetail(key: MarketKey, premium: boolean): Promise<{ focus: MarketFocus; why: MarketWhy | null } | null> {
  const [quote, closes, notes] = await Promise.all([marketQuote(key), marketCloses(key), readNotes(key)]);
  const backup = await backupOf(key, !quote || !closes.length);
  const q = quoteOr(quote, notes, key, backup);
  if (!q) return null;
  const last = latestNote(notes, key, q.day);
  return { focus: focusOf(key, q, notes, closes.length ? closes : backup, premium, 6, backup.length ? OFFICIAL_SOURCE : undefined), why: last && (await whyOf(last, premium, true)) };
}

/** 지난 하루. 까닭이 적힌 날이 아니면 null */
export async function marketDay(key: MarketKey, day: string, premium: boolean): Promise<MarketWhy | null> {
  const notes = await readNotes(key);
  const n = notes.find((x) => x.day === day && x.why);
  return n ? whyOf(n, premium, latestNote(notes, key, '9999-12-31')?.day === day) : null;
}
