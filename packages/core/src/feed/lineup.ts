import { DRIVERS, headlineBoost, HEADLINE_OUTLETS, isMarketHeadline, marketDriver } from './driver';
import { impactOf, KR_INDEX, US_INDEX } from './impact';
import { baseScore, type RankCandidate } from './rankFeed';

// 공통 브리핑의 소식 차례(2026-12-24 사용자 '경제 뉴스라고 하면 국내, 해외 특히 미국이랑 엮어서 보는 게 좋지 않나?' → 제안 뒤 '응 그렇게 진행해, 코인은 1개로').
// 12-15~24 공통 전 브리핑 상위 10개를 보니 밤사이 뉴욕 마감이 2~7번째에 묻혔고, 퇴근길엔 12-21~24 나흘 모두 그날 코스피 마감이 빠졌다(마감 기사는 있었다).
// 코인은 브리핑마다 2~4개(251개 중 45개, 거래소 지갑 이동·옵션 미결제약정 같은 잔소식), 건설사 기부·연탄·공정거래 평가 같은 홍보 글도 끼었다.
// 그래서 브리핑 앞자리(줄기)를 정해 두고 나머지만 점수로 채운다:
//   출근길: ① 밤사이 뉴욕 마감 ② 금리·물가·연준·환율 같은 큰 지표 ③ 오늘 우리 장에 닿는 소식
//   퇴근길(장이 열린 날): ① 오늘 코스피·코스닥 마감 ② 환율·금리
// 코인은 브리핑 하나에 하나까지(COIN_CAP), 홍보 글은 고르지 않는다. 판정은 제목·분류만 본다(순수 함수, 파이프라인 deliveries.ts commonFeed가 쓴다)

export type LineupSlot = 'am' | 'pm';
export type SpineKind = 'us-close' | 'macro' | 'kr-today' | 'kr-close' | 'fx-rates';

export interface LineupCandidate extends RankCandidate {
  /** 요약 분류(summaries.category). 요약 전이면 없다 */
  category?: string | null;
}

/** 브리핑 하나에 넣는 코인 소식 수(2026-12-24 사용자 '코인은 1개로') */
export const COIN_CAP = 1;

const COIN_TOPICS = new Set(['coin', 'bitcoin', 'ethereum', 'stablecoin', 'crypto-reg']);
const COIN_TITLE = /(비트코인|이더리움|리플|솔라나|도지코인|가상\s?자산|가상\s?화폐|암호\s?화폐|스테이블\s?코인|코인|업비트|빗썸|코인베이스|바이낸스|BTC|ETH|XRP|디지털\s?자산)/i;

/** 코인 소식인지: 요약 분류가 crypto거나, 코인 관심사가 크게 붙었거나, 제목에 코인 이름이 있다 */
export function isCoin(c: Pick<LineupCandidate, 'title' | 'topics' | 'category'>): boolean {
  if (c.category === 'crypto') return true;
  // 요약 전 분류는 임베딩이 붙인 것이라 법안 기사에 '가상자산 규제'가 붙는다: '반도체수출통제법'(언론사 12곳)이 crypto-reg 0.64로 코인 취급을 받아 앞자리에서 빠졌다(2026-12-27).
  // 제목이 증시 갈래면 제목만 본다
  if (marketDriver(c.title)) return COIN_TITLE.test(c.title ?? '');
  if (c.topics.some((t) => COIN_TOPICS.has(t.topicId) && t.relevance >= 0.6)) return true;
  return !!c.title && COIN_TITLE.test(c.title);
}

/**
 * 기업 홍보 글(기부·봉사·수상·인증·협약·공정거래 평가). 12-15~24 '롯데건설 연탄 8만 장', 'SK에코플랜트 CP 평가 AAA', '행복나눔목욕탕'이 브리핑에 들어갔다.
 * 지수 이름이 같이 있으면 시장 소식으로 본다
 */
const PROMO = /(기부|후원|봉사|연탄|김장|나눔|사회\s?공헌|수상(?!한)|시상|인증\s?(획득|취득)|우수\s?등급|자율\s?준수|CP\s?평가|업무\s?협약|협약식|협약\s?체결|캠페인|기념식|개소식|출범식|감사패|표창|장학금|성금|이웃\s?돕기|브랜드\s?대상|고객\s?만족)/i;

export function isPromo(title: string | null | undefined): boolean {
  return !!title && PROMO.test(title) && !KR_INDEX.test(title) && !US_INDEX.test(title);
}

/** 브리핑 하나에 넣는 '증시와 먼 소식' 수. 맨 뒤에 둔다 */
export const SIDE_CAP = 2;

/** 증시·금리·환율·기업 실적 이야기(이 말이 있으면 먼 소식으로 보지 않는다) */
const MARKET_WORD =
  /(증시|주가|주식|지수|상장|공모가|시총|실적|영업이익|매출\s?(증가|감소|호조)|배당|주주환원|자사주|유상증자|ETF|펀드|외국인\s?\d*\s?(거래일|순매)|기관.*순매|순매[수도]|국채|채권|회사채|금리|환율|달러|엔화|유로화|물가|GDP|성장률|고용|소비심리|수출|관세|무역|반도체|유가|금값|연준|한은|국민연금\s?(국내|해외)|신용등급|경기\s?(둔화|회복|침체))/i;
/** 사고·보안: 회사 손익이 아니라 개인정보·서비스 이야기 */
const INCIDENT = /(개인\s?정보|정보\s?유출|해킹|유출\s?추정|금융\s?사고|보이스\s?피싱|불법\s?사금융|개인정보위)/;
/** 생활 제도·요금·행정: 지원금·연금 인정·세제 혜택·보험료·임대·청약 */
const LIVING =
  /(출산|육아|산후|혼인|신혼|지원금|크레딧|실업급여|퇴직급여|상속인|자동납부|실손|보험료|통행료|휴게소|전기요금|취득세|종부세|세제\s?혜택\s?축소|전기차\s?(세제|보조금)|임대|청약|분양|재개발|재건축|재생사업|지하화|착공|주거\s?안정|공공기관.*이전|가구\s?(모집|공급)|장애인|할인\s?혜택|수리\s?신청)/;
/** 읽을거리: 지난 사례·인물·제품 */
const FEATURE = /(재조명|투자\s?사례|투자\s?비결|명언|부호\s?\d*|빌딩.*매각|CES|우주서|매뉴얼|후보추천위)/;

/**
 * 증시와 먼 소식인지(2026-12-26 점검 → 사용자 '새로 찾은 개선사항도 작업해'): 12-25 퇴근길 앵커가 전기차 세제·출산크레딧으로 열렸고(같은 목록에 '달러지수 4년 만 최대 상승률'),
 * 12-26 오전 앵커 네 꼭지 가운데 하나가 세관 웹 해킹, '이 밖에'가 클라우드 유출이었다. 이런 소식은 브리핑마다 SIDE_CAP개까지 맨 뒤에, 큰 제목·앞 흐름에는 쓰지 않는다(웹 insight-rules sideStoryRules).
 * 사고는 증시 말이 있어도 먼 소식(코인은 따로 COIN_CAP이 본다), 생활·읽을거리는 증시 말이 없을 때만
 */
export function isSideStory(c: Pick<LineupCandidate, 'title' | 'topics' | 'category'>): boolean {
  const t = c.title ?? '';
  if (!t || isCoin(c)) return false;
  if (INCIDENT.test(t) && !KR_INDEX.test(t) && !US_INDEX.test(t) && !/주가/.test(t)) return true;
  if (/젠슨\s?황|엔비디아|삼성전자|SK하이닉스/.test(t) && !/공개$/.test(t)) return false;
  if (LIVING.test(t)) return !KR_INDEX.test(t) && !US_INDEX.test(t) && !/주가|증시|금리|환율/.test(t);
  if (MARKET_WORD.test(t)) return false;
  return FEATURE.test(t) || c.category === 'society' || c.category === 'realestate';
}

/** 지수 등락을 말하는 말(마감 기사 고르기) */
const MOVE = /(마감|일제히|혼조|이틀째|사흘째|나흘째|닷새째|연속|랠리|급등|급락|반등|반락|하락|상승|약세|강세|최고치|최저치|올라|내려|떨어|밀려|↑|↓)/;
/** 마감 기사가 아닌 것: 장 시작·장중·선물, 전망·목표치, 상품·종목 이야기 */
const NOT_US_CLOSE = /(출발|개장|장중|선물|전망|목표|ETF|상장|편입|수익률|순매수|따져|분석|비밀|가능|만기)/;
const NOT_KR_CLOSE = /(출발|개장|장중|오전|장 초반|선물|전망|목표|ETF|상장|수익률|따져|가능|만기)/;

/** 밤사이 뉴욕 마감(출근길 첫 자리): 미국 지수 + 등락, 장 시작·전망 기사 아님, 12시간 안(쉬는 날 뒤 첫 출근길은 쉬는 사이 전체, maxAge) */
export function isUsClose(c: Pick<LineupCandidate, 'title' | 'ageHours'>, maxAge = 12): boolean {
  const t = c.title ?? '';
  return c.ageHours <= maxAge && US_INDEX.test(t) && MOVE.test(t) && !NOT_US_CLOSE.test(t);
}

/**
 * 오늘 우리 장 마감(퇴근길 첫 자리): 국내 지수 이름이 있고, 장이 끝난 15시 20분 뒤에 처음 보인 글.
 * 15시 20분 뒤 지수 기사는 거의 마감 기사라 '마감' 말이 없어도 본다('코스피, 외국인 매도에 2%대 하락…4000선 붕괴')
 */
export function isKrClose(c: Pick<LineupCandidate, 'title' | 'ageHours'>, date: string, now: Date): boolean {
  const t = c.title ?? '';
  // 등락 말이 있어야 마감 기사다('코스닥 체질 바꾸고 주가 누르기 막는다'가 퇴근길 첫 자리였다, 2026-12-26)
  if (!KR_INDEX.test(t) || NOT_KR_CLOSE.test(t) || !(MOVE.test(t) || /(붕괴|회복|돌파|사수|턱걸이|\d\s?%)/.test(t))) return false;
  const firstSeen = now.getTime() - c.ageHours * 3_600_000;
  return firstSeen >= Date.parse(`${date}T15:20:00+09:00`);
}

/** 큰 지표·정책: 연준·금리·물가·고용·국채·환율·한은·수출·성장률·관세 */
const MACRO = /(연준|FOMC|파월|기준\s?금리|금리\s?(인하|인상|동결)|소비자\s?물가|물가\s?지표|CPI|PCE|고용\s?(보고서|지표)|비농업|실업\s?(수당|률)|국채\s?(금리|수익률)|미\s?국채|국고채|환율|원[·/]?달러|달러\s?(강세|약세|인덱스)|한국은행|한은|금통위|무역\s?수지|수출\s?(실적|증가|감소|급증|급감)|GDP|성장률|관세)/i;
const FX_RATES = /(환율|원[·/]?달러|국고채|국채\s?(금리|수익률)|금리)/;

export function isMacro(c: Pick<LineupCandidate, 'title' | 'topics'>): boolean {
  if (c.title && MACRO.test(c.title)) return true;
  return c.topics.some((t) => t.topicId === 'macro' && t.relevance >= 0.7);
}

/** 오늘 우리 장에 닿는 소식(출근길 셋째 자리): 국내 지수·코스피·코스닥 소식, 어제 저녁 뒤(14시간 안), 어제 마감 기사 아님 */
export function isKrToday(c: Pick<LineupCandidate, 'title' | 'topics' | 'ageHours'>): boolean {
  if (c.ageHours > 14) return false;
  const t = c.title ?? '';
  if (/마감/.test(t)) return false;
  return KR_INDEX.test(t) || c.topics.some((x) => (x.topicId === 'kospi' || x.topicId === 'kosdaq') && x.relevance >= 0.7);
}

/** 브리핑마다 줄기 차례. 퇴근길은 장이 열린 날만 마감을 맨 앞에 */
export function spineKinds(slot: LineupSlot, marketOpen: boolean): SpineKind[] {
  if (slot === 'am') return ['us-close', 'macro', 'kr-today'];
  return marketOpen ? ['kr-close', 'fx-rates'] : ['fx-rates'];
}

function fits(kind: SpineKind, c: LineupCandidate, date: string, now: Date, usCloseHours?: number): boolean {
  if (isCoin(c) || isPromo(c.title)) return false;
  switch (kind) {
    case 'us-close':
      return isUsClose(c, usCloseHours);
    case 'kr-close':
      return isKrClose(c, date, now);
    case 'macro':
      // 지표·정책 말이 있어도 증시 갈래가 아니면 앞자리에 두지 않는다('한은→세종 지방이전', 2026-12-26)
      return c.ageHours <= 24 && isMacro(c) && !isUsClose(c) && !!marketDriver(c.title);
    case 'fx-rates':
      return c.ageHours <= 12 && !!c.title && FX_RATES.test(c.title) && !KR_INDEX.test(c.title) && !!marketDriver(c.title);
    case 'kr-today':
      return isKrToday(c) && !isUsClose(c) && !!marketDriver(c.title);
  }
}

/** 마감 기사는 '마감'이 제목에 있는 것을 먼저, 그다음 점수(출처·크기·새로움) */
function spineScore(kind: SpineKind, c: LineupCandidate): number {
  const closeWord = (kind === 'us-close' || kind === 'kr-close') && /마감/.test(c.title ?? '') ? 2 : 1;
  return closeWord * baseScore(c);
}

/**
 * 줄기 자리마다 후보를 좋은 순으로(앞 것이 요약에 실패하면 다음 것). 한 소식은 한 자리에만, exclude(이미 준 것·홍보)는 뺀다.
 * 자리마다 많아야 3개 후보
 */
export function spineCandidates<C extends LineupCandidate>(
  pool: readonly C[],
  slot: LineupSlot,
  opts: { date: string; now: Date; marketOpen: boolean; exclude: ReadonlySet<number>; /** 뉴욕 마감 기사를 이만큼(시간) 전까지 본다. 없으면 12 */ usCloseHours?: number },
): { kind: SpineKind; picks: C[] }[] {
  const used = new Set<number>();
  const out: { kind: SpineKind; picks: C[] }[] = [];
  for (const kind of spineKinds(slot, opts.marketOpen)) {
    const picks = pool
      .filter((c) => !opts.exclude.has(c.id) && !used.has(c.id) && fits(kind, c, opts.date, opts.now, opts.usCloseHours))
      .sort((a, b) => spineScore(kind, b) - spineScore(kind, a) || a.id - b.id)
      .slice(0, 3);
    for (const c of picks) used.add(c.id);
    out.push({ kind, picks });
  }
  return out;
}

/** 쉬는 날 뒤 첫 출근길에 넣는 '쉬는 사이 큰 소식' 수 */
export const REOPEN_CAP = 2;

/**
 * 쉬는 날(주말·휴장) 뒤 첫 출근길에 넣을, 우리 장이 멈춘 사이 나온 큰 증시 소식(2026-12-27 점검): 언론사 여러 곳이 다룬 소식을 큰 순서로.
 * 쉬는 날 브리핑은 알림이 없고 읽는 사람도 적은데(12-19~27 하루 1~5명), 월요일 출근길은 그 브리핑에 나온 소식을 '이미 준 것'으로 빼고 새로움(18시간)으로 골라
 * 금요일 밤~일요일에 나온 큰 소식('트럼프 칩통제법 서명')을 말하지 않았다. 지수 마감은 따로 앞자리(us-close)가 있고 기업 하나의 소식은 뺀다
 */
export function reopenCandidates<C extends LineupCandidate>(pool: readonly C[], opts: { sinceHours: number; outletsOf: (id: number) => number; exclude: ReadonlySet<number> }): C[] {
  const score = (c: C) => {
    const k = marketDriver(c.title);
    const major = impactOf(c) === 'major' ? 1.5 : 1;
    return (k ? DRIVERS[k].boost : 0) * headlineBoost(c.title, opts.outletsOf(c.id)) * major * (1 + 0.3 * Math.log(Math.max(1, c.size))) * Math.exp(-Math.max(0, c.ageHours) / 72);
  };
  return pool
    .filter((c) => {
      if (opts.exclude.has(c.id) || c.isVideo || c.ageHours > opts.sinceHours || isCoin(c) || isPromo(c.title) || isSideStory(c)) return false;
      const kind = marketDriver(c.title);
      return kind !== 'index' && opts.outletsOf(c.id) >= HEADLINE_OUTLETS && isMarketHeadline(c.title, opts.outletsOf(c.id));
    })
    .sort((a, b) => score(b) - score(a) || a.id - b.id);
}
