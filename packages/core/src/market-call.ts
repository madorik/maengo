// 오늘 국내 증시 비율(상승·하락)과 채점, 예측 문구 규칙, 종목 매매 질문 막기, 급변 알림 기준(2026-12-25 사용자 '모두 다 해':
// 맹고-문서/reports/맹고 새 방향 투자자 요구 기능.md 제안 1·4·5).
// - 처음엔 AI가 방향을 골랐고(숨긴 채 두 번 다 빗나감), 2026-12-29엔 서버가 출발 방향을 계산해 한마디로 말하려 했다. 같은 날 사용자 '출발말고 종가가 중요한거 아냐?' →
//   '예상해주지말자, 퍼센트로하자' → '보합빼고 상승, 하락 비율로 보여주고 퍼센트랑 간단한 이유 두줄 정도 써주자': 코스피 종가가 오르고 내릴 비율을 서버가 계산해 막대로 보인다(closeOdds).
//   다음 날 그 비율과 실제 종가를 나란히 보이고, 큰 쪽대로 끝났는지(맞음·빗나감)를 붙인다. 앵커는 비율도 방향도 말하지 않는다('앵커는 그 얘기 안해도돼')
//   비율이 실제와 맞는지는 apps/web/scripts/preview-score.ts로 본다(65%라고 한 날들이 정말 65%쯤 맞는지)
// - AI가 쓰는 문구에는 지수 수준·목표·확률·사라·팔라를 쓰지 않는다(forecastSafe). 비율은 서버 계산만 보인다. 일어난 숫자(뉴욕 마감 등락)는 근거로 쓸 수 있다.
// - 맹고 AI 질문이 특정 종목을 사고팔지·언제·얼마까지를 물으면 AI를 부르지 않고 정해진 답을 한다(tradeQuestion). 양방향·유료 기능이라 가장 가까운 규제 위험이다.
// - 장중 급변 알림은 기사 제목(3% 넘는 급락·급등)만 보지 않고 실제 지수 등락이 최근 20거래일 평균 등락폭의 1.5배를 넘을 때만 보낸다(bigMove). 사이드카·서킷브레이커는 그대로 보낸다.

import { josa } from './util/josa';

/** 오늘 국내 증시 비율을 화면에 보일지. 끄면 만들어 저장하고 채점만 한다 */
export const PREVIEW_PUBLIC = true;

/** 일별 시세 한 줄(코스피, 네이버 증권 일별 시세) */
export interface DailyBar {
  day: string;
  open: number;
  close: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** day의 종가 등락(전 거래일 종가 대비 %). 그날이나 전 거래일 값이 없으면 null */
export function closeMove(bars: readonly DailyBar[], day: string): number | null {
  const sorted = [...bars].filter((b) => b.close > 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const k = sorted.findIndex((b) => b.day === day);
  return k < 1 ? null : round2((sorted[k]!.close / sorted[k - 1]!.close - 1) * 100);
}

/** 코스피 종가가 전 거래일보다 오를·내릴 비율(정수 %, 더하면 100) */
export interface MarketOdds {
  up: number;
  down: number;
}

/** 저장한 값이 화면에 그릴 수 있는 비율인지. 12-29 전에 저장한 예상(방향 하나)은 비율이 없어 그리지 않는다 */
export const isOdds = (o: unknown): o is MarketOdds => {
  const { up, down } = (o ?? {}) as Partial<MarketOdds>;
  return [up, down].every((n) => Number.isInteger(n) && n! >= 0) && up! + down! === 100;
};

/** 그날 아침 비율과 실제 종가 등락(%) */
export interface OddsCheck {
  odds: MarketOdds;
  close: number;
}

/** 화면·알림에 보여도 되는 채점인지: 예상을 공개하는 동안(PREVIEW_PUBLIC), 그날 아침에 비율을 보인 날만 */
export const shownCheck = (check: OddsCheck | null | undefined): check is OddsCheck => PREVIEW_PUBLIC && isOdds(check?.odds);

export function oddsCheck(odds: MarketOdds, bars: readonly DailyBar[], day: string): OddsCheck | null {
  const close = closeMove(bars, day);
  return close == null ? null : { odds, close };
}

/** 큰 쪽이 이만큼(%)은 되어야 어느 쪽이 높다고 말한다. 그 안(46~54%)은 거의 반반 */
export const LEAN_MIN = 55;

/** 비율이 기운 쪽. 거의 반반이면 even */
export const oddsSide = (o: MarketOdds): 'up' | 'down' | 'even' => (o.up >= LEAN_MIN ? 'up' : o.down >= LEAN_MIN ? 'down' : 'even');

/**
 * 비율이 기운 쪽으로 끝났는지. 거의 반반이라고 한 날은 매기지 않는다(2026-12-29 '응 둘 다 고치고': 아침에 '거의 반반'이라 하고 다음 날 '빗나감'을 붙이면 앞뒤가 안 맞는다.
 * 지난 419거래일에 기운 날은 71%, 반반인 날은 55% 맞았다). 종가가 전 거래일과 같아도 null
 */
export const oddsHit = ({ odds, close }: OddsCheck): boolean | null => {
  const side = oddsSide(odds);
  return side === 'even' || close === 0 ? null : (side === 'up') === close > 0;
};

/** 지난 비율을 말하는 한마디: '하락 65%', 기울지 않은 날은 '거의 반반' */
export const oddsTop = (o: MarketOdds): string => ({ up: `상승 ${o.up}%`, down: `하락 ${o.down}%`, even: '거의 반반' })[oddsSide(o)];

// ── 비율 계산(2026-12-29) ──
// 국내 장이 멈춘 사이 뉴욕이 움직인 폭으로 오늘 코스피 종가를 가늠한다. 재료 넷: 한국 ETF·필라델피아 반도체·나스닥이 '직전 국내 거래일 아침까지의 뉴욕 마감'보다 얼마나 움직였는지와
// 직전 거래일 코스피의 장중 흐름(뉴욕의 한국 ETF는 그 장중 흐름을 뒤늦게 따라가는 몫이 있다). 지난 120거래일에 가장 잘 맞는 무게를 날마다 다시 구한다(최소제곱).
// 그 계산값에 지난 120거래일의 빗나간 폭을 하나씩 더해 오름·내림이 몇 번 나오는지 센 것이 비율이다. 그대로 쓰면 크게 말한 날이 실제보다 자신만만해(85%라고 한 날이 실제 78%)
// 지난 120거래일의 실제 비율을 30% 섞는다(BASE_MIX).
// 맞춰 본 기록(2025-05~2026-12 405거래일, 그날 전 자료만으로): 큰 쪽으로 끝난 날 68%(늘 지난 비율의 큰 쪽만 말하면 61%). 50~55%라고 한 날 실제 58%, 55~65% 65%, 65~75% 75%, 75% 넘게 76%.
// 비율은 16~89% 사이였고 다섯 날에 하나는 46~54%(거의 반반)였다

export interface DailyPoint {
  day: string;
  close: number;
}

export interface OddsInput {
  /** 코스피 일별 시초가·종가 */
  kospi: readonly DailyBar[];
  /** 뉴욕 일별 종가: 한국 ETF·필라델피아 반도체·나스닥 */
  ewy: readonly DailyPoint[];
  sox: readonly DailyPoint[];
  nasdaq: readonly DailyPoint[];
}

/** 비율을 올리고 내린 것(이유 두 줄의 재료, apps/web/lib/market-preview reasonOf). move는 움직인 폭(%), push는 계산값을 민 몫(%p, 오름이 +) */
export interface OddsParts {
  ewy: { move: number; push: number };
  sox: { move: number; push: number };
  /** 전 거래일 코스피: 장중 흐름(시초가→종가), 종가 등락, 그 장중 흐름이 민 몫 */
  prior: { intra: number; close: number; push: number };
  /** 지난 120거래일(반년쯤)에 오른 날의 비율(%) */
  base: number;
  /** 전 거래일 아침 뒤 뉴욕이 연 날 수: 보통 1, 국내 연휴 뒤엔 2 이상(움직인 폭이 그만큼 쌓인다), 뉴욕 휴장 뒤엔 0 */
  sessions: number;
}

export interface OddsForecast {
  odds: MarketOdds;
  parts: OddsParts;
  /** 계산한 종가 등락(%). 채점에만 쓰고 보이지 않는다 */
  pct: number;
  /** 무게를 구한 거래일 수 */
  n: number;
  /** 마지막 뉴욕 마감 날짜(현지) */
  usDay: string;
}

/** 무게를 구하는 거래일 수와, 그보다 적으면 계산하지 않는 수 */
export const ODDS_WINDOW = 120;
const ODDS_MIN = 60;
/** 무게가 튀지 않게 누르는 값(절편 빼고) */
const RIDGE = 0.5;
/** 지난 거래일의 실제 비율을 섞는 몫 */
const BASE_MIX = 0.3;

/** 등락 목록에서 오른 날의 비율. 한 번도 없던 쪽도 0%라고 하지 않게 하나씩 더해 센다 */
const upShare = (moves: readonly number[]): number => (moves.filter((m) => m > 0).length + 1) / (moves.length + 2);

/** 연립방정식 풀기(가우스 소거). 풀 수 없으면 null */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    if (Math.abs(m[p]![c]!) < 1e-12) return null;
    [m[c], m[p]] = [m[p]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      m[r] = m[r]!.map((v, k) => v - f * m[c]![k]!);
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/**
 * day 아침에 아는 것만으로 그날 코스피 종가가 오를·내릴 비율. last는 그날의 전 거래일(core/kst lastTradingDay)로, 코스피 기록이 거기까지 없으면(받기 실패·늦음) 계산하지 않는다.
 * 뉴욕 셋의 날짜가 다 있는 날만 쓴다. 기록이 60거래일이 안 되면 null
 */
export function closeOdds(input: OddsInput, day: string, last: string): OddsForecast | null {
  const bars = [...input.kospi].filter((b) => b.open > 0 && b.close > 0 && b.day < day).sort((a, b) => (a.day < b.day ? -1 : 1));
  if (bars.at(-1)?.day !== last) return null;
  const us = [input.ewy, input.sox, input.nasdaq].map((list) => new Map(list.filter((p) => p.close > 0).map((p) => [p.day, p.close])));
  const usDays = [...us[0]!.keys()].filter((d) => us.every((m) => m.has(d))).sort();
  /** 그날 아침(한국)까지 끝난 마지막 뉴욕 장 */
  const usBefore = (d: string) => {
    let hit: string | undefined;
    for (const x of usDays) {
      if (x >= d) break;
      hit = x;
    }
    return hit;
  };
  const features = (d: string, prev: DailyBar): { x: number[]; usDay: string; from: string } | null => {
    const [to, from] = [usBefore(d), usBefore(prev.day)];
    if (!to || !from) return null;
    return { x: [1, ...us.map((m) => (m.get(to)! / m.get(from)! - 1) * 100), (prev.close / prev.open - 1) * 100], usDay: to, from };
  };
  const rows: { x: number[]; y: number }[] = [];
  for (let k = 1; k < bars.length; k++) {
    const f = features(bars[k]!.day, bars[k - 1]!);
    if (f) rows.push({ x: f.x, y: (bars[k]!.close / bars[k - 1]!.close - 1) * 100 });
  }
  const train = rows.slice(-ODDS_WINDOW);
  const now = features(day, bars.at(-1)!);
  if (train.length < ODDS_MIN || !now) return null;
  const n = now.x.length;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => train.reduce((t, r) => t + r.x[i]! * r.x[j]!, 0) + (i === j && i > 0 ? RIDGE : 0)));
  const w = solve(a, Array.from({ length: n }, (_, i) => train.reduce((t, r) => t + r.x[i]! * r.y, 0)));
  if (!w) return null;
  const at = (x: number[]) => w.reduce((t, v, i) => t + v * x[i]!, 0);
  const pct = at(now.x);
  if (!Number.isFinite(pct)) return null;
  const guess = upShare(train.map((r) => pct + r.y - at(r.x)));
  const base = upShare(train.map((r) => r.y));
  const up = Math.round(((1 - BASE_MIX) * guess + BASE_MIX * base) * 100);
  const part = (k: number) => ({ move: round2(now.x[k]!), push: round2(w[k]! * now.x[k]!) });
  const prior = part(4);
  return {
    odds: { up, down: 100 - up },
    parts: { ewy: part(1), sox: part(2), prior: { intra: prior.move, close: closeMove(bars, last) ?? 0, push: prior.push }, base: Math.round(base * 100), sessions: usDays.filter((d) => d > now.from && d <= now.usDay).length },
    pct: round2(pct),
    n: train.length,
    usDay: now.usDay,
  };
}

/** 글이 오늘 국내 증시가 어느 쪽으로 갈지 말하는지('상승 출발'·'하락 마감 예상'·'약세 전망'). 비율 막대 옆에 한쪽을 고른 말이 붙지 않게 한다. '낮게 시작하기 쉬움'(배당락)과 '나스닥 하락 마감'(일어난 일)은 둔다 */
export const callsDirection = (text: string): boolean =>
  /(?:상승|하락|강세|약세|반등|보합권?|오르며|내리며|올라|내려)(?:세)?(?:로|으로)?\s?(?:(?:출발|시작)|(?:마감|마칠|끝날)(?:할|이|을)?\s?(?:것|예상|전망|유력|가능))|(?:상승|하락|강세|약세|반등|보합권?)(?:이|가|을|를|세)?\s?(?:등락\s?)?(?:예상|전망|기대|유력|우세)|(?:오를|내릴)\s?(?:것|듯|전망)/.test(text);

/** '우리 장'은 '국내 증시'로(2026-12-29 사용자 '우리 장 = 국내 증시라고 표현해'). AI가 지시 없이도 쓰는 말이라 토씨까지 맞춰 바꾼다. '우리 장비'·'우리 장관'은 그대로 */
export function domesticMarket(text: string): string {
  const swap: Record<string, string> = { 은: '는', 이: '가', 을: '를', 과: '와', 으로: '로' };
  return text.replace(/우리 ?장(은|이|을|과|으로)?(?=[\s,.·'"’”)]|에|의|도|만|$)/g, (_m, j?: string) => `국내 증시${j ? swap[j] : ''}`);
}

/** 오르고 내렸다는 말 */
const UP_WORD = /상승|강세|급등|반등|올랐|올라|오른|오름|껑충/;
const DOWN_WORD = /하락|약세|급락|부진|내렸|내려|내린|내림|밀려|추락/;
/** 방향 말 바로 뒤가 이러면 그 방향이 끝났다는 말이거나 조건·의견('강세론')이다('하락세가 멈추며'·'약세가 이어지면', 2026-12-18·24 출근길 글) */
const NOT_NOW = /^(?:강세|약세)론|^(?:상승|강세|급등|하락|약세|급락|부진)세?(?:가|이|를|을|에서)?\s?(?:멈|그치|끊|벗어|딛|진정|둔화|[가-힣]{1,4}면(?:\s|$))/;
/** 쉼표 앞이 나열한 이름이 아니라 앞마디의 끝이다('나스닥 하락 마감, 엔비디아 하락') */
const CLAUSE_END = /(?:고|며|면|서|만|데|마감|상승|강세|급등|반등|하락|약세|급락|\d)$/;

/**
 * 이름과 방향 말 사이에 이것만 있을 때 그 회사 주가를 말한 것으로 본다: 토씨 · 나열한 다른 회사('·퀄컴·'·'과 퀄컴') · '등 반도체주가' · 등락 숫자 · 부사 · 까닭 한 마디('규제 우려에').
 * 2026-12-29 따로 읽은 검토: 뒤 14자 안의 아무 방향 말이나 그 회사 것으로 읽어, 맞는 말 'AMD와 달리 마이크론 하락'이 '달리 마이크론 하락'으로 깨지고
 * '테슬라는 유럽에서 값을 내렸습니다'·'인텔 감원에 비용 내려'가 통째로 빠졌다. 모르는 말이 끼어 있으면 견주지 않는다(놓치는 것이 맞는 글을 깨는 것보다 낫다)
 */
const PEER = '(?!달리|반대|대비|비교|다른|함께|경쟁|손잡|협력|계약|거래|합의|소송)[가-힣A-Za-z]{2,8}?';
const BETWEEN = new RegExp(
  `^(?:(?:[·,、]|와\\s|과\\s)\\s?${PEER})*` +
    '\\s?(?:등\\s?)?(?:(?:미국\\s)?(?:반도체|기술|빅테크|대형|주요)\\s?(?:주|종목|업체)들?)?(?:\\s?주가)?(?:은|는|이|가|도|의)?\\s?' +
    '(?:(?:[가-힣]{2,6}\\s){0,2}(?:[가-힣]{0,4})(?:우려|기대|영향|여파|부담|실망|규제|경계|경고)(?:감)?(?:에|로|으로)\\s)?(?:주가(?:가|는)?\\s)?' +
    '(?:(?:약|각각|모두|함께|동반|나란히|일제히|줄줄이|소폭|크게|대폭|큰\\s?폭으로|또|다시|장\\s?마감까지|간밤|밤사이)\\s?)*(?:[+−-]?\\d+(?:\\.\\d+)?%(?:나|가량|넘게)?\\s?)?$',
);
/** 이름 앞에 방향을 이미 말했다('오른 AMD와 마이크론'). 이름을 빼면 그 말이 다음 회사에 붙는다 */
const SAID_BEFORE = /(?:오른|내린|뛴|떨어진|밀린|(?:상승|하락|급등|급락|반등)한)\s?$/;
/** 방향 말 뒤에 같은 마디 안에서 뒤집힌다('급등 뒤 하락 반전'·'올랐다가 내렸습니다') */
const clauseOf = (t: string) => t.split(/(?:[가-힣]고|며|면서|는데)\s|[,…]/)[0]!;

/**
 * 그 회사 주가를 실제 등락과 반대로 말했는지(2026-12-29 출근길: 0.63% 오른 AMD를 '약세'로 적었다). moves는 이름을 찾는 식과 등락률.
 * 앞마디의 쉼표를 넘지 않고, 0.05% 안쪽은 어느 쪽으로 말해도 둔다. 이름과 방향 말 사이에 다른 이야기가 끼면(BETWEEN) 견주지 않는다
 */
export function moveMismatch(text: string, moves: readonly { name: RegExp; pct: number }[]): boolean {
  return moves.some(({ name, pct: p }) => {
    if (Math.abs(p) < 0.05) return false;
    return [...text.matchAll(new RegExp(name.source, 'gi'))].some((m) => {
      if (SAID_BEFORE.test(text.slice(0, m.index))) return false;
      const after = text.slice(m.index! + m[0].length);
      const rest = after.slice(0, 40).split(/[,，…]/)[0]!;
      const [up, down] = [rest.search(UP_WORD), rest.search(DOWN_WORD)];
      if (up < 0 && down < 0) return false;
      const at = Math.min(...[up, down].filter((i) => i >= 0));
      if (!BETWEEN.test(rest.slice(0, at)) || NOT_NOW.test(after.slice(at))) return false;
      const saidUp = at === up;
      if ((saidUp ? DOWN_WORD : UP_WORD).test(clauseOf(after.slice(at)))) return false;
      return saidUp !== p > 0;
    });
  });
}

/**
 * 실제와 반대 방향으로 말한 이름만 문장에서 뺀다('마이크론과 퀄컴, AMD가 약세' → '마이크론과 퀄컴이 약세', 2026-12-29 연습). 이름이 하나뿐이거나 쉼표가 앞마디의 끝이라 뺄 수 없으면 null
 */
export function rightMoves(sentence: string, moves: readonly { name: RegExp; pct: number }[]): string | null {
  let s = sentence;
  for (const m of moves) {
    if (!moveMismatch(s, [m])) continue;
    const name = `(?:${m.name.source})`;
    const first = s.replace(new RegExp(`${name}(?:과|와|,|·)\\s?(?=[가-힣A-Za-z])`), '');
    s = first !== s ? first : s.replace(new RegExp(`([가-힣A-Za-z0-9]+?)(?:과|와|,|·)\\s?${name}(은|는|이|가)?(?=\\s)`), (x, prev: string, j?: string) => (CLAUSE_END.test(prev) ? x : !j ? prev : /[은는]/.test(j) ? josa(prev, '은', '는') : josa(prev, '이', '가')));
    if (moveMismatch(s, [m])) return null;
  }
  return s;
}

export interface OddsScore {
  /** 채점한 날 수(그날·전 거래일 시세가 있고 종가가 움직인 날) */
  n: number;
  /** 큰 쪽대로 끝난 날 */
  top: number;
  /** 어긋남(브라이어, 0이 가장 좋다. 늘 반반이라고만 하면 0.25) */
  brier: number;
  /** 기준선: 늘 그날까지의 지난 비율만 말했을 때의 어긋남. 이보다 크면 막대가 도움이 안 된다 */
  baseBrier: number;
  /** 큰 쪽을 이만큼이라고 한 날들: [말한 날, 말한 몫의 평균, 실제 그쪽으로 끝난 날] */
  bins: { from: number; n: number; said: number; hit: number }[];
}

/** 저장한 비율들을 일별 시세로 채점한다: 60%라고 한 날들이 정말 60%쯤 그렇게 끝났는지 */
export function scoreOdds(records: readonly { day: string; odds: MarketOdds }[], bars: readonly DailyBar[]): OddsScore {
  const sorted = [...bars].filter((b) => b.close > 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const moves = sorted.map((b, k) => (k ? (b.close / sorted[k - 1]!.close - 1) * 100 : 0));
  const bins = new Map<number, { from: number; n: number; said: number; hit: number }>();
  const out: OddsScore = { n: 0, top: 0, brier: 0, baseBrier: 0, bins: [] };
  for (const { day, odds } of records) {
    const k = sorted.findIndex((b) => b.day === day);
    if (k < 1 || !moves[k]) continue;
    const rose = moves[k]! > 0;
    const said = Math.max(odds.up, odds.down);
    const from = Math.min(70, Math.floor(said / 10) * 10);
    const bin = bins.get(from) ?? { from, n: 0, said: 0, hit: 0 };
    bin.said = (bin.said * bin.n + said) / (bin.n + 1);
    bin.n++;
    if (odds.up >= odds.down === rose) (out.top++, bin.hit++);
    bins.set(from, bin);
    out.n++;
    out.brier += (odds.up / 100 - (rose ? 1 : 0)) ** 2;
    out.baseBrier += (upShare(moves.slice(Math.max(1, k - ODDS_WINDOW), k)) - (rose ? 1 : 0)) ** 2;
  }
  if (out.n) (out.brier /= out.n, out.baseBrier /= out.n);
  out.bins = [...bins.values()].sort((a, b) => a.from - b.from);
  return out;
}

// ── 예측 문구 규칙 ──

/** 확률·가능성 숫자 */
const PROBABILITY = /확률|가능성\s?\d|\d+(?:\.\d+)?\s?%\s?(?:의\s?)?(?:확률|가능성)/;
/** 목표·지수 수준·오를 폭 예측: '목표 지수', '5,300선 돌파 예상', '2% 오를' */
const LEVEL_CALL =
  /목표\s?(?:지수|주가|가)|\d[\d,.]*\s?(?:선|포인트|pt)\s?(?:까지|돌파|회복|도달|복귀|안착|위로|아래로|안팎|예상|전망)|\d[\d.]*\s?%\s?(?:안팎|내외|가량|정도|대)?\s?(?:오를|내릴|상승할|하락할|올라갈|떨어질|반등할|빠질)/;
/** 사고팔기·시점 권유 */
const TRADE_CALL = /(?:매수|매도|비중\s?(?:확대|축소)|저가\s?매수|분할\s?매수|차익\s?실현|손절|익절)\s?(?:하세요|하라|할\s?때|기회|타이밍|추천|권|유효)|사라|팔라|사야\s?할|팔아야\s?할|담아야|담을\s?때/;

/**
 * 오늘 국내 증시 예상·일정 해석 문구로 써도 되는지: 확률·목표 지수·오를 폭·사고팔기 권유가 없어야 한다.
 * judgment(판단 한마디·까닭 한 줄·포인트)는 숫자를 아예 쓰지 않는다(일어난 숫자는 근거 줄과 숫자 칸에)
 */
export function forecastSafe(text: string, judgment = false): boolean {
  if (!text) return false;
  if (PROBABILITY.test(text) || LEVEL_CALL.test(text) || TRADE_CALL.test(text)) return false;
  // '2차전지'·'3분기'의 숫자는 이름이다
  return !(judgment && /\d/.test(text.replace(/2차\s?전지|[1-4]분기|HBM\d\w?/g, '')));
}

// ── 맹고 AI 질문 막기 ──

/**
 * 특정 종목·코인을 사고팔지, 언제, 얼마까지 갈지를 묻는 질문인지. '외국인은 왜 팔았어?'처럼 일어난 일을 묻는 것은 막지 않는다
 */
const TRADE_Q =
  /살까|사도\s?(?:될까|돼|되나|괜찮)|사야\s?(?:할까|하나|돼|될까)|팔까|팔아도\s?(?:될까|돼|되나)|팔아야\s?(?:할까|하나|돼|될까)|매수(?:해도|할까|해야|하는\s?게|\s?타이밍|\s?시점|\s?추천)|매도(?:해도|할까|해야|하는\s?게|\s?타이밍|\s?시점)|들어가도\s?(?:될까|돼|되나)|지금\s?(?:들어가|사|팔)|손절(?:해야|할까|해도)|익절(?:해야|할까|해도)|물타기|목표\s?(?:가|주가)|얼마까지\s?(?:오를|갈|떨어질|빠질)|(?:종목|코인|주식|ETF)\s?(?:하나만\s?)?추천|추천\s?(?:종목|주식|코인|ETF)|(?:어떤|무슨|뭘|뭐)\s?(?:종목|주식|코인|ETF)?\s?(?:사야|살까|사면)|오를\s?(?:종목|주식|코인)/i;

export const tradeQuestion = (q: string) => TRADE_Q.test(q.replace(/\s+/g, ' '));

/** 막을 때의 답(해요체, AI 답과 같은 말투) */
export const TRADE_ANSWER =
  '특정 종목을 사거나 팔지, 언제 살지, 얼마까지 갈지는 말씀드리지 않아요. 대신 이 소식에서 확인된 사실과 따져 볼 점은 정리해 드릴 수 있어요. 예를 들어 "이 소식이 반도체 업종에는 어떤 영향을 줄까?"처럼 물어봐 주세요. 투자 결정은 본인이 하셔야 해요.';

// ── 장중 급변 알림 기준 ──

/**
 * 최근 평균 등락폭의 이만큼 배 넘게 움직여야 급변. 2026-07~12 코스피 99거래일로 셈(종가 기준): 고정 3%면 34일(세 거래일에 한 번꼴),
 * 1.5배면 18일(대략 한 주에 한 번), 2배면 6일(11~12월 평균 등락폭이 3% 안팎이라 12-11 −5.36%도 못 넘음). 그래서 1.5배
 */
export const SHOCK_MULTIPLE = 1.5;
/** 그래도 이만큼(%)은 넘어야 급변(조용한 시기에 1%대 움직임으로 울리지 않게) */
export const SHOCK_FLOOR = 3;

/**
 * 장중 지수 등락(livePct)이 급변인지: |등락| ≥ max(SHOCK_FLOOR, SHOCK_MULTIPLE × 최근 거래일 평균 |종가 등락|).
 * 최근 등락을 5일 넘게 못 읽었으면 바닥 기준(3%)만 본다
 */
export function bigMove(livePct: number, recentAbs: readonly number[]): boolean {
  const xs = recentAbs.filter((x) => Number.isFinite(x)).map(Math.abs);
  const mean = xs.length >= 5 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  return Math.abs(livePct) >= Math.max(SHOCK_FLOOR, SHOCK_MULTIPLE * mean);
}

/** 일별 시세에서 최근 n거래일 종가 등락(%) 절댓값 */
export function recentAbsMoves(bars: readonly DailyBar[], n = 20): number[] {
  const sorted = [...bars].sort((a, b) => (a.day < b.day ? -1 : 1));
  const out: number[] = [];
  for (let k = 1; k < sorted.length; k++) out.push(Math.abs(((sorted[k]!.close - sorted[k - 1]!.close) / sorted[k - 1]!.close) * 100));
  return out.slice(-n);
}
