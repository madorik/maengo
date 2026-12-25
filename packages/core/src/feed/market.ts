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
