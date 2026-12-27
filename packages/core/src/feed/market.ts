import { plusDays, usEarlyCloses, usSummerTime } from '../calendar';
import { KR_INDEX, US_INDEX } from './impact';

// 시세·증시 마감 기사: 지수·환율·유가·코인·주가가 오르내린 소식. 지나면 틀린 정보라 주지 않는다(2026-10-23 사용자 결정 이틀, 2026-12-25부터 20시간).
// 하루 소식이 모자라 한 달 전까지 찾다가 10-15 '코스피 7.57% 급락'이 10-23 소식으로 나간 일이 있었다(배송 178건 중 이틀 넘은 묶음 35건).
// 대표 글 제목(요약이 있으면 요약 제목)만 보고 판정한다. 실적(순이익 68% 급증)·정책·재판처럼 지수가 없는 소식은 시세가 아니다.

/**
 * 시세 기사를 주는 최대 나이(묶음이 처음 보인 때부터). 브리핑은 하루 두 번이라 한 바퀴(출근길→다음 출근길) 안에 새 장이 열려 앞 시세는 지난 숫자가 된다.
 * 2026-12-25 사용자 '지난 소식이 다시 나오는 문제도 수정해': 48시간이라 12-24 06:10 '다우 5만선 회복'이 12-25 출근길에, 12-23 '나스닥 1.08% 하락'이 12-24 출근길에 나갔다 → 20시간
 */
export const MARKET_QUOTE_MAX_HOURS = 20;

const KO_MARKET = /(코스피|코스닥|나스닥|다우|S&P\s?500|증시|지수|닛케이|항셍|상하이종합|환율|원[·ㆍ/-]?달러|달러[·ㆍ/-]?원|엔화|비트코인|이더리움|리플|코인 시장|국제유가|유가(?!족|증권)|금값|금 시세|국채 금리|채권 금리|주가)/;
const KO_MOVE = /(마감|장중|개장|출발|상승|하락|급등|급락|폭등|폭락|반등|반락|약세|강세|혼조|보합|최고치|최저치|신고가|돌파|붕괴|랠리|\d+(\.\d+)?\s?%)/;
/**
 * 시세 이름이 분명할 때만 보는 움직임 말('비트코인 6만 달러선 하회'). '지수'만으로는 보지 않는다('소비자심리지수 회복'·'ISM 지수 예상치 상회'는 시세가 아니다, 2026-12-04 리뷰)
 */
const KO_PRICE = /(코스피|코스닥|나스닥|다우|S&P\s?500|닛케이|항셍|환율|원[·ㆍ/-]?달러|달러[·ㆍ/-]?원|비트코인|이더리움|리플|국제유가|금값|주가)/;
const KO_PRICE_MOVE = /(하회|상회|이탈|회복)/;
const KO_QUOTE = /(시황|시세|증시 마감|장 마감|마감 시황)/;
const EN_MARKET = /\b(stocks?|stock market|wall street|dow|nasdaq|s&p 500|futures|treasury yields?|bitcoin|btc|ether(eum)?|crypto market|oil prices?|crude|gold prices?)\b/i;
const EN_MOVE = /\b(close[sd]?|rall(y|ies)|slides?|slumps?|falls?|jumps?|surges?|soars?|tumbles?|drops?|gains?|rises?|sinks?|record high|today|\d+(\.\d+)?\s?%)/i;

export function isMarketQuote(title: string): boolean {
  return KO_QUOTE.test(title) || (KO_MARKET.test(title) && KO_MOVE.test(title)) || (KO_PRICE.test(title) && KO_PRICE_MOVE.test(title)) || (EN_MARKET.test(title) && EN_MOVE.test(title));
}

/** 지난 시세 기사인지(MARKET_QUOTE_MAX_HOURS, rankFeed가 뺀다). 제목을 모르면 빼지 않는다 */
export function isStaleMarketQuote(c: { ageHours: number; title?: string | null }): boolean {
  return !!c.title && c.ageHours > MARKET_QUOTE_MAX_HOURS && isMarketQuote(c.title);
}

const COIN = /(비트코인|이더리움|리플|솔라나|도지코인|코인 시세|가상자산 시세)/;
/** 상징선·기록: 작은 등락이어도 이슈가 되는 시세 */
const COIN_LANDMARK = /(탈환|돌파|붕괴|사상 최고|최고치|최고가|최저치|최저가|선\s?(?:회복|이탈|하회|상회))/;
const COIN_STRONG = /(급락|급등|폭락|폭등|패닉|쇼크|추락|폭주)/;
/** 이슈 분석에 올리는 코인 등락의 최소 크기(%) */
export const COIN_ISSUE_MOVE = 5;

/**
 * 이슈 분석(오늘의 이슈 줄)에 올리지 않는 코인 시세 기사: 코인 값이 조금 오르내린 것.
 * 2026-12-25 사용자 '비트코인 1시간 등락은 이슈에서 빼줘': 공통 브리핑 미리 보기에 '비트코인 4만8276달러, 24시간 전보다 2.43% 상승'이 '비트코인 상승폭 축소'(최근 1시간 하락) 이슈로 올라왔다.
 * 코인은 장 마감이 없어 시간마다 시세 기사가 나온다. 제목의 등락이 COIN_ISSUE_MOVE% 넘거나 상징선·최고·최저면 이슈로 둔다. 숫자 없이 급락·폭등이면 둔다.
 * 오늘 소식 목록에서는 빼지 않는다(이슈 분석만)
 */
export function isMinorCoinTick(title: string): boolean {
  if (!COIN.test(title) || !isMarketQuote(title) || COIN_LANDMARK.test(title)) return false;
  const moves = [...title.matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => Number(m[1]));
  return moves.length ? moves.every((x) => x < COIN_ISSUE_MOVE) : !COIN_STRONG.test(title);
}

const H = 3_600_000;
const KST = 9 * H;
/** 국내 장이 끝나 마감 기사가 나오기 시작하는 때(15:20)와 밤사이 뉴욕 장의 처음(22:00). 한국 시각 */
const KR_CLOSE = 15 * H + 20 * 60_000;
const US_OPEN = 22 * H;
/** 뉴욕 마감 기사가 나오기 시작하는 때(그날 새벽, 10분 먼저): 겨울 6시·여름 5시, 단축장은 3시(12-25 새벽 3시 20분에 '일제히 상승 마감'이 나왔다) */
const usClose = (date: string): number => {
  const ny = plusDays(date, -1);
  return (usEarlyCloses(Number(ny.slice(0, 4))).includes(ny) ? 3 : usSummerTime(ny) ? 5 : 6) * H - 10 * 60_000;
};
/** 장이 따로 없는 시세(코인·환율·유가)를 같은 소식으로 볼 때 차이(시간) */
const QUOTE_SPAN = 12 * H;

/** 국내·미국 지수 말고 날마다 값이 나오는 것. '주가'·'시세차익'은 회사·부동산 소식에도 나와 보지 않는다 */
const DAILY_QUOTE = /(비트코인|이더리움|리플|솔라나|닛케이|항셍|상하이종합|[日中]\s?증시|(?:일본|중국|대만|아시아|유럽)\s?증시|환율|원[·ㆍ/-]?달러|달러[·ㆍ/-]?원|엔화|유가(?!족|증권)|금값|금 시세|국채 금리|시황|시세\s?브리핑)/;

/** 어느 시장의 시세 기사인지. 국내 지수가 나오면 국내다('美증시 하락에도 코스피, 5200선 회복'). 시세 기사가 아니면 null */
export function quoteMarket(title: string): 'kr' | 'us' | 'other' | null {
  // 사이드카·서킷브레이커는 등락 말이 없어도 그 장의 소식이다
  if (!isMarketQuote(title) && !(KR_INDEX.test(title) && /(사이드카|서킷\s?브레이커)/.test(title))) return null;
  if (KR_INDEX.test(title)) return 'kr';
  if (US_INDEX.test(title) && !/(비트코인|이더리움|코인)/.test(title)) return 'us';
  return DAILY_QUOTE.test(title) ? 'other' : null;
}

/**
 * 시세 기사가 말하는 장의 때(ms, from 이상 to 미만). 이때 처음 나온 묶음에만 붙는다. 시세 기사가 아니면 null(때를 따지지 않음).
 * 날마다 같은 말로 나오는 시세 기사는 벡터가 거의 같아, 다른 날·다른 장의 기사가 한 묶음이 됐다(2026-12-27 확인):
 * 12-18 마감 기사 셋이 12-17 마감·12-18 아침 출발 기사와 한 묶음이 돼 대표 제목이 '코스피, 0.2% 하락 출발'이었고, 그날 퇴근길에 마감 소식이 빠졌다.
 * 12-16 '양 시장 동시 매수 사이드카'는 나흘 전 사이드카와 같은 소식으로 합쳐져 사라졌다.
 */
export function quoteWindow(title: string, at: number): { from: number; to: number } | null {
  const market = quoteMarket(title);
  if (!market) return null;
  if (market === 'other') return { from: at - QUOTE_SPAN, to: at + QUOTE_SPAN + 1 };
  const day = Math.floor((at + KST) / (24 * H)) * 24 * H - KST;
  const t = at - day;
  if (market === 'kr') return t < KR_CLOSE ? { from: day, to: day + KR_CLOSE } : { from: day + KR_CLOSE, to: day + 24 * H };
  const date = new Date(day + KST).toISOString().slice(0, 10);
  const close = day + usClose(date);
  if (at < close) return { from: day - 24 * H + US_OPEN, to: close };
  return t < US_OPEN ? { from: close, to: day + US_OPEN } : { from: day + US_OPEN, to: day + 24 * H + usClose(plusDays(date, 1)) };
}

/** 두 소식(제목·처음 나온 때)이 시장과 장까지 같은지. 하나라도 시세 기사면 서로의 때 안에 있어야 한다 */
export function sameSession(a: { title: string; at: number }, b: { title: string; at: number }): boolean {
  const [ma, mb] = [quoteMarket(a.title), quoteMarket(b.title)];
  if (ma && mb && ma !== mb) return false;
  const inside = (x: { title: string; at: number }, y: { at: number }) => {
    const w = quoteWindow(x.title, x.at);
    return !w || (w.from <= y.at && y.at < w.to);
  };
  return inside(a, b) && inside(b, a);
}
