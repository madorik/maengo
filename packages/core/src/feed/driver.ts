import { KR_INDEX, US_INDEX } from './impact';

// 증시를 움직이는 힘의 순위(2026-12-26 사용자 '브리핑 증시에 영향을 주는 주요 내용들과 우선순위를 다시 점검해보고').
// 그 전엔 앞자리(지수 마감·큰 지표·우리 장)만 정해져 있고 나머지는 새로움·출처·보도 수로만 골라, 미국 반도체 수출통제나 관세가 생활 제도 소식과 같은 무게였다.
// 제목만 본다(고르기는 요약 전에 돈다). 앞 갈래가 먼저다.

export type DriverKind = 'index' | 'policy-rate' | 'macro' | 'chips' | 'flows' | 'fx-rates' | 'trade' | 'energy' | 'rules' | 'company';

/** 차례가 곧 우선순위. boost는 점수 배수(무게 major ×3·한국어 ×2와 함께 곱한다) */
export const DRIVERS: Readonly<Record<DriverKind, { rank: number; label: string; boost: number }>> = {
  index: { rank: 1, label: '지수 마감·급변', boost: 3 },
  'policy-rate': { rank: 2, label: '중앙은행 금리', boost: 3 },
  macro: { rank: 3, label: '물가·고용·성장 지표', boost: 2.6 },
  chips: { rank: 4, label: '반도체·AI 대형주', boost: 2.4 },
  flows: { rank: 5, label: '외국인·기관 수급', boost: 2.2 },
  'fx-rates': { rank: 6, label: '환율·시장금리', boost: 2.2 },
  trade: { rank: 7, label: '관세·수출통제·지정학', boost: 2 },
  energy: { rank: 8, label: '유가·원자재', boost: 1.8 },
  rules: { rank: 9, label: '증시 제도·경제정책', boost: 1.7 },
  company: { rank: 10, label: '기업 실적·상장·인수', boost: 1.4 },
};

/** 어느 갈래에도 들지 않는 소식의 점수 배수 */
export const NO_DRIVER_BOOST = 0.6;
/** 한 갈래가 브리핑을 채우지 않게(반도체 기사 다섯 개), 줄기 앞자리는 빼고 센다 */
export const DRIVER_CAP = 3;

/** 증시 소식이 아닌 것: 지난 사례·인물·행사·사은·기부, 개인 금융 상품 안내 */
const NOT_DRIVER = /(재조명|밀수|직원에\s?사과|투자\s?사례|투자\s?비결|명언|별장|빌딩|성과급|채용|기부|봉사|체험|사은|이벤트|초대하면|우대금리|적금|특판|예금\s?금리|대출\s?갈아타기|주담대\s?비교|후보추천위|동행축제|시상|수상|인증|팟캐스트|포토|주요\s?공시|노조|지방\s?이전|이전\s?(발표|반대|추진)|[→⇒]\s?(세종|전북|부산|대구|광주|전남)|차기\s?(회장|행장|사장)|내정|선임|취임|사업자|건설공사|아파트|집값|주택|전세|ETF\s?(출시|신규)|설명회|채무조정|공직자|코인|비트코인|이더리움|제3자\s?배정|\[특징주\]|입성)/;
/** 금리를 정해도 우리 증시엔 멀다 */
const FAR_BANK = /(태국|필리핀|인도네시아|말레이시아|베트남|튀르키예|이집트|헝가리|폴란드|체코|멕시코|브라질|칠레|콜롬비아|페루|노르웨이|스웨덴|뉴질랜드|남아공|나이지리아)/;
const INDEX_MOVE = /(마감|출발|개장|장중|급락|급등|폭락|폭등|하락|상승|약세|강세|반등|반락|최고치|최저치|사이드카|서킷|랠리|선\s?(회복|붕괴|돌파|사수|턱걸이)|↑|↓)/;
const POLICY_RATE = /(연준|FOMC|파월|기준\s?금리|금통위|한국은행|한은(?=[^가-힣]|\s|이|은|,)|일본은행|BOJ|ECB|유럽중앙은행|금리\s?(인상|인하|동결)|긴축|통화정책)/i;
const MACRO = /(소비자\s?물가|생산자\s?물가|물가\s?(상승|둔화|지표|안정)|근원\s?물가|\b(CPI|PPI|PCE|GDP|PMI|ISM)\b|고용\s?(보고서|지표|쇼크)|비농업|실업\s?(수당|률)|성장률|소매\s?판매|소비\s?심리|연체율|가계\s?(?:부채|빚)|산업\s?(활동|생산)|경상\s?수지|무역\s?수지|(?:^|[^가-힣])수출\s?[^가-힣]*(증가|감소|급증|급감|역대|억)|경기\s?(침체|둔화|회복))/i;
const CHIPS = /(반도체|칩\s?(?:통제|규제|수출)|HBM|D램|낸드|메모리\s?(가격|공급|업황)|파운드리|엔비디아|마이크론|TSMC|브로드컴|AMD|인텔|SK\s?하이닉스|삼성전자|AI\s?(칩|투자|거품|버블|인프라|데이터센터)|빅테크)/i;
const FLOWS = /((외국인|외인|기관|개인|연기금|국민연금).{0,14}(순매수|순매도|매수|매도|국내\s?주식|해외\s?주식|리밸런싱|비중)|공매도|신용\s?(융자|잔고)|반대매매|예탁금|거래대금|프로그램\s?매[수도]|수급)/;
const FX_RATES = /(원[·/]?달러|환율|달러\s?(강세|약세|인덱스|지수)|달러지수|엔화|위안화|국채|국고채|10년물|채권\s?금리|회사채|시장\s?금리)/;
const TRADE = /(관세|수출\s?(통제|규제|제한)|무역\s?(합의|협상|전쟁|휴전)|통상|미[·‧]?중|제재|희토류|호르무즈|이란|이스라엘|대만\s?(해협|침공|봉쇄)|우크라|휴전|공습|셧다운)/;
const ENERGY = /(유가|WTI|브렌트|OPEC|원유|천연가스|금값|금\s?가격|구리\s?(가격|값)|리튬\s?(가격|값))/i;
const RULES = /(상법|밸류업|배당소득|금투세|금융투자소득|거래세|양도세|주주환원|자사주\s?소각|레버리지\s?ETF|거래\s?시간|넥스트레이드|거래소|상장\s?폐지|경제정책\s?방향|추경|예산안|국가신용등급|신용등급|금융위|금감원|MSCI|증안펀드|국민성장펀드)/;
const COMPANY = /(실적|영업이익|매출|어닝|가이던스|수주|공급\s?계약|인수|합병|M&A|IPO|상장|공모가|유상증자|물적\s?분할|지분\s?(매각|인수)|배당|특징주|목표주가|주가|(나스닥\s?100|S&P\s?500|MSCI|코스피\s?200)\s?편입)/i;

/** 이 제목이 증시를 움직이는 어느 갈래인지. 없으면 null */
export function marketDriver(title: string | null | undefined): DriverKind | null {
  const t = title ?? '';
  if (!t || NOT_DRIVER.test(t)) return null;
  // '앤트로픽, 나스닥100 편입 첫날 급락'은 종목 이야기다
  if ((KR_INDEX.test(t) || US_INDEX.test(t)) && INDEX_MOVE.test(t) && !/(편입|상장|코인|비트코인|전망|목표)/.test(t)) return 'index';
  if (POLICY_RATE.test(t) && FAR_BANK.test(t)) return null;
  if (POLICY_RATE.test(t)) return 'policy-rate';
  if (MACRO.test(t)) return 'macro';
  if (FLOWS.test(t)) return 'flows';
  // 제품·행사 소식은 대형주 이름이 있어도 증시 소식이 아니다('삼성전자, CES서 새 가전 공개')
  if (CHIPS.test(t) && !/(CES|갤럭시|가전|신제품|체험관|구독|광고|스마트폰\s?출시)/.test(t)) return 'chips';
  if (FX_RATES.test(t)) return 'fx-rates';
  if (TRADE.test(t) && !/(공정위|과징금|개인정보)/.test(t)) return 'trade';
  if (ENERGY.test(t)) return 'energy';
  if (RULES.test(t)) return 'rules';
  if (COMPANY.test(t)) return 'company';
  return null;
}

/**
 * 브리핑 소식이 될 수 없는 글: 표·개장가·공시 목록·장 초반 특징주처럼 읽을 이야기가 없는 것. 퇴근길엔 장 시작·장 초반 기사도 이미 지난 이야기다
 */
export function isBoardItem(title: string | null | undefined, slot: 'am' | 'pm'): boolean {
  const t = title ?? '';
  if (/^\s*\[표\]|\(개장\)|주요\s?공시|상위\s?종목|제3자\s?배정|\[(포토|게시판|머니버스|부고|인사)/.test(t)) return true;
  return slot === 'pm' && /(개장\s?초|장\s?초반|(코스피|코스닥|증시)[^…]*출발)/.test(t);
}

/**
 * 이슈 분석에 붙이는 증시 영향 순위(2026-12-26): 흐름과 큰 제목을 이 차례로 고르게 한다. 일요일 오전·장 쉬는 날엔 주말 규칙이 따로 있어 부르는 쪽이 붙이지 않는다
 */
export function priorityRules(items: readonly { clusterId: number; title: string }[], slot: 'am' | 'pm' = 'am'): string {
  const rows = items
    .map((i) => ({ id: i.clusterId, k: marketDriver(i.title) }))
    .filter((x): x is { id: number; k: DriverKind } => !!x.k)
    .sort((a, b) => DRIVERS[a.k].rank - DRIVERS[b.k].rank);
  if (rows.length < 2) return '';
  return [
    '[증시 영향 순위] 우리 증시를 크게 움직이는 차례다: ① 지수 마감과 그 까닭 ② 중앙은행 금리 ③ 물가·고용·성장 지표 ④ 반도체·AI 대형주 ⑤ 외국인·기관 수급 ⑥ 환율·시장금리 ⑦ 관세·수출통제·지정학 ⑧ 유가 ⑨ 증시 제도·경제정책 ⑩ 기업 실적·상장.',
    `- 서버가 제목으로 나눈 소식: ${rows.map((x) => `${x.id}(${DRIVERS[x.k].label})`).join(', ')}.`,
    '- flows와 headline은 이 차례를 먼저 보고 고른다. 다만 앞 갈래라도 변화가 작거나(보합·되풀이) 우리 증시와 이어지지 않으면 뒤로 미루고, 뒤 갈래라도 규모가 크고 새로우면 올린다.',
    '- 지수 마감 소식이 있으면 반드시 흐름 하나로 만든다(얼마나 움직였는지와 그 까닭).',
    '- 위 목록에 없는 소식(건설 계약액·지역 사업·코인 기술 등)은 목록의 소식으로 흐름 넷을 채울 수 있으면 흐름으로 만들지 않는다.',
    '- ①~⑦에 든 소식은 빠뜨리지 않는다. 자리가 모자라면 같은 발표 묶음(물가·성장률처럼 같은 날 나온 미국 지표)을 한 흐름으로 합쳐 자리를 낸다.',
    slot === 'am'
      ? '- 흐름 가운데 적어도 하나는 우리 증시에 바로 닿는 소식(반도체 수출통제·대형주·외국인 수급·원/달러·국내 정책)으로 만들고, 어느 업종·숫자에 닿는지를 소식에 나온 만큼만 쓴다.'
      : '',
    '- 연준·한국은행 금리의 방향(인상·인하·동결)은 소식에 나온 그대로만 쓴다. 소식이 추가 인상을 말하면 "인하 길 좁아져"가 아니라 "추가 인상 가능성"이다. 소식에 방향이 없으면 "금리 부담"처럼 방향 없이 쓴다.',
    '- 한 갈래로 흐름을 둘 넘게 만들지 않는다. 원인과 결과로 이어진 소식(수출통제 → 반도체주 하락 → 지수 하락)은 한 흐름으로 묶는다.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 헤드라인으로 볼 언론사 수(같은 소식을 이만큼 다뤘으면). 조회수는 언론사 피드에 없고 네이버 많이 본 뉴스는 수집을 막아 두어 보도한 곳 수로 본다 */
export const HEADLINE_OUTLETS = 4;

/**
 * 헤드라인 배수(2026-12-26 사용자 '기사는 헤드라인이랑 조회수 순서로 긁어오면 되잖아'): 증시 갈래 소식을 여러 언론사가 다뤘을수록 앞으로.
 * 증시와 먼 소식(분양·신제품·인물)은 많이 다뤄도 올리지 않는다. 언론사의 헤드라인 피드는 쓰지 않는다(12-26 SBS 헤드라인 16건 중 경제 0건)
 */
export function headlineBoost(title: string | null | undefined, outlets: number): number {
  if (outlets < HEADLINE_OUTLETS || !marketDriver(title)) return 1;
  return outlets >= 8 ? 2.2 : outlets >= 6 ? 1.8 : 1.4;
}

/** 경제 분류가 아닌데 헤드라인이라 넣는 소식은 한 갈래에 이만큼까지(무역휴전 기사 넷이 나란히 서지 않게) */
export const HEADLINE_CAP = 2;

/** 나라 밖 다툼 가운데 증시로 바로 이어지는 것('이스라엘 반정부 시위'는 아니다) */
const TRADE_MARKET = /(관세|수출\s?(통제|규제|제한)|무역|통상|희토류|호르무즈|유가|원유|셧다운)/;

/**
 * 경제 분류가 아니어도 브리핑 후보로 넣을 큰 증시 소식인지. 12-21~25에 '트럼프 대중 반도체 수출통제법'(언론사 11곳)·'미중 무역휴전 6개월 연장'(7곳)·
 * 'S&P, 엔비디아 신용등급 하향'(8곳)이 국제·IT 면 기사라 후보에도 못 들었고, 그 자리에 분양·신제품 소식이 들어갔다
 */
export function isMarketHeadline(title: string | null | undefined, outlets: number): boolean {
  if (outlets < HEADLINE_OUTLETS) return false;
  const kind = marketDriver(title);
  if (!kind || kind === 'company') return false;
  return kind !== 'trade' || TRADE_MARKET.test(title ?? '');
}

/** 공통 브리핑 고르기의 점수 배수 */
export function driverBoost(title: string | null | undefined): number {
  const k = marketDriver(title);
  return k ? DRIVERS[k].boost : NO_DRIVER_BOOST;
}
