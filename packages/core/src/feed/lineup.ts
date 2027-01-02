import { BOJ_DECISIONS, BOK_RATE_DECISIONS, FOMC_DECISIONS, plusDays } from '../calendar';
import { DRIVERS, headlineBoost, HEADLINE_OUTLETS, isForecast, isMarketHeadline, marketDriver, US_JOBS } from './driver';
import { impactOf, KR_INDEX, US_INDEX } from './impact';
import { isMarketQuote } from './market';
import { baseScore, type RankCandidate } from './rankFeed';

// 공통 브리핑의 소식 차례(2026-12-24 사용자 '경제 뉴스라고 하면 국내, 해외 특히 미국이랑 엮어서 보는 게 좋지 않나?' → 제안 뒤 '응 그렇게 진행해, 코인은 1개로').
// 12-15~24 공통 전 브리핑 상위 10개를 보니 밤사이 뉴욕 마감이 2~7번째에 묻혔고, 퇴근길엔 12-21~24 나흘 모두 그날 코스피 마감이 빠졌다(마감 기사는 있었다).
// 코인은 브리핑마다 2~4개(251개 중 45개, 거래소 지갑 이동·옵션 미결제약정 같은 잔소식), 건설사 기부·연탄·공정거래 평가 같은 홍보 글도 끼었다.
// 그래서 브리핑 앞자리(줄기)를 정해 두고 나머지만 점수로 채운다:
//   출근길: ① 밤사이 뉴욕 마감 ② 금리·물가·연준·환율 같은 큰 지표 ③ 오늘 국내 증시에 닿는 소식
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

/**
 * 다음에 요약해 볼 묶음(차례대로 room개까지). 코인은 남은 몫(coinsLeft)만큼만 담고 나머지는 요약하지 않고 건너뛴다
 * (2026-12-27 점검: 12-26·27 출근길에 코인을 여덟 개씩 요약해 놓고 하나만 쓰거나 다 버렸다 — 비용도 들고 07:10 브리핑도 그만큼 늦었다)
 */
export function nextBatch<R>(ranked: readonly R[], from: number, room: number, coin: (r: R) => boolean, coinsLeft: number): { batch: R[]; next: number } {
  const batch: R[] = [];
  let i = from;
  let coins = 0;
  while (i < ranked.length && batch.length < room) {
    const r = ranked[i++]!;
    if (coin(r) && ++coins > coinsLeft) continue;
    batch.push(r);
  }
  return { batch, next: i };
}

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
// '무연탄'은 연탄 나눔이 아니다: '트럼프, 무연탄 수입에 100% 관세…한국은 15%'(언론사 여섯 곳)가 기부 소식으로 빠지고 있었다(2026-12-27)
const PROMO = /(기부|후원|봉사|(?<!무)연탄|김장|나눔|사회\s?공헌|수상(?!한)|시상|인증\s?(획득|취득)|우수\s?등급|자율\s?준수|CP\s?평가|업무\s?협약|협약식|협약\s?체결|캠페인|기념식|개소식|출범식|감사패|표창|장학금|성금|이웃\s?돕기|브랜드\s?대상|고객\s?만족)/i;

/** 금융상품 홍보: 자산운용사의 상장지수펀드 상장·출시, 로보어드바이저(12-21 퇴근길 연습에 "삼성액티브운용, 'KoAct 미국S&P액티브' 22일 상장"이 들어왔다. 이름에 지수가 있어 시장 소식으로 봤다) */
const PRODUCT = /(?:운용|KODEX|TIGER|KoAct|HANARO|KIWOOM|TIMEFOLIO|\bACE\b|\bRISE\b|\bPLUS\b)[^…]{0,50}(?:상장(?!\s?폐지|폐지)|출시|순자산\s?\S{0,8}\s?(?:돌파|증가|급증|불어)|ETF\s?(?:전략|라인업|시리즈))|로보어드바이저|일임\s?서비스/;

/**
 * 투자 상품 권하기·재테크 안내: 무엇에 넣으라는 기사지 시장 소식이 아니다. 2026-12-27 퇴근길 소식 열 개에 '“매수 아닌 고배당 예금 가입” … 삼전닉스 반토막으로 흘린 눈물 닦아주는 ETF'가
 * '고배당 해외 ETF의 분산 투자와 위험 소개'로 들어왔다(운용사 이름·상장·출시가 없어 PRODUCT에 안 걸렸다). 자금 유입·유출, 당국 규제·상장폐지, 통계(역대 최대·돌파), 배당 막차는 시장 소식이라 남긴다
 */
const NEST = /(ETF|펀드|적금|예금|저축|ISA|TDF|IRP|연금|커버드콜|배당주|포트폴리오|재테크|절세|노후|은퇴|목돈|분산\s?투자)/;
const PITCH =
  /(닦아\s?주는|지켜\s?준다|지쳤다면|대안$|추천하는|활용법|고르는\s?법|투자법|투자\s?(?:전략$|가이드|4분법)|굴려\s?보니|자산\s?배분|재테크|절세|노후\s?(?:준비|월세|파산|자산|자금\s?\d)|월세\s?번다|혹하지|낭패|쏠쏠|똑똑한|1억\s?만드는|유리하다|절반은|세후\s?수익률|경품|머니\s?컨설팅|배짱\s?편한\s?은퇴)/;
const FLOW = /(순유[입출]|순자산|순매[수도]|유[입출]세|상장\s?폐지|상폐|금감원|금융위|당국|규제|심사|역대|사상\s?(?:첫|최대|최고)|중도인출|적립금|이탈|배당락|배당\s?(?:받으려면|기준일)|국민연금|국민성장펀드|기준금리|불완전\s?판매|코스피\s?수급|거래일\s?남|광고)/;
export const isPitch = (title: string | null | undefined): boolean => !!title && NEST.test(title) && PITCH.test(title) && !FLOW.test(title);

/**
 * 한 사람이 무엇을 사고팔았다·사라는 글과 종목 고르기 글. 맹고는 사라 팔라 하지 않는데(ADVICE_TO), 2026-12-27 퇴근길 넷째가 '크레이머, 엔비디아 보유분 30% 넘게 팔고 스페이스X 장기 보유 권고'였고
 * 12-28 출근길 다섯째가 '가치투자자 최광욱 "삼전닉스 고점 버블 아냐"'였다. 제목에 증시 말이 있어 시장 소식으로 봤다(12-28 점검, 2주치 실제 제목으로 고름).
 * 외국인·기관·국민연금이 산 것, 당국이 단속한 것은 시장 소식이라 남긴다
 */
const TIP_SERIES = /초고수|\d\s?%\s?(?:고수|동향)|MK시그널|InvestingPro|고수\s?PICK|오늘\s?나온\s?보고서|투자\s?고수|추천\s?후\s?상승률/;
const GURU = /(버핏|버리(?=[\s,"”'’…]|$)|크레이머|애크먼|아이칸|달리오|하워드\s?막스|캐시\s?우드|피터\s?린치|투자의\s?귀재|가치\s?투자|투자\s?대가|구루|고수(?=[의가는들\s,"”…]|$)|족집게|슈퍼\s?개미|펀드\s?매니저|(?:^|[\s…”"’'])(?:美|미|日|미국|월가)?\s?전문가(?=[가의들\s,"”…]|$))/;
const GURU_SAYS = /(사라|팔았|팔고|담았|담은|매수|매도|베팅|돈\s?걸|롱\s?포지션|숏\s?치|유리|비결|비밀|원칙|통찰|조언|교훈|처방|쓴소리|기회|투자\s?(?:기준|전망|전략|실패|사례|심리)|더\s?갈|더\s?간다|종목|추천|이렇게\s?했다|꼽은|안\s?맞아|옵션\s?보유|1억)/;
const PICKS = /(?:이|그)\s?(?:주식|종목)[’'”"]?\s?(?:사라|담아라|주목|은\?|은$)|종목\s?보니|유망주|톱\s?픽|(?:주목할|눈여겨\s?볼)\s?(?:만한\s?)?(?:종목|업종|투자처|주식)|(?:꽂힌|톱|대박)\s?종목|종목(?:은|이)?\s?따로|투자\s?기회\s?제시|(?:매수|저가\s?매수|줍줍)\s?(?:기회|타이밍|적기)|하나만\s?산다면|투자처로?\s?(?:꼽|어디)|투자\s?포트폴리오|꼽은\s?종목|주식\s?앱\s?지워|따라\s?(?:팔|사)(?:아야|야)/;
const TIP_NEWS = /(외국인|기관|국민연금|연기금|개인\s?순매|당국|금감원|금융위|단속|규제|제재|혐의|사기|실형|유산|유언|별세|수출\s?통제|반격)/;
export const isTip = (title: string | null | undefined): boolean =>
  !!title && (TIP_SERIES.test(title) || (!TIP_NEWS.test(title) && ((GURU.test(title) && GURU_SAYS.test(title)) || PICKS.test(title))));

export function isPromo(title: string | null | undefined): boolean {
  if (title && (PRODUCT.test(title) || isPitch(title) || isTip(title))) return true;
  return !!title && PROMO.test(title) && !KR_INDEX.test(title) && !US_INDEX.test(title);
}

/** 브리핑 하나에 넣는 '증시와 먼 소식' 수. 맨 뒤에 둔다 */
export const SIDE_CAP = 2;

/** 증시·금리·환율·기업 실적 이야기(이 말이 있으면 먼 소식으로 보지 않는다) */
const MARKET_WORD =
  /(증시|주가|주식|지수|상장|공모가|시총|실적|영업이익|매출\s?(증가|감소|호조)|배당|주주환원|자사주|유상증자|ETF|펀드|외국인\s?\d*\s?(거래일|순매)|기관.*순매|순매[수도]|국채|채권|회사채|금리|환율|달러|엔화|유로화|물가|GDP|성장률|고용|소비심리|수출|관세|무역|반도체|유가|금값|연준|한은|국민연금\s?(국내|해외)|신용등급|경기\s?(둔화|회복|침체))/i;
/** 집 이야기: 분양·청약·재건축·전셋값 */
const HOUSING = /(분양|청약|재건축|재개발|아파트|오피스텔|빌라|다세대|전셋값|전세\s?(?:사기|시장|매물)|집값|주택\s?(?:공급|시장|매매|거래)|임대주택|공공임대|안심주택|입주\s?(?:물량|예정|모집)|미리내집|행복주택|매입임대|장기전세|신혼\s?희망|\d\s?(?:세대|가구)\s?(?:공급|모집)|분담금|초과이익\s?환수|재초환|정비사업|부동산)/;
/**
 * 집 이야기만 하는 소식(2026-12-24 사용자 '부동산 빼줘'). 요약한 뒤에야 분류로 걸러져(core/sections focusFactor) 후보 끝자리에서 요약만 하고 버리거나,
 * 증시 소식이 모자란 주말엔 섞여 나갈 수 있었다(2026-12-27 점검: 일요일 오후 후보에 '민간아파트 분양 18만 호'·'재건축의 역설'). 금리·소비심리·건설주처럼 증시 말이 있으면 남긴다
 */
export function isHousing(title: string | null | undefined): boolean {
  return !!title && HOUSING.test(title) && !MARKET_WORD.test(title) && !KR_INDEX.test(title) && !US_INDEX.test(title) && !/건설(?:주|사)|은행|대출|경기|영업익|순익|수주|적자|흑자|PF|사옥|부동산\s?(?:매각|신탁)/.test(title);
}

/** 글 속 집값 이야기 */
const HOUSING_SAID = /(집값|주택\s?(?:가격|매매)|아파트\s?(?:값|가격|매매)|전셋?값|전월세|매매가격)/;
/**
 * 경제 지표 소식에 끼어 있는 집값 문장을 AI에 넘기기 전에 뺀다(2026-12-28). 부동산은 다루지 않는데(2026-12-24 사용자 '부동산 빼줘') 소비심리 소식을 넘기면
 * 세 번에 두 번은 사실·핵심 줄을 '주택가격전망지수 12포인트 하락한 106'으로 골랐다. 재검토가 핵심 줄만 빼서 줄 제목과 사실이 어긋난 채 남았다.
 * 제목부터 집값 이야기인 소식은 그대로 둔다(고르기에서 거른다). 다 빠지면 원래 글. 글 화면은 그대로다
 */
export function withoutHousing<T extends { title: string; short: string; body: string[] }>(x: T): T {
  if (HOUSING_SAID.test(x.title.split(/,(?!\d{3})\s?|…|···/)[0] ?? '')) return x;
  const sentences = (t: string) => t.split(/(?<=[.?!])\s+/).filter(Boolean);
  // 숫자의 쉼표('1,000명')에서는 자르지 않는다. 짧은 요약은 명사로 끝나는 마디라 마디만, 본문은 문장째
  const short = sentences(x.short)
    .map((t) => (HOUSING_SAID.test(t) ? t.replace(/[.]$/, '').split(/,\s/).filter((c) => !HOUSING_SAID.test(c)).join(', ') : t))
    .filter(Boolean)
    .map((t) => (/[.?!]$/.test(t) ? t : `${t}.`))
    .join(' ');
  const body = x.body.map((p) => sentences(p).filter((t) => !HOUSING_SAID.test(t)).join(' ')).filter(Boolean);
  const title = x.title.replace(/(?:,(?!\d{3})\s?|…|···)(?:[^,…·]|,(?=\d{3})|(?<!·)·(?!·))*/g, (m) => (HOUSING_SAID.test(m) ? '' : m));
  return { ...x, title, short: short || x.short, body: body.length ? body : x.body };
}

/** 사고·보안·회사 안 추문: 회사 손익이 아니라 개인정보·서비스·사람 이야기(12-14 출근길 연습 열째가 'GC녹십자 계열사 대표, 직원들에 폭언 논란'이었다) */
const INCIDENT = /(개인\s?정보|정보\s?유출|해킹|유출\s?추정|금융\s?사고|보이스\s?피싱|불법\s?사금융|개인정보위|폭언|막말|갑질|성희롱|성추행|폭행|음주\s?운전|마약)/;
/** 생활 제도·요금·행정: 지원금·연금 인정·세제 혜택·보험료·임대·청약 */
const LIVING =
  /(출산|육아|산후|혼인|신혼|지원금|크레딧|실업급여|퇴직급여|상속인|자동납부|실손|보험료|통행료|휴게소|전기요금|취득세|종부세|세제\s?혜택\s?축소|전기차\s?(세제|보조금)|임대|청약|분양|재개발|재건축|재생사업|지하화|착공|주거\s?안정|공공기관.*이전|가구\s?(모집|공급)|장애인|할인\s?혜택|수리\s?신청)/;
/** 읽을거리: 지난 사례·인물·제품 */
const FEATURE = /(재조명|투자\s?사례|투자\s?비결|명언|부호\s?\d*|빌딩.*매각|CES|우주서|매뉴얼|후보추천위)/;

/** 증권사·투자은행이 종목 하나의 목표주가·투자의견을 낸 글(12-16 출근길 연습 여섯째 'JP모건, 마이크로소프트 목표가 625달러 유지⋯47% 상승 여력'). 증시 전체 이야기가 아니고 사라는 말로 들리기 쉽다 */
const TARGET_PRICE = /목표\s?(?:주)?가|투자\s?의견/;

/**
 * 증시와 먼 소식인지(2026-12-26 점검 → 사용자 '새로 찾은 개선사항도 작업해'): 12-25 퇴근길 앵커가 전기차 세제·출산크레딧으로 열렸고(같은 목록에 '달러지수 4년 만 최대 상승률'),
 * 12-26 오전 앵커 네 꼭지 가운데 하나가 세관 웹 해킹, '이 밖에'가 클라우드 유출이었다. 이런 소식은 브리핑마다 SIDE_CAP개까지 맨 뒤에, 큰 제목·앞 흐름에는 쓰지 않는다(웹 insight-rules sideStoryRules).
 * 사고는 증시 말이 있어도 먼 소식(코인은 따로 COIN_CAP이 본다), 생활·읽을거리는 증시 말이 없을 때만
 */
export function isSideStory(c: Pick<LineupCandidate, 'title' | 'topics' | 'category'>): boolean {
  const t = c.title ?? '';
  if (!t || isCoin(c)) return false;
  if (TARGET_PRICE.test(t) && !KR_INDEX.test(t) && !US_INDEX.test(t)) return true;
  if (INCIDENT.test(t) && !KR_INDEX.test(t) && !US_INDEX.test(t) && !/주가|증시|환율|원화/.test(t)) return true;
  if (/젠슨\s?황|엔비디아|삼성전자|SK하이닉스/.test(t) && !/공개$/.test(t)) return false;
  if (LIVING.test(t)) return !KR_INDEX.test(t) && !US_INDEX.test(t) && !/주가|증시|금리|환율/.test(t);
  if (MARKET_WORD.test(t)) return false;
  return FEATURE.test(t) || c.category === 'society' || c.category === 'realestate';
}

/** 지수 등락을 말하는 말(마감 기사 고르기) */
const MOVE = /(마감|일제히|혼조|이틀째|사흘째|나흘째|닷새째|연속|랠리|급등|급락|반등|반락|하락|상승|약세|강세|최고치|최저치|올라|내려|떨어|밀려|↑|↓)/;
/** 마감 기사가 아닌 것: 장 시작·장중·선물, 전망·목표치, 상품·종목 이야기 */
const NOT_US_CLOSE = /(출발|개장|장중|장\s?초반|선물|전망|목표|ETF|상장|편입|수익률|순매수|따져|분석|비밀|가능|만기|확률|특징주)/;
const NOT_KR_CLOSE = /(출발|개장|장중|오전|장 초반|선물|전망|목표|ETF|상장|수익률|따져|가능|만기|입성|특징주|공모)/;
/** 환율·채권 시세 기사가 까닭으로 지수를 말한 것('원/달러 환율, 코스피 반등에 소폭 하락')은 지수 마감이 아니다. '마감'이 있으면 둔다 */
const BOND_FX = /(환율|국고채|채권)/;

/**
 * 미국 지수는 까닭으로만 나오고 주인공은 다른 나라 증시인 제목. 12-22 출근길 연습의 첫 자리가 '대만 증시, 美 증시 강세에 나흘째 상승 마감'이었고(뉴욕 마감 기사가 뒤로 밀렸다),
 * '美증시 하락에도 코스피, 5200선 회복'도 뉴욕 마감으로 봤다(2026-12-27)
 */
const OTHER_MARKET = /(코스피|코스닥|국내\s?증시|대만|일본\s?증시|日\s?증시|닛케이|니케이|도쿄|중국\s?증시|中\s?증시|상하이|홍콩|항셍|아시아|유럽\s?증시|베트남|인도\s?증시|올댓차이나)/;

/** 거를 말을 볼 제목: '마감'이라고 밝혔으면 '장중'·'확률'은 지난 이야기라 보지 않는다('[마감시황] 코스피, 장중 5200선 넘었지만…약보합 마감', '[뉴욕증시 마감] 1월 금리 인상 확률 85% 속 …', 2026-12-27) */
const closing = (t: string) => {
  // '개장 첫날 3% 급락'·'새해 첫 개장일'은 장 시작 기사가 아니라 그날 결과이고, '상장사'는 상장 소식이 아니다(2027-01-02, 새해 첫 거래일 마감 기사를 놓칠 뻔했다)
  const s = t.replace(/개장\s?(?:첫\s?날|일(?![가-힣])|일(?=[을은이의]))|상장사/g, ' ');
  return /마감/.test(s) ? s.replace(/장중|확률/g, ' ') : s;
};

/** 밤사이 뉴욕 마감(출근길 첫 자리): 미국 지수 + 등락, 장 시작·전망 기사 아님, 12시간 안(쉬는 날 뒤 첫 출근길은 쉬는 사이 전체, maxAge) */
export function isUsClose(c: Pick<LineupCandidate, 'title' | 'ageHours'>, maxAge = 12): boolean {
  const t = c.title ?? '';
  return c.ageHours <= maxAge && US_INDEX.test(t) && MOVE.test(t) && !NOT_US_CLOSE.test(closing(t)) && !OTHER_MARKET.test(t) && !isForecast(t);
}

/**
 * 오늘 국내 증시 마감(퇴근길 첫 자리): 국내 지수 이름이 있고, 장이 끝난 15시 20분 뒤에 처음 보인 글.
 * 15시 20분 뒤 지수 기사는 거의 마감 기사라 '마감' 말이 없어도 본다('코스피, 외국인 매도에 2%대 하락…4000선 붕괴')
 */
export function isKrClose(c: Pick<LineupCandidate, 'title' | 'ageHours'>, date: string, now: Date): boolean {
  const t = c.title ?? '';
  // 등락 말이 있어야 마감 기사다('코스닥 체질 바꾸고 주가 누르기 막는다'가 퇴근길 첫 자리였다, 2026-12-26)
  if (!KR_INDEX.test(t) || NOT_KR_CLOSE.test(closing(t)) || (BOND_FX.test(t) && !/마감/.test(t)) || !(MOVE.test(t) || /(붕괴|회복|돌파|사수|턱걸이|\d\s?%)/.test(t))) return false;
  const firstSeen = now.getTime() - c.ageHours * 3_600_000;
  return firstSeen >= Date.parse(`${date}T15:20:00+09:00`);
}

/** 07:10 출근길을 만드는 때(06:40)에서 앞날 장 마감(15:20)까지의 시간 */
const AFTER_CLOSE_HOURS = 15.3;
/**
 * 마감 숫자가 나온 뒤의 장중 기사: 지난 숫자라 주지 않는다. 출근길엔 앞날 15시 20분 전에 나온 국내 지수 등락, 퇴근길엔 '장중'·'출발'이라고 밝힌 것
 * (12-22 출근길 연습에 앞날 낮의 '코스피 1% 안팎 강세…상승탄력은 다소 둔화'가 들어왔다. 그날은 2.72% 올라 마감했다). 사이드카·서킷브레이커는 마감 뒤에도 소식이다
 */
export function isOldIntraday(c: Pick<LineupCandidate, 'title' | 'ageHours'>, slot: LineupSlot): boolean {
  const t = c.title ?? '';
  if (!KR_INDEX.test(t) || !isMarketQuote(t) || /마감|사이드카|서킷\s?브레이커/.test(t)) return false;
  return slot === 'am' ? c.ageHours > AFTER_CLOSE_HOURS : /장중|오전\s?장|장\s?초반|개장|출발/.test(closing(t)) && c.ageHours > 1.5;
}

const FED = /연준|FOMC/;
const BOK = /한은|한국은행|금통위/;
const BOJ = /일본은행|BOJ|日\s?은행/;
const DECIDED = /금리[^…,]{0,14}(?:인상|인하|동결|올렸|내렸)/;
/** 결정이 아니라 그 뒤 이야기(전망·발언·여파)인 것. 이런 글은 며칠 뒤에도 새 소식이다 */
const AFTERWARD = /발언|은행들|예금|적금|대출|주담대|전망|예상|시사|예고|우려|가능|필요|이후|\s뒤|여파|효과|무게|신중|주장|논의|요구|압박|촉구|비난|확률|기대|경고|까닭|이유|\?|앞두고|경계|추가|내년|땐|때|시\s|면|고민|시점|언제|왜|의견|찬성|반대|소수|의사록|증시|코스피|환율|비트코인/;
/**
 * 며칠 지난 금리 결정을 새 소식처럼 옮긴 글(12-13 일요일 낮 '美 연준, 금리 4.00~4.25%로 인상…유가 충격 분석 엇갈려' → 결정은 12-10 새벽이었는데
 * 12-14 월요일 출근길 연습의 큰 제목이 '연준 0.25%p 인상'이 됐다). 결정 때부터 36시간이 지났으면 고르지 않는다. 날짜는 회의 표로 안다
 */
export function isOldDecision(title: string | null | undefined, now: Date): boolean {
  if (!title || !DECIDED.test(title) || AFTERWARD.test(title)) return false;
  const at = FED.test(title)
    ? FOMC_DECISIONS.map((d) => Date.parse(`${plusDays(d, 1)}T04:00:00+09:00`))
    : BOK.test(title)
      ? BOK_RATE_DECISIONS.map((d) => Date.parse(`${d}T10:00:00+09:00`))
      : BOJ.test(title)
        ? BOJ_DECISIONS.map((d) => Date.parse(`${d}T12:00:00+09:00`))
        : [];
  const last = Math.max(...at.filter((t) => t <= now.getTime()), -Infinity);
  return Number.isFinite(last) && now.getTime() - last > 36 * 3_600_000;
}

/** 큰 지표·정책: 연준·금리·물가·고용·국채·환율·한은·수출·성장률·관세 */
const MACRO = /(연준|FOMC|파월|기준\s?금리|금리\s?(인하|인상|동결)|소비자\s?물가|물가\s?지표|CPI|PCE|고용\s?(보고서|지표)|비농업|실업\s?(수당|률)|국채\s?(금리|수익률)|미\s?국채|국고채|환율|원[·/]?달러|달러\s?(강세|약세|인덱스)|한국은행|한은|금통위|무역\s?수지|수출\s?(실적|증가|감소|급증|급감)|GDP|성장률|관세)/i;
const FX_RATES = /(환율|원[·/]?달러|국고채|국채\s?(금리|수익률)|금리)/;

export function isMacro(c: Pick<LineupCandidate, 'title' | 'topics'>): boolean {
  if (c.title && (MACRO.test(c.title) || US_JOBS.test(c.title))) return true;
  return c.topics.some((t) => t.topicId === 'macro' && t.relevance >= 0.7);
}

/** 오늘 국내 증시에 닿는 소식(출근길 셋째 자리): 국내 지수·코스피·코스닥 소식, 어제 저녁 뒤(14시간 안), 어제 마감 기사 아님 */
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
      // 회사 하나의 상장·공시는 국내 증시 전체 이야기가 아니다('제논, 코스닥 신규 상장'이 12-23 출근길 세 번째 자리였다, 2026-12-27)
      return isKrToday(c) && !isUsClose(c) && !['company', null].includes(marketDriver(c.title));
  }
}

/** 마감 기사는 '마감'이 제목에 있는 것을 먼저, 그다음 점수(출처·크기·새로움) */
function spineScore(kind: SpineKind, c: LineupCandidate): number {
  // 숫자 한 줄짜리 시세 글('[코스닥] 3.30p(0.45%) 내린 737.23(장종료)')은 읽을 이야기가 없다. 12-24 퇴근길 연습의 첫 자리가 이것이었고 마감 기사('코스피 이틀 연속 올랐지만…')가 밀렸다(2026-12-28)
  if (kind === 'kr-close' && /\(장\s?종료\)|^\s*\[(?:코스피|코스닥)\]\s?[\d,.]+\s?(?:p|포인트)/i.test(c.title ?? '')) return 0.1 * baseScore(c);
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
/** 쉬는 사이 소식이 식는 시간: 같은 크기면 새것이 앞이라는 정도만(사흘에 26%) */
const REOPEN_FADE_H = 240;

/**
 * 쉬는 날(주말·휴장) 뒤 첫 출근길에 넣을, 국내 증시가 멈춘 사이 나온 큰 증시 소식(2026-12-27 점검): 언론사 여러 곳이 다룬 소식을 큰 순서로.
 * 쉬는 날 브리핑은 알림이 없고 읽는 사람도 적은데(12-19~27 하루 1~5명), 월요일 출근길은 그 브리핑에 나온 소식을 '이미 준 것'으로 빼고 새로움(18시간)으로 골라
 * 금요일 밤~일요일에 나온 큰 소식('트럼프 칩통제법 서명')을 말하지 않았다. 지수 마감은 따로 앞자리(us-close)가 있고 기업 하나의 소식은 뺀다.
 * 장이 멈춘 뒤의 일은 언제 나왔든 모두 월요일 9시에 처음 주가에 반영되니 오래됐다고 깎지 않는다(REOPEN_FADE_H). 전엔 사흘에 3분의 1로 깎아
 * 12-28 월요일 연습에서 언론사 8곳의 '수출통제법 서명 방침'(73시간 전)이 일요일의 'HBM4E 조기 양산'·'제조업 기상도'에 밀려 빠졌다
 */
export function reopenCandidates<C extends LineupCandidate>(pool: readonly C[], opts: { sinceHours: number; outletsOf: (id: number) => number; exclude: ReadonlySet<number> }): C[] {
  const score = (c: C) => {
    const k = marketDriver(c.title);
    const major = impactOf(c) === 'major' ? 1.5 : 1;
    return (k ? DRIVERS[k].boost : 0) * headlineBoost(c.title, opts.outletsOf(c.id)) * major * (1 + 0.3 * Math.log(Math.max(1, c.size))) * Math.exp(-Math.max(0, c.ageHours) / REOPEN_FADE_H);
  };
  return pool
    .filter((c) => {
      if (opts.exclude.has(c.id) || c.isVideo || c.ageHours > opts.sinceHours || isCoin(c) || isPromo(c.title) || isSideStory(c)) return false;
      const kind = marketDriver(c.title);
      return kind !== 'index' && opts.outletsOf(c.id) >= HEADLINE_OUTLETS && isMarketHeadline(c.title, opts.outletsOf(c.id));
    })
    .sort((a, b) => score(b) - score(a) || a.id - b.id);
}
