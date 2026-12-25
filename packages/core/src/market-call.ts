// 오늘의 증시 예상 기록·채점, 예측 문구 규칙, 종목 매매 질문 막기, 급변 알림 기준(2026-12-25 사용자 '모두 다 해':
// 맹고-문서/reports/맹고 새 방향 투자자 요구 기능.md 제안 1·4·5).
// - 아침 예상은 바로 열지 않고 약 20거래일 숨긴 채 기록·채점한다. 기준선 셋('언제나 보합권'·'전날 방향 그대로'·'한국 ETF 방향 그대로')을 이기면 연다(PREVIEW_PUBLIC).
//   채점은 시초가가 전 거래일 종가 대비 몇 %였는지(시초 갭)로 본다. 보합권 띠(FLAT_BAND)는 공개 전에 최근 시초 갭 분포를 보고 못 박는다(apps/web/scripts/preview-score.ts가 띠별로 보여 준다).
// - 예측 문구에는 지수 수준·목표·확률·사라·팔라를 쓰지 않는다(forecastSafe). 일어난 숫자(뉴욕 마감 등락)는 근거로 쓸 수 있다.
// - 맹고 AI 질문이 특정 종목을 사고팔지·언제·얼마까지를 물으면 AI를 부르지 않고 정해진 답을 한다(tradeQuestion). 양방향·유료 기능이라 가장 가까운 규제 위험이다.
// - 장중 급변 알림은 기사 제목(3% 넘는 급락·급등)만 보지 않고 실제 지수 등락이 최근 20거래일 평균 등락폭의 1.5배를 넘을 때만 보낸다(bigMove). 사이드카·서킷브레이커는 그대로 보낸다.

/** 오늘의 증시 예상을 화면·앵커·퇴근길 점검에 보일지. 숨긴 동안에도 출근길마다 만들어 저장하고(채점 재료) 퇴근길에 채점해 둔다 */
export const PREVIEW_PUBLIC = false;

/** 보합권 띠(%): 시초 갭이 ±이 안이면 보합권 출발. 2026년 코스피 일간 변동성이 커 ±0.3%는 거의 모든 날을 상승·하락으로 만든다(보고서 제안 1) */
export const FLAT_BAND = 0.5;

export type CallDir = 'up' | 'down' | 'flat';

export const dirOf = (pct: number, band = FLAT_BAND): CallDir => (pct >= band ? 'up' : pct <= -band ? 'down' : 'flat');

/** 일별 시세 한 줄(코스피, 네이버 증권 일별 시세) */
export interface DailyBar {
  day: string;
  open: number;
  close: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** day의 시초 갭(전 거래일 종가 대비 %)·종가 등락(%)·장중 등락(시초가 대비 종가 %). 그날이나 전 거래일 값이 없으면 null */
export function dayMove(bars: readonly DailyBar[], day: string): { gap: number; close: number; intraday: number } | null {
  const sorted = [...bars].filter((b) => b.open > 0 && b.close > 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const k = sorted.findIndex((b) => b.day === day);
  if (k < 1) return null;
  const prev = sorted[k - 1]!.close;
  const today = sorted[k]!;
  return { gap: round2(((today.open - prev) / prev) * 100), close: round2(((today.close - prev) / prev) * 100), intraday: round2(((today.close - today.open) / today.open) * 100) };
}

/** 퇴근길에 남기는 아침 예상 점검(화면은 PREVIEW_PUBLIC일 때만) */
export interface MorningCheck {
  /** 아침 예상 한마디('코스피 상승 출발 예상') */
  call: string;
  dir: CallDir;
  /** 시초 갭(%) */
  gap: number;
  /** 종가 등락(%) */
  close: number;
  actual: CallDir;
  hit: boolean;
  band: number;
}

export function morningCheck(preview: { call: string; dir: CallDir }, bars: readonly DailyBar[], day: string, band = FLAT_BAND): MorningCheck | null {
  const m = dayMove(bars, day);
  if (!m || !preview.call) return null;
  const actual = dirOf(m.gap, band);
  return { call: preview.call, dir: preview.dir, gap: m.gap, close: m.close, actual, hit: actual === preview.dir, band };
}

const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`;
const DIR_WORD: Record<CallDir, string> = { up: '상승', down: '하락', flat: '보합권' };

/** '아침 예상 상승 출발 → 실제 +0.82% 상승 출발, 맞음' (보합권은 띠 안이라 '보합권 출발') */
export function checkLine(c: MorningCheck): string {
  const said = c.call.replace(/^코스피\s?/, '').replace(/\s?예상$/, '');
  return `아침 예상 ${said} → 실제 ${pct(c.gap)} ${DIR_WORD[c.actual]} 출발, ${c.hit ? '맞음' : '빗나감'}`;
}

/** 채점 재료 하루치: 그날 아침 예상 방향과 밤사이 한국 ETF 등락(없으면 null) */
export interface CallRecord {
  day: string;
  dir: CallDir;
  ewy: number | null;
}

export interface CallScore {
  /** 채점한 날 수(그날·전 거래일 시세가 있는 날) */
  n: number;
  band: number;
  /** 맹고 예상이 맞은 날 */
  mango: number;
  /** 기준선: 언제나 보합권 */
  flat: number;
  /** 기준선: 전 거래일 종가 등락 방향 그대로 */
  prev: number;
  /** 기준선: 밤사이 한국 ETF 방향 그대로(한국 ETF 값이 있는 날만 셈, 없으면 틀린 것으로) */
  ewy: number;
  /** 상승 출발 예상일 가운데 종가가 시초가보다 낮았던 날 / 상승 출발 예상일 */
  upFaded: [number, number];
}

/** 예상 기록들을 일별 시세로 채점한다(같은 띠로 기준선 셋도) */
export function scoreCalls(records: readonly CallRecord[], bars: readonly DailyBar[], band = FLAT_BAND): CallScore {
  const out: CallScore = { n: 0, band, mango: 0, flat: 0, prev: 0, ewy: 0, upFaded: [0, 0] };
  const sorted = [...bars].sort((a, b) => (a.day < b.day ? -1 : 1));
  for (const r of records) {
    const m = dayMove(sorted, r.day);
    if (!m) continue;
    const actual = dirOf(m.gap, band);
    out.n++;
    if (r.dir === actual) out.mango++;
    if (actual === 'flat') out.flat++;
    const k = sorted.findIndex((b) => b.day === r.day);
    const before = k >= 2 ? dayMove(sorted, sorted[k - 1]!.day) : null;
    if (before && dirOf(before.close, band) === actual) out.prev++;
    if (r.ewy != null && dirOf(r.ewy, band) === actual) out.ewy++;
    if (r.dir === 'up') {
      out.upFaded[1]++;
      if (m.intraday < 0) out.upFaded[0]++;
    }
  }
  return out;
}

/** 시초 갭 크기(절댓값 %)의 분포: 띠를 정할 때 본다. [중앙값, 상위 25%] */
export function gapSpread(bars: readonly DailyBar[]): { n: number; median: number; p75: number } {
  const sorted = [...bars].sort((a, b) => (a.day < b.day ? -1 : 1));
  const gaps = sorted
    .slice(1)
    .map((b) => dayMove(sorted, b.day)?.gap)
    .filter((g): g is number => g != null)
    .map(Math.abs)
    .sort((a, b) => a - b);
  const at = (q: number) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))]! : 0);
  return { n: gaps.length, median: at(0.5), p75: at(0.75) };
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
 * 오늘의 증시 예상·일정 해석 문구로 써도 되는지: 확률·목표 지수·오를 폭·사고팔기 권유가 없어야 한다.
 * judgment(판단 한마디·까닭 한 줄)는 숫자를 아예 쓰지 않는다(일어난 숫자는 근거 줄과 숫자 칸에)
 */
export function forecastSafe(text: string, judgment = false): boolean {
  if (!text) return false;
  if (PROBABILITY.test(text) || LEVEL_CALL.test(text) || TRADE_CALL.test(text)) return false;
  return !(judgment && /\d/.test(text));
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
