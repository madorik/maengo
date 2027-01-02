import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { addDays, kstDate } from '@maengo/core/kst';
import { cleanTag, cleanWhy, isIndex, MARKET_NAME, moveText, NOTE_KEYS, noteSlot, settleNotes, signOf, streakText, TAG_MAX, titleKey, valueText, WHY_MAX, type MarketKey, type MarketNote, type NoteSource } from '../market-board';
import { pctText, type DailyClose, type Quote } from '../market-tape';
import type { IndexPeriod } from '@maengo/core/index-period';
import { pressName } from '@maengo/core/title';
import { applyMarketReview, cleanDetail, DETAIL_SCHEMA, DETAIL_SYSTEM, dropMarketProblems, MARKET_REVIEW_SCHEMA, MARKET_REVIEW_SYSTEM, marketProblems, marketReviewPrompt, marketTargets, type MarketFacts, type MarketReview } from '../market-review';
import { db } from './db';
import { closeTape, fxAtClose, indexPeriods, marketCloses, marketQuote, oilSettleOf } from './market-tape';
import { ratesNow } from './markets';
import { openAiKey, openaiJson } from './openai';

// 증시 화면의 '왜 움직였나' 한 줄(2026-12-26 사용자 시안 1안). 하루 두 번, 배송 크론이 장이 끝난 뒤 한 번씩(writeMarketNotes):
// 퇴근길엔 코스피·코스닥·원/달러, 출근길엔 뉴욕 지수·미국 10년 금리·유가. 그 장이 열린 동안과 마감 뒤에 나온 기사만 근거로 준다(회원 정보 없음).
// AI는 까닭 한 줄과 근거 제목 번호만 고르고, 숫자·방향·연속 일수는 서버가 계산해 견준다(lib/market-board cleanWhy). 어긋나면 까닭 없이 숫자만 남긴다. 제목에 까닭이 없는 시장은 기사 본문에서 한 번 더 찾는다(whyFromBodies).
// 그 다음 까닭마다 기사 본문을 읽어 분석(Premium)을 쓰고, 다른 지시의 AI가 기사와 견줘 다시 본 뒤에만 저장한다(withDetails, 규칙 lib/market-review.ts).
// 표 market_notes(마이그레이션 20261226230000)는 14일만 둔다(소식 보관과 같게)

const KEEP_DAYS = 14;
const TITLES_MAX = 70;
const SOURCES_MAX = 5;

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
- 그 지수를 이루는 종목이 움직였다는 말(나스닥에 '기술주 강세', 반도체지수에 '반도체주 반등')은 왜 움직였는지가 아니다. 제목에 그 종목들이 왜 움직였는지가 있으면 그것을 쓰고, 없을 때만 쓴다.
- 방향은 [시장 숫자]와 같아야 한다. 연속 일수는 [시장 숫자]에 적힌 것만 쓴다. 숫자는 제목에 있는 그대로.
- 앞날 이야기(전망·예상·가능성)와 사라·팔라는 말은 쓰지 않는다. 문장 끝에 마침표·'요'·'다'를 쓰지 않는다.
- 한자·영어 약자는 쉬운 한글로(美→미국). 제목의 말투를 옮기지 말고 담담하게.
- tag: 그 까닭의 이름, ${TAG_MAX}자 안의 명사(예: 수출통제법, 무역휴전, 기관 매수). 근거 제목에 있는 낱말로. 없으면 빈 글.
- refs: 그 까닭을 말한 제목 번호 3~${SOURCES_MAX}개(서로 다른 언론사, 모자라면 있는 만큼). 가장 잘 말해 주는 것부터. 속보·개장 기사보다 마감 기사를 먼저.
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
      const k = titleKey(r.title);
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .slice(0, TITLES_MAX)
    .map((x) => x.r);
}

/** AI에게 주는 숫자 줄: '코스피: 5,246.43, 전일보다 +0.44% (이틀째 상승)' */
function numberLines(notes: readonly MarketNote[], values: readonly NoteValue[]): string[] {
  return values
    .filter((v) => notes.some((n) => n.key === v.key))
    .map((v) => {
      const s = signOf(v);
      const move = isIndex(v.key) ? pctText(v.pct) : moveText(v.key, v);
      return `${v.key} ${MARKET_NAME[v.key]}: ${valueText(v.key, v.value)}${move ? `, 전일보다 ${move}` : ''}${s ? ` (${v.streak ? `${v.streak} ` : ''}${s > 0 ? '상승' : '하락'})` : ''}`;
    });
}

const kstTime = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 까닭을 적는다(DB에 쓰지 않는다. 지난 날을 채우는 scripts/market-notes-fill.ts도 부른다) */
export async function draftMarketNotes(slot: Slot, day: string, values: readonly NoteValue[], given?: TitleRow[], ask = openaiJson): Promise<MarketNote[]> {
  const plain = values.map((v) => ({ day, key: v.key, value: v.value, pct: v.pct, change: v.change, why: '', tag: '', sources: [] as NoteSource[] }));
  const apiKey = openAiKey();
  if (!apiKey) return plain;
  const rows = given ?? (await titlesOf(slot, day));
  if (!rows.length) return plain;
  const user = `[시장 숫자] ${day} 마감\n${numberLines(plain, values).join('\n')}\n\n[기사 제목]\n${rows.map((r, i) => `${i + 1}. ${r.title}`).join('\n')}\n\n위 시장 ${values.length}개를 모두, key를 그대로 써서 적어라.`;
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
  const streak = (key: MarketKey) => values.find((v) => v.key === key)!.streak;
  const first = plain.map((p) => {
    const raw = out.notes?.find((n) => n.key === p.key);
    const refs = [...new Set(raw?.refs ?? [])].map((n) => rows[n - 1]).filter((r): r is TitleRow => !!r).slice(0, SOURCES_MAX);
    return raw && refs.length ? withWhy(p, raw, refs.map(sourceOf), refs.map((r) => r.title).join(' '), streak(p.key)) : p;
  });
  return Promise.all(first.map((p) => (p.why ? p : whyFromBodies(p, first, rows, values, ask, apiKey).catch((e: unknown) => (console.warn('[market-notes] 본문에서 까닭 못 찾음', p.key, String(e).slice(0, 120)), p)))));
}

const sourceOf = (r: TitleRow): NoteSource => ({ id: r.cluster_id ?? 0, title: r.title, url: r.canonical_url, outlet: pressName(r.sources?.name ?? ''), at: r.published_at });

/** 고른 까닭을 걸러서 붙인다. 어긋나면 까닭 없이 그대로 */
function withWhy(p: MarketNote, raw: { why?: string; tag?: string }, sources: NoteSource[], source: string, streak: string): MarketNote {
  const why = cleanWhy(raw.why, p.key === 'wti' && p.change == null ? null : signOf(p), streak, source);
  if (!why && raw.why) console.info('[market-notes] 까닭 거름', p.key, raw.why);
  return why ? { ...p, why, tag: cleanTag(raw.tag, source), sources } : p;
}

/** 그 시장을 말하는 기사(제목·본문) */
const KEY_MATCH: Record<MarketKey, RegExp> = {
  kospi: /코스피/,
  kosdaq: /코스닥/,
  usdkrw: /환율|원.달러/,
  nasdaq: /나스닥/,
  sp500: /S&P\s?500/i,
  dow: /다우/,
  sox: /필라델피아|반도체\s?지수/,
  us10y: /국채\s?금리|10년물|국채\s?수익률/,
  wti: /유가|WTI|서부텍사스/i,
};

const BODY_SCHEMA = {
  type: 'object',
  properties: { refs: { type: 'array', items: { type: 'integer' } }, why: { type: 'string' }, tag: { type: 'string' } },
  required: ['refs', 'why', 'tag'],
} as const;

const BODY_SYSTEM = `너는 경제 뉴스 앱의 시장 기록 담당이다. [시장] 하나가 그날 왜 그렇게 움직였는지를 [기사] 본문에서 찾아 한 줄로 적는다.
규칙:
- why: ${WHY_MAX}자 안. '까닭+에 + 방향' 꼴의 개조식. 예) 외국인·기관 동반 매수에 상승 / 물가 지표 둔화에 하락 / 엔비디아 급락에 하락
- 기사가 바로 이 시장을 두고 말한 것만 쓴다. 투자자별 매매(누가 사고팔았나)도 이 시장의 것이면 까닭으로 쓸 수 있고, 지수를 끌어올리거나 내린 업종·종목도 된다. 다른 시장의 까닭을 옮기지 않는다. 기사에 없으면 why를 빈 글로 둔다. 짐작하지 않는다.
- 등락을 숫자로 되풀이한 것('0.5% 하락에 약세')은 까닭이 아니다. 시장 이름과 등락률은 쓰지 않는다.
- 방향은 [시장]에 적힌 것과 같아야 하고, 연속 일수도 거기 적힌 것만 쓴다. 숫자는 기사에 있는 그대로.
- 앞날 이야기와 사라·팔라는 말은 쓰지 않는다. 마침표·'요'·'다'로 끝내지 않는다. 쉬운 한글로.
- tag: 그 까닭의 이름, ${TAG_MAX}자 안의 명사. 기사에 있는 낱말로. 없으면 빈 글.
- refs: 그 까닭을 말한 기사 번호만, 가장 잘 말해 주는 것부터.`;

/** 제목에서 까닭을 못 찾은 시장(코스닥·필라델피아 반도체·금리에 잦다)은 그 시장을 말하는 기사 본문에서 한 번 더 찾는다 */
async function whyFromBodies(p: MarketNote, first: readonly MarketNote[], rows: readonly TitleRow[], values: readonly NoteValue[], ask: Ask, apiKey: string): Promise<MarketNote> {
  if (!signOf(p) && !(p.key === 'wti' && p.change == null)) return p;
  const match = KEY_MATCH[p.key];
  const named = rows.filter((r) => match.test(r.title)).slice(0, 4).map(sourceOf);
  // 시황 기사는 제목에 없는 시장도 본문에서 다룬다
  const wrap = [...first.flatMap((n) => n.sources), ...rows.filter((r) => /마감|시황|종합/.test(r.title)).slice(0, 3).map(sourceOf)];
  const picked = [...new Map([...named, ...wrap].map((s) => [s.url, s])).values()].slice(0, 7);
  const read = (await articleTexts(picked)).filter((a) => match.test(a.text)).slice(0, READ_MAX);
  if (!read.length) return p;
  const line = numberLines([p], values).join('');
  const raw = await ask<{ refs?: number[]; why?: string; tag?: string }>({
    apiKey,
    model: OPENAI_MODELS.insight,
    kind: 'market_notes',
    system: BODY_SYSTEM,
    user: `[시장] ${p.day} 마감\n${line}\n\n[기사]\n${read.map((a, i) => `${i + 1}. ${a.s.title} (${a.s.outlet}, ${kstTime(a.s.at)})\n${a.text}`).join('\n\n')}`,
    schema: BODY_SCHEMA,
    name: 'market_why',
    timeoutMs: 40_000,
    effort: 'medium',
  });
  const refs = [...new Set(raw.refs ?? [])].map((n) => read[n - 1]).filter((r) => !!r);
  if (!refs.length) return p;
  return withWhy(p, raw, refs.map((r) => r.s), refs.map((r) => `${r.s.title} ${r.text}`).join(' '), values.find((v) => v.key === p.key)!.streak);
}

/** 까닭 하나에 읽는 기사와 본문 길이 */
const READ_MAX = 5;
const ARTICLE_CHARS = 2_600;

type Ask = typeof openaiJson;

/** 기사 본문. 못 읽으면 맹고 요약, 그것도 없으면 빈 글(그 기사는 자료에서 뺀다) */
async function articleTexts(sources: readonly NoteSource[]): Promise<{ s: NoteSource; text: string }[]> {
  // 같은 주소는 extractArticle이 기억한다
  const { extractArticle } = await import('@maengo/pipeline/extract');
  const got = await Promise.all(sources.map(async (s) => ({ s, text: (await extractArticle(s.url).catch(() => '')).slice(0, ARTICLE_CHARS) })));
  const missing = got.filter((g) => g.text.length < 150 && g.s.id).map((g) => g.s.id);
  if (missing.length) {
    const { data } = await db.from('summaries').select('cluster_id,short,body').eq('tier', 'basic').in('cluster_id', missing);
    for (const r of (data ?? []) as { cluster_id: number; short: string; body: unknown }[]) {
      const g = got.find((x) => x.s.id === Number(r.cluster_id));
      if (g) g.text = [r.short, ...(Array.isArray(r.body) ? r.body.filter((b): b is string => typeof b === 'string') : [])].join(' ');
    }
  }
  return got.filter((g) => g.text.length >= 150);
}

/** 재검토가 까닭을 바꿨는데 새 까닭에 없는 이름표면 뺀다(그래프엔 날짜로 나온다) */
const tagAfter = (tag: string, before: string, after: string) => (before === after || after.replace(/\s/g, '').includes(tag.replace(/\s/g, '')) ? tag : '');

/**
 * 까닭이 있는 시장마다 기사 본문으로 분석을 쓰고(1), 다른 지시의 AI가 기사·숫자와 한 칸씩 견줘 다시 본다(2). 까닭이 같은 시장은 분석 하나를 같이 쓴다.
 * 재검토를 두 번 해도 못 하면 분석은 버리고 까닭 한 줄만 남긴다(기록에 까닭을 적어 관리자 종에 뜨고, 다음 틱이 다시 한다).
 * 재검토 앞뒤로 규칙이 서버 숫자와 맞춰 본다(등락률·연속 일수·한 주 등락·까닭의 방향, lib/market-review marketProblems, 2026-12-27).
 * extra는 서버가 확인한 숫자: 투자자별 순매수·업종 등락 줄(국내 장)과 지수의 한 주 등락
 */
export async function withDetails(notes: readonly MarketNote[], values: readonly NoteValue[], ask: Ask = openaiJson, extra: { lines?: readonly string[]; periods?: readonly IndexPeriod[] } = {}): Promise<MarketNote[]> {
  const apiKey = openAiKey();
  if (!apiKey) return [...notes];
  const rates = notes.length ? await ratesNow(notes[0]!.day) : {};
  const groups = new Map<string, MarketNote[]>();
  for (const n of notes) if (n.why) groups.set(n.why, [...(groups.get(n.why) ?? []), n]);
  const done = await Promise.all(
    [...groups.values()].map(async (group): Promise<MarketNote[]> => {
      const started = Date.now();
      const stamp = () => ({ at: new Date().toISOString(), ms: Date.now() - started });
      const head = group[0]!;
      const sources = [...new Map(group.flatMap((n) => n.sources).map((s) => [s.url, s])).values()].slice(0, READ_MAX);
      try {
        const read = await articleTexts(sources);
        const numbers = [`${head.day} 마감. 이 글이 다루는 시장: ${group.map((n) => MARKET_NAME[n.key]).join(', ')}`, ...numberLines(notes, values), ...(extra.lines ?? [])].join('\n');
        const articles = (read.length ? read : sources.map((s) => ({ s, text: '' }))).map(({ s, text }, i) => `${i + 1}. ${s.title} (${s.outlet}, ${kstTime(s.at)})\n${text}`).join('\n\n');
        const source = `${numbers} ${articles}`;
        const call = { apiKey, model: OPENAI_MODELS.insight, timeoutMs: 50_000, effort: 'medium' as const };
        const facts = { ...factsOf(group, values, extra.periods ?? []), source, rates };
        const opts = { source, sign: head.key === 'wti' && head.change == null ? null : signOf(head), streak: values.find((v) => v.key === head.key)?.streak ?? '' };
        const others = notes.filter((n) => n.why && !group.includes(n)).map((n) => `${MARKET_NAME[n.key]} ${signOf(n) > 0 ? '상승' : signOf(n) < 0 ? '하락' : '보합'}: ${n.why}`);
        /** 쓰고 → 규칙으로 맞춰 보고 → AI가 다시 보고 → 고친 글을 규칙으로 한 번 더 */
        const once = async (why: string, again: string) => {
          const user = `[시장 숫자]\n${numbers}\n\n[까닭 한 줄]\n${why}\n\n[기사]\n${articles}${again ? `\n\n[다시 쓰기] 지난 글은 재검토에서 걸렸다. 같은 잘못을 되풀이하지 않는다: ${again}` : ''}`;
          const detail = read.length ? cleanDetail(await ask<unknown>({ ...call, kind: 'market_detail', system: DETAIL_SYSTEM, user, schema: DETAIL_SCHEMA, name: 'market_detail' }), source) : null;
          const review = () => ask<unknown>({ ...call, kind: 'market_review', system: MARKET_REVIEW_SYSTEM, user: marketReviewPrompt(numbers, articles, marketTargets(why, detail), { others, found: marketProblems(why, detail, facts) }), schema: MARKET_REVIEW_SCHEMA, name: 'market_review' });
          const ai = applyMarketReview(why, detail, await review().catch(review), opts);
          const last = dropMarketProblems(ai.why, ai.detail, facts, opts);
          return { ...last, notes: [...ai.notes, ...last.notes] };
        };
        let out = await once(head.why, '');
        // 분석이 거르기나 재검토에서 통째로 빠졌으면 걸린 까닭을 알려 주고 한 번만 다시 쓴다(2026-12-27 시험: 12-24 뉴욕 지수 분석이 모양에 걸려 비었다)
        if (out.why && !out.detail && read.length && Date.now() - started < REWRITE_BY_MS) {
          const again = out.notes.map((n) => `${n.before.slice(0, 60)} → ${n.problem}`).join(' / ') || '칸이 비었거나 길이·말끝(명사로 끝내기)·기사에 없는 숫자·앞날 이야기에 걸렸다';
          const second = await once(out.why, again).catch(() => null);
          if (second?.why && second.detail) out = { ...second, notes: [...out.notes, ...second.notes] };
        }
        if (out.notes.length) console.info('[market-notes] 재검토', head.day, head.key, JSON.stringify(out.notes.map((n) => `${n.action} ${n.key} ${n.problem}`)));
        const kept = (read.length ? read.map((r) => r.s) : sources).slice(0, READ_MAX);
        return group.map((n) => (out.why ? { ...n, why: out.why, tag: tagAfter(n.tag, head.why, out.why), detail: out.detail, sources: kept, review: { ...stamp(), notes: out.notes } } : { ...n, why: '', tag: '', sources: [], detail: null, review: { ...stamp(), notes: out.notes } }));
      } catch (e) {
        const error = String((e as Error)?.message ?? e).slice(0, 160);
        console.warn('[market-notes] 분석·재검토 못 함', head.day, head.key, error);
        return group.map((n) => ({ ...n, detail: null, review: { ...stamp(), notes: [], error } }));
      }
    }),
  );
  const byKey = new Map(done.flat().map((n) => [n.key, n]));
  return notes.map((n) => byKey.get(n.key) ?? n);
}

/** 규칙 재검토에 쓸 서버 숫자: 이 글이 다루는 시장의 방향·크기와 그날 모든 시장의 등락률 */
function factsOf(group: readonly MarketNote[], values: readonly NoteValue[], periods: readonly IndexPeriod[]): MarketFacts {
  const signs = new Set(group.map((n) => (n.key === 'wti' && n.change == null ? 0 : signOf(n))));
  const indexes = values.filter((v) => isIndex(v.key));
  return {
    keys: group.map((n) => n.key),
    sign: signs.size === 1 ? [...signs][0]! : 0,
    size: Math.max(...group.map((n) => Math.abs(n.pct))),
    tape: indexes.map((v) => `${MARKET_NAME[v.key].replace('S&P 500', 'S&P500')} ${valueText(v.key, v.value)}(${pctText(v.pct)})`),
    streaks: group.every((n) => isIndex(n.key)) ? indexes.map((v) => v.streak) : [],
    periods,
  };
}

/** 그날 종가 기록에서 값·등락·연속 일수(지난 날을 채울 때) */
export function valueOn(key: MarketKey, closes: readonly DailyClose[], day: string): NoteValue | null {
  const i = closes.findIndex((c) => c.day === day);
  if (i < 1) return null;
  const value = closes[i]!.close;
  const change = value - closes[i - 1]!.close;
  return { key, value, change, pct: Math.round((change / closes[i - 1]!.close) * 10_000) / 100, streak: streakText(closes, day) };
}

/** 재검토를 못 한 날을 다시 해 보는 횟수 */
const TRIES_MAX = 3;
/** 이만큼은 남아야 시작한다(까닭 → 비면 본문에서 → 분석 → 재검토) */
const NEED_MS = 200_000;
/** 이 안에 첫 글이 끝났을 때만 다시 쓴다(다시 쓰기 한 번에 길어야 100초) */
const REWRITE_BY_MS = 60_000;

/**
 * 배송 크론이 틱마다 부른다(app/api/cron/deliveries): 아침 7시~정오엔 어젯밤 뉴욕 장, 오후 5시부터는 오늘 국내 장.
 * 오후 기사는 16:40에 모으니 17:00 정각 틱에 써 두면 17:10 퇴근길 알림보다 먼저 준비된다(noteSlot).
 * 이미 적었거나 장이 쉬었거나 시간이 모자라면 아무것도 하지 않는다. 실패해도 화면은 숫자만으로 나온다
 */
export async function writeMarketNotes(deadline: number, now = new Date()): Promise<void> {
  await settleNight(now);
  const slot = noteSlot(now);
  if (!slot || deadline - Date.now() < NEED_MS) return;
  try {
    const keys = NOTE_KEYS[slot];
    const quotes = await Promise.all(keys.map(async (key) => ({ key, q: key === 'usdkrw' ? await fxAtClose(kstDate(now), await marketQuote(key)) : await marketQuote(key) })));
    const closed = quotes.filter((x): x is { key: (typeof keys)[number]; q: Quote } => !!x.q && isIndex(x.key) && x.q.closed);
    const day = closed.map((x) => x.q.day).sort().at(-1);
    const today = kstDate(now);
    // 국내는 오늘 끝난 장, 뉴욕은 어젯밤 끝난 장(현지 날짜로 어제)만
    if (!day || day !== (slot === 'pm' ? today : addDays(today, -1))) return;
    const { data: had, error: readError } = await db.from('market_notes').select('key,review').eq('day', day).in('key', [...keys]);
    if (readError) throw new Error(readError.message);
    const rows = (had ?? []) as { key: string; review: MarketReview | null }[];
    const tries = Math.max(0, ...rows.map((r) => (r.review?.error ? (r.review.tries ?? 1) : 0)));
    if (rows.length && (!tries || tries >= TRIES_MAX)) return;
    const values: NoteValue[] = [];
    for (const { key, q } of quotes) {
      if (!q || (isIndex(key) && (!q.closed || q.day !== day))) continue;
      const streak = isIndex(key) ? streakText([...(await marketCloses(key)).filter((c) => c.day < day), { day, close: q.value }], day) : '';
      const v = { key, value: q.value, pct: q.pct, change: q.change, streak };
      values.push(key === 'wti' && q.change == null ? { ...v, ...(await oilMove(day, q.value)) } : v);
    }
    // 서버가 확인한 숫자: 국내 장은 투자자별 순매수·업종 등락 줄(기사 값은 장중 것이 섞인다), 모두 지수의 한 주 등락. 못 받으면 기사와 등락률만으로
    const [lines, periods] = await Promise.all([
      slot === 'pm' ? closeTape(day).then((t) => t.lines.filter((l) => !/ 마감\(/.test(l)), () => []) : Promise.resolve([]),
      indexPeriods(slot === 'pm' ? day : addDays(day, 1), slot === 'pm').catch(() => []),
    ]);
    const notes = (await withDetails(await draftMarketNotes(slot, day, values), values, undefined, { lines, periods })).map((n) => ({
      ...n,
      detail: n.detail ?? null,
      review: n.review ? { ...n.review, ...(n.review.error ? { tries: tries + 1 } : {}) } : null,
    }));
    const { error } = await db.from('market_notes').upsert(notes, { onConflict: 'day,key' });
    if (error) throw new Error(error.message);
    console.info('[market-notes] 적음', day, notes.map((n) => `${n.key}:${n.why || '-'}${n.detail ? '(분석)' : ''}`).join(' | '));
    await db.from('market_notes').delete().lt('day', addDays(today, -KEEP_DAYS));
  } catch (e) {
    console.warn('[market-notes] 못 적음', String((e as Error)?.message ?? e).slice(0, 160));
  }
}

/**
 * 아침에 적은 미국 10년물·유가를 오후 5시대에 최종 마감 값으로 맞춘다(2027-01-02, 까닭은 lib/market-board settleNotes). AI는 부르지 않는다.
 * 금리는 네이버 일별 종가로 남아 있는 날 모두, 유가는 지금 읽히는 정산가의 날만. 국내 장이 쉬는 날에도 돈다
 */
async function settleNight(now: Date): Promise<void> {
  if ((now.getUTCHours() + 9) % 24 !== 17) return;
  try {
    const today = kstDate(now);
    const { data, error } = await db.from('market_notes').select('day,key,value,pct,change,why,tag,sources,detail').in('key', [...NOTE_KEYS.am]).lt('day', today).order('day', { ascending: false });
    if (error) throw new Error(error.message);
    const rows = ((data ?? []) as MarketNote[]).map((r) => ({ ...r, value: Number(r.value), pct: Number(r.pct), change: r.change == null ? null : Number(r.change) }));
    const days = [...new Set(rows.map((r) => r.day))];
    if (!days.length) return;
    const [bond, oil] = await Promise.all([marketCloses('us10y').catch(() => [] as DailyClose[]), oilSettleOf(days[0]!).catch(() => null)]);
    const fixed = days.flatMap((day, n) => {
      const i = bond.findIndex((c) => c.day === day);
      const before = rows.filter((r) => r.key === 'wti' && r.day < day && r.day >= addDays(day, -5))[0]?.value ?? null;
      return settleNotes(rows.filter((r) => r.day === day), [
        ...(i > 0 ? [{ key: 'us10y' as const, value: bond[i]!.close, prev: bond[i - 1]!.close }] : []),
        ...(n === 0 && oil ? [{ key: 'wti' as const, value: oil, prev: before }] : []),
      ]);
    });
    if (!fixed.length) return;
    const { error: writeError } = await db.from('market_notes').upsert(fixed, { onConflict: 'day,key' });
    if (writeError) throw new Error(writeError.message);
    console.info('[market-notes] 최종 마감 값으로 맞춤', fixed.map((n) => `${n.day} ${n.key} ${valueText(n.key, n.value)} ${moveText(n.key, n)}`).join(' | '));
  } catch (e) {
    console.warn('[market-notes] 최종 마감 값 못 맞춤', String((e as Error)?.message ?? e).slice(0, 160));
  }
}

/** 네이버가 유가 등락을 안 줄 때(장이 닫힌 동안 '-'): 우리가 적어 둔 바로 앞 값과 견준다. 닷새 넘게 앞이면 모른다 */
async function oilMove(day: string, value: number): Promise<{ pct: number; change: number | null }> {
  const { data } = await db.from('market_notes').select('value').eq('key', 'wti').lt('day', day).gte('day', addDays(day, -5)).order('day', { ascending: false }).limit(1);
  const prev = Number((data as { value: number }[] | null)?.[0]?.value);
  if (!(prev > 0)) return { pct: 0, change: null };
  return { change: value - prev, pct: Math.round((value / prev - 1) * 10_000) / 100 };
}
