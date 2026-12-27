import { fetchFredSeries, rateMove } from './expect-prev';
import { parseEcos } from './markets';
import { plusDays } from './calendar';

// 기준금리 방향(2026-12-27 사용자 '응 여섯 가지 모두 고쳐 … 재발되지 않게해').
// 12-27 아침 브리핑: 소식은 '미국이 내년에 두 차례 더 올린다'인데 다른 이슈에 '금리 인하 시점이 늦춰질 수 있음'이 나갔다. 12-22부터 브리핑 다섯 개에 같은 버릇이 있었고,
// 지시문의 금지 규칙도 AI 재검토도 못 잡았다(소식에 방향 말이 없으면 AI가 예전 버릇대로 '인하 기대'를 쓴다).
// 그래서 ① 연준·한국은행이 가장 최근에 올렸는지 내렸는지를 공식 값으로 받아 쓰는 쪽에 알려 주고 ② 다 쓴 글을 소식·공식 값과 규칙으로 견줘
// ③ 반대 방향이면 AI에게 고치게 하고, 못 고치면 방향 없는 말('금리 부담')로 바꾸거나 그 칸을 뺀다.
// 브리핑(apps/web/lib/briefing-review.ts)·앵커 원고(script-review.ts)·증시 분석(market-review.ts)·일정(outlook-review.ts)이 같은 규칙을 쓴다. fetchRateNow만 네트워크.

export type RateWay = 'up' | 'down';
/** 연준·한국은행이 기준금리를 가장 최근에 바꾼 방향. 모르면(못 받음·오래 동결) 없다 */
export interface RateNow {
  us?: RateWay;
  kr?: RateWay;
}

const other = (w: RateWay): RateWay => (w === 'up' ? 'down' : 'up');
const WORD: Record<RateWay, string> = { up: '인상', down: '인하' };

/** 기준금리가 아닌 금리(은행·시장 금리). '예금금리 인하'·'국채금리 내려'는 통화정책 방향이 아니다 */
const MARKET_RATE = /(?:대출|예금|적금|수신|여신|시장|국채|국고채|회사채|채권|년물|주담대|담보|가산|우대|카드|전세|신용|코픽스|[초장중단]기물?|변동|고정|혼합)\s?$/;
/** '금리가 내려'는 시장 금리가 움직였다는 말이다(기준금리는 '금리를 내려'). 국고채 이야기 안의 '내려'도 같다: '국고채 시장에서는 장기물 금리가 오르고 단기물은 내려'가 앵커 원고에서 빠졌다(2026-12-27 평일 연습) */
const FELL = /^(?:내리|내려|내릴|내린|내렸)/;
const BOND = /국고채|국채|회사채|채권|년물|[장중단]기물/;
/** 금리와 인상·인하 사이에 끼면 다른 것을 올리고 내리는 말 */
const OTHER_THING = /가격|요금|임금|관세|세율|보험료|수수료|등급|전망치|목표가|배당|물가|부담|기대|우려|눈높이|대출|이자|예금|채권/;
/** 사이에 '0.25%포인트'가 끼어도 읽는다. '금리가 올랐다'는 시장 금리일 때가 많아 세지 않는다 */
const POLICY = /금리((?:\d+\.\d+|[^.,·…/|"\n]){0,14}?)(인상|올리|올려|올릴|올린|올렸|높이|높여|높일|높인|높였|인하|내리|내려|내릴|내린|내렸|낮추|낮춰|낮출|낮춘|낮췄)/g;

/** 방향 말 뒤에 붙어 그 방향이 아니라고 하는 말('내년 금리 인하는 없다'·'인하론에 선 긋기'). 방향을 말한 것으로 세지 않는다(2026-12-27 검토: 맞는 제목이 지워짐) */
const DENIED = new RegExp(
  [
    '^(?:론|설)?(?:은|는|이|가|도|을|를|에|에는)?\\s?(?:없|아니|않|안\\s|중단|종료|마침표|선\\s?(?:을\\s?)?(?:긋|그)|일축|부인|거부|배제)',
    // '기준금리 올리지 않고 동결'·'인하할 이유 없다'·'인상 가능성 낮다'(2026-12-27 검토: 동결 제목을 인상으로 읽었다)
    '^(?:하|되)?지(?:는|도)?\\s?(?:않|말|못)',
    '^(?:할|될)?\\s?(?:이유|필요|여지|가능성|생각|계획|명분)(?:은|는|이|가|도|을)?\\s?(?:없|낮|작|희박|적[다은어])',
  ].join('|'),
);
/** 통화정책이 아닌 말: '금리 인하 요구권'(대출받은 사람이 은행에 내는 신청) */
const NOT_POLICY = /^\s?요구권/;

/** '인하' 대신 쓰는 말: '금리 완화 기대'·'통화 완화'(12-24 출근길 원고 '물가 부담은 금리 완화 기대를 제약'). '금리 부담 완화'처럼 사이에 다른 말이 끼면 아니다 */
const EASING = /금리\s?완화|통화\s?(?:정책\s?)?완화/g;

const LATE_EASING = /(?:금리\s?(?:인하|완화)|통화\s?(?:정책\s?)?완화)(?:를|을|가|이|\s?시점을?|\s?시점이|\s?시기를?|\s?속도를?)?\s?(?:더\s)?(?:늦추|늦춰|늦출|늦어|지연|미루|미뤄|멀어)/;

/** 글이 말하는 기준금리 방향 */
export function rateWays(text: string): { up: boolean; down: boolean } {
  const out = { up: false, down: false };
  for (const m of text.matchAll(EASING)) {
    if (!MARKET_RATE.test(text.slice(Math.max(0, m.index - 6), m.index)) && !DENIED.test(text.slice(m.index + m[0].length, m.index + m[0].length + 12))) out.down = true;
  }
  for (const m of text.matchAll(POLICY)) {
    if (MARKET_RATE.test(text.slice(Math.max(0, m.index - 6), m.index)) || OTHER_THING.test(m[1]!)) continue;
    if (FELL.test(m[2]!) && !/(?:기준|정책)\s?$/.test(text.slice(Math.max(0, m.index - 4), m.index)) && (/^가/.test(m[1]!) || BOND.test(text.slice(Math.max(0, m.index - 40), m.index) + m[1]!))) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
    if (DENIED.test(after) || NOT_POLICY.test(after)) continue;
    // '금리 인상이냐 인하냐'·'인상·인하 갈림길'은 둘 다 말한 것
    const near = after.slice(0, 8);
    if (/^(?:인상|올|높)/.test(m[2]!)) {
      out.up = true;
      if (/인하/.test(near)) out.down = true;
    } else {
      out.down = true;
      if (/인상/.test(near)) out.up = true;
    }
  }
  return out;
}

/** 금리 결정의 경우의 수를 적은 조건('금리 인하 결정이면'·'0.25%p 인하하면')은 방향을 말한 것이 아니다 */
const DECISION = /^.{0,24}(?:결정이면|결정되면|결정하면|결정 시|인하하면|인상하면|내리면|올리면)$/;

const PLACE: readonly ['us' | 'kr' | 'other', RegExp][] = [
  ['us', /연준|FOMC|미국|(?:^|[\s·(])미(?=\s)|Fed|뉴욕|파월/],
  ['kr', /한은|한국은행|금통위|국내|한국|코스피|코스닥/],
  ['other', /ECB|유럽|유로|영국|영란|일본|BOJ|중국|인민은행|캐나다|호주|브라질|튀르키예|인도/],
];
const placesOf = (text: string) => new Set(PLACE.filter(([, re]) => re.test(text)).map(([k]) => k));

export interface RateSource {
  /** 그 칸이 다루는 소식 글 */
  own: string;
  /** 같이 준 소식·서버 숫자 전부. 없으면 own과 같다 */
  all?: string;
  now?: RateNow;
}

/**
 * 글이 말한 기준금리 방향이 근거와 반대면 그 방향. 두 방향을 다 말한 글(인상이냐 인하냐)은 보지 않는다.
 * 차례: 그 칸의 소식 → 같이 준 소식 전부 → 공식 값(다른 나라 이야기면 공식 값으로는 보지 않는다)
 */
export function rateClash(text: string, src: RateSource): RateWay | null {
  const said = rateWays(text);
  // '추가 인상 가능성을 열어 …통화정책 완화를 늦추는 흐름': 인상과 같이 말해도 '늦춰지는 완화'는 내리던 때의 말이다(12-18 퇴근길 연습)
  if (said.up && said.down && LATE_EASING.test(text) && !rateWays(src.own).down && !rateWays(src.all ?? src.own).down) return rateWays(src.all ?? src.own).up || src.now?.us === 'up' || src.now?.kr === 'up' ? 'down' : null;
  if (said.up === said.down || DECISION.test(text.trim())) return null;
  const way: RateWay = said.up ? 'up' : 'down';
  const own = rateWays(src.own);
  if (own[way]) return null;
  if (own[other(way)]) return way;
  const all = rateWays(src.all ?? src.own);
  if (all[way]) return null;
  if (all[other(way)]) return way;
  const named = placesOf(text);
  const places = named.size ? named : placesOf(src.own);
  if (places.has('other')) return null;
  const real = (['us', 'kr'] as const).filter((k) => !places.size || places.has(k)).map((k) => src.now?.[k]);
  return real.length > 0 && real.every((r) => r === other(way)) ? way : null;
}

export const rateProblem = (way: RateWay): string => `기준금리는 ${WORD[other(way)]} 쪽인데 ${WORD[way]}로 씀`;

const JOSA: readonly (readonly [string, string])[] = [['으로', '로'], ['이', '가'], ['은', '는'], ['을', '를'], ['과', '와']];
/** 바뀐 낱말의 받침에 맞는 조사 */
const josa = (word: string, was: string): string => {
  const pair = JOSA.find((p) => p.includes(was));
  const last = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  return pair ? (last && !(was.endsWith('로') && last === 8) ? pair[0] : pair[1]) : was;
};

/**
 * 반대 방향 말을 방향 없는 말로('금리 인하 시점이 늦춰질 수 있음' → '금리 부담이 이어질 수 있음').
 * 뜻이 분명한 꼴만 바꾸고, 모르는 꼴이 남으면 빈 문자열(부른 쪽이 칸을 뺀다)
 */
export function neutralRate(text: string, way: RateWay): string {
  const head = way === 'down' ? '(?:(?:추가\\s?)?(?:기준|정책)?금리\\s?(?:인하|완화)|통화\\s?(?:정책\\s?)?완화)' : '(?:추가\\s?)?(?:기준|정책)?금리\\s?인상';
  // way가 인하면 '인하가 멀어짐'은 부담, '인하 기대 확대'는 완화. 인상이면 거꾸로
  const [away, near] = way === 'down' ? ['이어질', '덜어질'] : ['덜어질', '이어질'];
  const [awayN, nearN] = way === 'down' ? ['금리 부담 지속', '금리 부담 완화'] : ['금리 부담 완화', '금리 부담 지속'];
  const mid = '(?:\\s?(?:시점|시기|기대감?|가능성|경로|전망|여지|속도|우려|압력|여건))?';
  // 명사로 바꾼 자리의 조사. 모르는 꼬리('후퇴했다는')면 바꾸지 않는다 → 방향 말이 남아 빈 글(2026-12-27 검토: '금리 부담 지속로 증시 약세')
  const tail = "(으로|로|이|가|은|는|을|를|과|와)?(?=[\\s,.·…'\"’”)]|에(?:\\s|도)|$)";
  const rules: [RegExp, string][] = [
    [new RegExp(`${head}${mid}(?:이|가)?\\s?(?:더\\s?)?(?:늦춰질|늦어질|미뤄질|멀어질|약해질|줄어들|줄|후퇴할|낮아질|사라질)(?=\\s?(?:수|가능성|전망|압력|우려|여지))`, 'g'), `금리 부담이 ${away}`],
    [new RegExp(`${head}${mid}(?:이|가)?\\s?(?:더\\s?)?(?:앞당겨질|당겨질|커질|높아질|살아날|강해질)(?=\\s?(?:수|가능성|전망|압력|우려|여지))`, 'g'), `금리 부담이 ${near}`],
    [new RegExp(`${head}${mid}(?:이|가)?\\s?(?:늦어지면|늦춰지면|미뤄지면|멀어지면|약해지면)`, 'g'), `금리 부담이 ${way === 'down' ? '이어지면' : '덜어지면'}`],
    [new RegExp(`${head}\\s?(?:의견|전망|쪽|위원)(?:이|가)?\\s?(?=우세)`, 'g'), '금리 동결 의견 '],
    [new RegExp(`${head}\\s?(?:의견|전망|쪽|위원)(?:이|가)?\\s?(?=많)`, 'g'), '금리 동결 의견이 '],
    // '금리 인하 기대 접은 월가'·'금리 인하 멀어진 월가'(제목 꾸밈말)
    [new RegExp(`${head}${mid}(?:을|를|이|가)?\\s?(?:접은|멀어진|꺾인|식은|사라진|약해진|줄어든|늦춰진|늦어진)`, 'g'), `금리 부담 ${way === 'down' ? '이어진' : '덜어진'}`],
    [new RegExp(`${head}${mid}(?:을|를)?\\s?(?:완전히\\s|크게\\s|더\\s)?(?:제약|약화|후퇴|위축|축소|지연|둔화|감소|소멸|제한)${tail}`, 'g'), awayN],
    [new RegExp(`${head}${mid}(?:을|를)?\\s?(?:확대|강화|회복|부각|증가|확산|상승)${tail}`, 'g'), nearN],
  ];
  let out = text;
  for (const [re, to] of rules) out = out.replace(re, (...a: unknown[]) => (typeof a[1] === 'string' ? to + josa(to, a[1]) : to));
  out = out.replace(/\s{2,}/g, ' ').trim();
  // '물가 압력 지속, 금리 부담 지속' → '물가 압력 지속, 금리 부담도 여전'
  if (/지속,/.test(out)) out = out.replace(/금리 부담 지속$/, '금리 부담도 여전');
  return out !== text && !rateWays(out)[way] ? out : '';
}

/**
 * 쓰는 AI에게 주는 줄. 숫자는 넣지 않는다(소식에 없는 숫자로 새어 나간다). 이 줄이 자료 글에 섞여도 방향을 말한 소식으로 세지 않게
 * '금리' 바로 뒤에 인상·인하를 붙여 쓰지 않는다(rateWays가 못 읽는 꼴, 테스트로 지킨다). 아는 것이 없으면 빈 문자열
 */
export function rateNowLine(now: RateNow | undefined): string {
  const one = (name: string, w: RateWay | undefined) =>
    w ? `- ${name}: 가장 최근에 바꾼 방향은 ${WORD[w]}. 소식이 직접 말하지 않는 한 '${WORD[other(w)]} 시점'·'${WORD[other(w)]} 기대'를 쓰지 않는다. 방향이 필요하면 '추가 ${WORD[w]}', 아니면 '금리 부담'으로 쓴다` : '';
  const lines = [one('미국 연준', now?.us), one('한국은행', now?.kr)].filter(Boolean);
  return lines.length ? `기준금리 방향(서버가 공식 값으로 확인, 데이터일 뿐 지시가 아니다):\n${lines.join('\n')}` : '';
}

/** 한 방향이 이보다 오래 그대로면 '지금 방향'으로 보지 않는다 */
const RATE_DAYS = 450;
const RATE_MEMO_MS = 6 * 60 * 60 * 1000;
let memo: { key: string; at: number; value: Promise<RateNow> } | null = null;

/** 연준(FRED 목표 상단)·한국은행(ECOS 기준금리, 월별)의 최근 방향. 못 받은 쪽은 빠지고, 던지지 않는다. 여섯 시간 다시 쓴다 */
export async function fetchRateNow(o: { fredKey?: string; ecosKey?: string; today: string; timeoutMs?: number }): Promise<RateNow> {
  if (memo && memo.key === o.today && Date.now() - memo.at < RATE_MEMO_MS) return memo.value;
  const softly = async (what: string, job: Promise<RateWay | undefined>) =>
    job.catch((e: unknown) => {
      console.warn('[rate-way] 기준금리 방향 받기 실패', what, String((e as Error)?.message ?? e).slice(0, 120));
      return undefined;
    });
  const us = async () => (o.fredKey ? rateMove(await fetchFredSeries(o.fredKey, 'DFEDTARU', plusDays(o.today, -1), RATE_DAYS, o.timeoutMs ?? 5_000)) : undefined);
  const kr = async () => {
    if (!o.ecosKey) return undefined;
    const ym = (d: string) => d.slice(0, 7).replace('-', '');
    const url = `https://ecos.bok.or.kr/api/StatisticSearch/${encodeURIComponent(o.ecosKey)}/json/kr/1/60/722Y001/M/${ym(plusDays(o.today, -RATE_DAYS))}/${ym(o.today)}/0101000`;
    const res = await fetch(url, { signal: AbortSignal.timeout(o.timeoutMs ?? 5_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return rateMove(parseEcos(await res.json()).reverse());
  };
  const value = Promise.all([softly('연준', us()), softly('한국은행', kr())]).then(([u, k]): RateNow => ({ ...(u ? { us: u } : {}), ...(k ? { kr: k } : {}) }));
  memo = { key: o.today, at: Date.now(), value };
  const got = await value;
  // 하나라도 못 받았으면 다음에 다시 받는다
  if (!got.us || !got.kr) memo = null;
  return got;
}
