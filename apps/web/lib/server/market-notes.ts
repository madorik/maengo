import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { addDays, kstDate } from '@maengo/core/kst';
import { cleanTag, cleanWhy, isIndex, MARKET_NAME, moveText, NOTE_KEYS, signOf, streakText, TAG_MAX, valueText, WHY_MAX, type MarketKey, type MarketNote, type NoteSource } from '../market-board';
import { pctText, type DailyClose, type Quote } from '../market-tape';
import { db } from './db';
import { marketCloses, marketQuote } from './market-tape';
import { openAiKey, openaiJson } from './openai';

// 증시 화면의 '왜 움직였나' 한 줄(2026-12-26 사용자 시안 1안). 하루 두 번, 공통 브리핑을 만든 뒤 한 번씩(briefing-insight commonInsight):
// 퇴근길엔 코스피·코스닥·원/달러, 출근길엔 뉴욕 지수·미국 10년 금리·유가. 그 장이 열린 동안과 마감 뒤에 나온 기사 제목만 근거로 준다(본문·회원 정보 없음).
// AI는 까닭 한 줄과 근거 제목 번호만 고르고, 숫자·방향·연속 일수는 서버가 계산해 견준다(lib/market-board cleanWhy). 어긋나면 까닭 없이 숫자만 남긴다.
// 표 market_notes(마이그레이션 20261226230000)는 14일만 둔다(소식 보관과 같게)

const KEEP_DAYS = 14;
const TITLES_MAX = 70;
const SOURCES_MAX = 3;

type Slot = keyof typeof NOTE_KEYS;

/** 그 장 기사 제목 고르기(PostgREST 정규식, 대소문자 무시) */
export const TITLE_MATCH: Record<Slot, string> = {
  pm: '(코스피|코스닥|국내\\s?증시|환율|원.달러|외국인.*(매수|매도)|기관.*매수)',
  am: '(뉴욕\\s?증시|미\\s?증시|미국\\s?증시|美\\s?증시|나스닥|다우|S&P\\s?500|국채\\s?금리|10년물|국제유가|유가|WTI|반도체주)',
};
/** 오늘 까닭이 아닌 글: 전망·상품 소개·숫자만 적은 시세 줄 */
const TITLE_SKIP = /(전망|주간|내년|목표주가|추천|ETF|상장|비트코인|팟캐스트|\[코스피\]|\[코스닥\]|\[외환\])/;

const SCHEMA = {
  type: 'object',
  properties: {
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: { type: 'string' }, refs: { type: 'array', items: { type: 'integer' } }, why: { type: 'string' }, tag: { type: 'string' } },
        required: ['key', 'refs', 'why', 'tag'],
      },
    },
  },
  required: ['notes'],
} as const;

const SYSTEM = `너는 경제 뉴스 앱의 시장 기록 담당이다. 시장마다 그날 왜 그렇게 움직였는지를 기사 제목에서 찾아 한 줄로 적는다.
규칙:
- why: ${WHY_MAX}자 안. '까닭+에 + 방향' 꼴의 개조식. 예) 미중 무역휴전 연장에 이틀째 상승 / 반도체 수출통제법 통과에 급락 / 기관 1조 원대 매수에 반등
- 까닭은 [기사 제목]에 그 시장의 까닭으로 나온 것만. 두 사건을 새로 잇지 않는다. 제목에서 까닭을 찾을 수 없으면 why를 빈 글로 둔다. 짐작하지 않는다.
- 시장 이름과 등락률은 화면에 따로 나오니 why에 쓰지 않는다. '산타랠리'·'5200선 회복'처럼 까닭이 아니라 결과를 말하는 것은 까닭이 아니다.
- 방향은 [시장 숫자]와 같아야 한다. 연속 일수는 [시장 숫자]에 적힌 것만 쓴다. 숫자는 제목에 있는 그대로.
- 앞날 이야기(전망·예상·가능성)와 사라·팔라는 말은 쓰지 않는다. 문장 끝에 마침표·'요'·'다'를 쓰지 않는다.
- 한자·영어 약자는 쉬운 한글로(美→미국). 제목의 말투를 옮기지 말고 담담하게.
- tag: 그 까닭의 이름, ${TAG_MAX}자 안의 명사(예: 수출통제법, 무역휴전, 기관 매수). 근거 제목에 있는 낱말로. 없으면 빈 글.
- refs: 그 까닭을 말한 제목 번호 2~${SOURCES_MAX}개(서로 다른 기사, 하나뿐이면 하나). 가장 잘 말해 주는 것부터.
- 같은 까닭이라도 시장마다 제목에 근거가 있을 때만 쓴다(예: 다우 까닭을 나스닥에 옮기지 않는다. 다만 '뉴욕증시'로 묶어 말한 까닭은 다우·S&P500·나스닥에 모두 쓸 수 있다).`;

export interface NoteValue {
  key: MarketKey;
  value: number;
  pct: number;
  change: number | null;
  /** '이틀째' 또는 빈 글 */
  streak: string;
}

export interface TitleRow {
  id: number;
  title: string;
  canonical_url: string;
  published_at: string;
  cluster_id: number | null;
  sources: { name: string; custom: boolean } | null;
}

/** 그 장 기사가 나온 때(한국 시각) */
export const titleWindow = (slot: Slot, day: string): [string, string] =>
  slot === 'pm' ? [`${day}T08:30:00+09:00`, `${day}T18:30:00+09:00`] : [`${day}T22:00:00+09:00`, `${addDays(day, 1)}T11:00:00+09:00`];

async function titlesOf(slot: Slot, day: string): Promise<TitleRow[]> {
  const [from, to] = titleWindow(slot, day);
  const { data, error } = await db
    .from('items')
    .select('id,title,canonical_url,published_at,cluster_id,sources!inner(name,custom)')
    .eq('kind', 'article')
    .eq('sources.custom', false)
    .gte('published_at', from)
    .lte('published_at', to)
    .filter('title', 'imatch', TITLE_MATCH[slot])
    .order('published_at', { ascending: false })
    .limit(400);
  if (error) throw new Error(`기사 제목 읽기 실패 ${error.message}`);
  return rankTitles((data ?? []) as unknown as TitleRow[]);
}

/** 여러 언론사가 다룬 소식부터, 같은 제목은 하나만 */
export function rankTitles(list: readonly TitleRow[]): TitleRow[] {
  const rows = list.filter((r) => !TITLE_SKIP.test(r.title));
  const size = new Map<number, number>();
  for (const r of rows) if (r.cluster_id) size.set(r.cluster_id, (size.get(r.cluster_id) ?? 0) + 1);
  const seen = new Set<string>();
  return rows
    .map((r) => ({ r, n: r.cluster_id ? size.get(r.cluster_id)! : 1 }))
    .sort((a, b) => b.n - a.n)
    .filter(({ r }) => {
      const k = r.title.replace(/[^가-힣a-z0-9]/gi, '');
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .slice(0, TITLES_MAX)
    .map((x) => x.r);
}

/** 까닭을 적는다(DB에 쓰지 않는다. 지난 날을 채우는 scripts/market-notes-fill.ts도 부른다) */
export async function draftMarketNotes(slot: Slot, day: string, values: readonly NoteValue[], given?: TitleRow[], ask = openaiJson): Promise<MarketNote[]> {
  const plain = values.map((v) => ({ day, key: v.key, value: v.value, pct: v.pct, change: v.change, why: '', tag: '', sources: [] as NoteSource[] }));
  const apiKey = openAiKey();
  if (!apiKey) return plain;
  const rows = given ?? (await titlesOf(slot, day));
  if (!rows.length) return plain;
  const numbers = values.map((v) => {
    const s = signOf(v);
    const move = isIndex(v.key) ? pctText(v.pct) : moveText(v.key, v);
    return `${v.key} ${MARKET_NAME[v.key]}: ${valueText(v.key, v.value)}${move ? `, 전일보다 ${move}` : ''}${s ? ` (${v.streak ? `${v.streak} ` : ''}${s > 0 ? '상승' : '하락'})` : ''}`;
  });
  const user = `[시장 숫자] ${day} 마감\n${numbers.join('\n')}\n\n[기사 제목]\n${rows.map((r, i) => `${i + 1}. ${r.title}`).join('\n')}\n\n위 시장 ${values.length}개를 모두, key를 그대로 써서 적어라.`;
  const out = await ask<{ notes?: { key?: string; refs?: number[]; why?: string; tag?: string }[] }>({
    apiKey,
    model: OPENAI_MODELS.insight,
    kind: 'market_notes',
    system: SYSTEM,
    user,
    schema: SCHEMA,
    name: 'market_notes',
    timeoutMs: 45_000,
    effort: 'medium',
  });
  return plain.map((p) => {
    const raw = out.notes?.find((n) => n.key === p.key);
    const refs = [...new Set(raw?.refs ?? [])].map((n) => rows[n - 1]).filter((r): r is TitleRow => !!r).slice(0, SOURCES_MAX);
    if (!raw || !refs.length) return p;
    const source = `${refs.map((r) => r.title).join(' ')}`;
    const why = cleanWhy(raw.why, p.key === 'wti' && p.change == null ? null : signOf(p), values.find((v) => v.key === p.key)!.streak, source);
    if (!why) {
      if (raw.why) console.info('[market-notes] 까닭 거름', p.key, raw.why);
      return p;
    }
    return { ...p, why, tag: cleanTag(raw.tag, source), sources: refs.map((r) => ({ id: r.cluster_id ?? 0, title: r.title, url: r.canonical_url, outlet: r.sources?.name ?? '', at: r.published_at })) };
  });
}

/** 그날 종가 기록에서 값·등락·연속 일수(지난 날을 채울 때) */
export function valueOn(key: MarketKey, closes: readonly DailyClose[], day: string): NoteValue | null {
  const i = closes.findIndex((c) => c.day === day);
  if (i < 1) return null;
  const value = closes[i]!.close;
  const change = value - closes[i - 1]!.close;
  return { key, value, change, pct: Math.round((change / closes[i - 1]!.close) * 10_000) / 100, streak: streakText(closes, day) };
}

/** 브리핑을 만든 뒤 한 번: 그 장이 새로 끝났으면 까닭을 적는다. 이미 적었거나 장이 쉬었으면 아무것도 하지 않는다. 실패해도 화면은 숫자만으로 나온다 */
export async function writeMarketNotes(slot: Slot): Promise<void> {
  try {
    const keys = NOTE_KEYS[slot];
    const quotes = await Promise.all(keys.map(async (key) => ({ key, q: await marketQuote(key) })));
    const closed = quotes.filter((x): x is { key: (typeof keys)[number]; q: Quote } => !!x.q && isIndex(x.key) && x.q.closed);
    const day = closed.map((x) => x.q.day).sort().at(-1);
    const today = kstDate();
    // 국내는 오늘 끝난 장, 뉴욕은 어젯밤 끝난 장(현지 날짜로 어제)만
    if (!day || day !== (slot === 'pm' ? today : addDays(today, -1))) return;
    const { data: had, error: readError } = await db.from('market_notes').select('key').eq('day', day).in('key', [...keys]);
    if (readError) throw new Error(readError.message);
    if (had?.length) return;
    const values: NoteValue[] = [];
    for (const { key, q } of quotes) {
      if (!q || (isIndex(key) && (!q.closed || q.day !== day))) continue;
      const streak = isIndex(key) ? streakText([...(await marketCloses(key)).filter((c) => c.day < day), { day, close: q.value }], day) : '';
      values.push({ key, value: q.value, pct: q.pct, change: q.change, streak });
    }
    const notes = await draftMarketNotes(slot, day, values);
    const { error } = await db.from('market_notes').upsert(notes, { onConflict: 'day,key', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    console.info('[market-notes] 적음', day, notes.map((n) => `${n.key}:${n.why || '-'}`).join(' | '));
    await db.from('market_notes').delete().lt('day', addDays(today, -KEEP_DAYS));
  } catch (e) {
    console.warn('[market-notes] 못 적음', String((e as Error)?.message ?? e).slice(0, 160));
  }
}
