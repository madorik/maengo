import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIVERS, driverBoost, headlineBoost, isBoardItem, isForecast, isMarketHeadline, marketDriver, NO_DRIVER_BOOST, priorityRules } from '../feed/driver';

test('증시 영향 갈래: 12-18~24 실제 제목', () => {
  const cases: [string, ReturnType<typeof marketDriver>][] = [
    ['뉴욕증시 동반 상승, 다우 5만선 회복', 'index'],
    ['코스피, 기관 매수세에 1% 상승 마감…미래기금 투자 개시', 'index'],
    ['파월 "1월 금리 인상 열어 둬"', 'policy-rate'],
    ['미국 11월 PCE 물가 3.8% 상승, 예상 웃돌아', 'macro'],
    ['미국 3분기 GDP 성장률 확정치 4.3%', 'macro'],
    ['삼성전자·SK하이닉스 2027년 주주환원 최대 260조 원 전망', 'chips'],
    ['외국인, 국내 주식 3거래일 연속 순매도', 'flows'],
    ['원/달러 환율 1,340원대로 상승', 'fx-rates'],
    ['미국, 중국산 수입품 관세 인상 예고', 'trade'],
    ['국제 유가 5% 급등', 'energy'],
    ['피치, 한국 국가신용등급 AA- 유지', 'rules'],
  ];
  for (const [title, kind] of cases) assert.equal(marketDriver(title), kind, title);
});

test('증시 갈래가 아닌 것: 생활·인물·먼 나라 금리·코인·제품', () => {
  for (const title of ['일산대교 통행료 무료화 추진', '태국 중앙은행 기준금리 동결', '한은→세종 이전 추진', '이더리움, 내년 상반기 양자내성 거래 도입 추진', '삼성전자, CES서 새 가전 공개', '3분기 건설공사 계약액 77조 원', '', null]) {
    assert.equal(marketDriver(title), null, String(title));
    assert.equal(driverBoost(title), NO_DRIVER_BOOST);
  }
});

test('헤드라인: 여러 언론사가 다룬 증시 소식만 올리고, 경제 분류가 아니어도 후보로 넣는다', () => {
  assert.equal(headlineBoost('트럼프 "대중 반도체 수출 통제법, 대규모 무역전쟁 촉발할 것"', 11), 2.2);
  assert.equal(headlineBoost('트럼프 "대중 반도체 수출 통제법, 대규모 무역전쟁 촉발할 것"', 3), 1);
  assert.equal(headlineBoost('인천 제물포역 도심복합사업 착공…3천497가구 공급', 9), 1);
  assert.ok(isMarketHeadline('딜레마 빠진 트럼프, 대중 칩통제법 서명 여부에 "두고보자"(종합)', 9));
  assert.ok(isMarketHeadline('美 "중국과 무역휴전 내년 7월 10일까지 6개월 연장 합의"(종합)', 7));
  assert.ok(isMarketHeadline("S&P, 엔비디아 신용등급 'AA-'로 하향", 8));
  assert.ok(!isMarketHeadline("S&P, 엔비디아 신용등급 'AA-'로 하향", 3));
  assert.ok(!isMarketHeadline('이스라엘 대규모 반정부 시위…신임 총리 “폭력에 굴복 않을 것”', 5));
  assert.ok(!isMarketHeadline('젠슨 황, 엔비디아 직원에 사과', 8));
});

test('순위가 앞일수록 점수 배수가 작아지지 않는다', () => {
  const list = Object.values(DRIVERS).sort((a, b) => a.rank - b.rank);
  assert.deepEqual(list.map((d) => d.rank), list.map((_, k) => k + 1));
  for (let k = 1; k < list.length; k++) assert.ok(list[k]!.boost <= list[k - 1]!.boost);
  assert.ok(list.at(-1)!.boost > NO_DRIVER_BOOST);
});

test('표·공시 목록은 소식이 아니고, 장 초반 기사는 퇴근길에만 뺀다', () => {
  assert.ok(isBoardItem('[표] 코스피 외국인 순매수 상위종목', 'am'));
  assert.ok(isBoardItem('코스피, 상승 출발…5300선', 'pm'));
  assert.ok(!isBoardItem('뉴욕증시 상승 출발', 'am'));
  assert.ok(!isBoardItem('코스피, 1% 상승 마감', 'pm'));
});

test('순위 규칙: 앞 갈래부터 적고, 국내 증시 규칙은 출근길에만', () => {
  const items = [
    { clusterId: 1, title: '국제 유가 5% 급등' },
    { clusterId: 2, title: '뉴욕증시 동반 상승, 다우 5만선 회복' },
    { clusterId: 3, title: '일산대교 통행료 무료화 추진' },
  ];
  const am = priorityRules(items, 'am');
  assert.match(am, /2\(지수 마감·급변\), 1\(유가·원자재\)\./);
  assert.match(am, /우리 증시에 바로 닿는 소식/);
  assert.doesNotMatch(priorityRules(items, 'pm'), /우리 증시에 바로 닿는 소식/);
  assert.equal(priorityRules(items.slice(2)), '');
});

// 2026-12-27 점검: 낱말 하나만 보고 갈래를 정해 엉뚱한 소식이 앞자리에 왔다('한은 세종 이전'이 금리, '관세청 해킹'이 관세). 12-24~27 실제 제목으로 굳혀 둔다
test('낱말만 겹치는 소식은 증시 갈래가 아니다(12-24~27 실제 제목)', () => {
  for (const title of [
    '李대통령 "한은, 대구나 세종서 독립적 업무 안 되는 것 아냐"',
    '‘이전 논란’ 한국은행···세종시장 “한국은행 본점도 세종으로”',
    '정부, 한은 이익금으로 서민금융지원 검토…독립성 논란',
    '러 중앙은행, 기준금리 14% 동결…물가 불안에 인상 가능성 시사',
    '관세청도 AI 해킹에 당했다…86만명 세관신고 정보 등 유출',
    "경찰, 올해 관세사 시험 수석 합격자 'AI 부정행위' 의혹 수사",
    '관세청, 가족·지인 명의로 숨긴 체납자 가상자산도 추적',
    '[영상] 우크라 자체 탄도미사일 FP-7로 러군 첫 타격…"100% 성공"',
    '러·우크라 이틀째 불안한 성탄 휴전…푸틴 \'휴전 확대\' 선그어',
    '이스라엘군, 성탄 전야 가자지구 공습…"무기 제조시설 파괴"',
    '잭 도시 ‘블록’, 법무부와 1조원 제재금 합의…자금세탁법 위반 혐의',
    '용인 반도체 방류수, 고삼저수지 우회…농작물 피해보상체계 마련',
    '트럭째 도난당한 2700억 엔비디아 칩… 美 경찰, 추격 끝에 회수',
    '‘반도체 기술 유출 제보’ 구금된 韓엔지니어에…中, 징역 8년형',
    '[단독] 서울대, 내년 상반기 중 반도체 계약학과 신설 결정',
    'SK하이닉스, 기획예산처와 탄소제거 산업 육성 MOU',
    '실업급여 수급자 3명 중 1명이 60세 이상…17년 새 7배 육박',
    '올해 지방보조금 부정수급 1천190건 적발…447억원 규모',
    '日 1인당 GDP 한국 다시 추월… 격차는?',
  ])
    assert.equal(marketDriver(title), null, title);
});

test('증권사 종목 글은 제도 소식이 아니라 기업 소식', () => {
  for (const title of ['흥국증권 "현대모비스, 주주환원 기대감 커져…목표가↑"', '한컴, 잉여현금 45% 이상 주주환원…2030년 매출 1조 목표', 'JP모건, 마이크로소프트 목표가 625달러 유지⋯47% 상승 여력'])
    assert.equal(marketDriver(title), 'company', title);
});

test('큰 증시 소식은 그대로 잡는다(낱말 규칙을 좁히다 놓치지 않게)', () => {
  const cases: [string, ReturnType<typeof marketDriver>][] = [
    ['트럼프 "대중 반도체 수출 통제법, 대규모 무역전쟁 촉발할 것"', 'chips'],
    ['美 "중국과 무역휴전 내년 7월 10일까지 6개월 연장 합의"(종합)', 'trade'],
    ['한은 금통위, 기준금리 동결…"물가 불확실성 크다"', 'policy-rate'],
    ['미국 신규 실업수당 청구 21만 건…예상 밑돌아', 'macro'],
    ['OPEC+ 감산 연장 합의…국제유가 3% 상승', 'energy'],
  ];
  for (const [title, kind] of cases) assert.equal(marketDriver(title), kind, title);
});

// 2026-12-27 평일(12-24) 연습: 소비심리 소식은 '집값' 말 때문에 갈래가 없어지고, 개인투자용 국채 안내가 시장금리로 잡혀 SK하이닉스 13조 원 출자보다 앞섰다
test('갈래를 놓치거나 잘못 잡던 실제 제목(12-18~27)', () => {
  const cases: [string, ReturnType<typeof marketDriver>][] = [
    ['소비자심리지수 102로 하락, 집값 전망도 12포인트 내려', 'macro'],
    ['소비심리 석 달째 후퇴…집값 상승 기대 9개월 만에 최대폭 하락', 'macro'],
    ["'심리적 지갑' 닫혔다…28개월만 소비 최대 감소", 'macro'],
    ['내수 부진에…개인사업자 연체율 ‘역대 최고’', 'macro'],
    ['美 소비자심리 10개월 만에 최고…물가 상승 우려는 여전', 'macro'],
    ['올해 232조 던진 외국인, 또 1兆 ‘팔자’…코스피 5200선 무너졌다', 'index'],
    ['9일 연속 코스피 쓸어담은 기관…‘6조’ 장바구니 들여다보니 [마켓시그널]', 'flows'],
    ['외국인 팔자에도 ‘빚투’ 증가 조짐…신용융자잔고 15거래일 연속 증가', 'flows'],
    ['오만 앞바다서 유조선, 미확인 발사체에 피격…선원 모두 안전', 'trade'],
    ['SK하이닉스, AI·반도체 펀드에 13조4천억 원 출자', 'chips'],
    ['충북 12월 소비자심리지수 102.0…석달 연속 하락', null],
    ["전남광주 소비자심리지수 6월이후 하락…이달 '100' 무너져", null],
    ['내년 개인투자용 국채 3조원 이상 발행…1월 2천800억원', null],
    ['편의점서 의식 잃은 외국인…점주가 만든 크리스마스의 기적', null],
    ['강원 고유가 피해지원금 집행 우수…특교세 13억5천만원', null],
    ['금감원, 카카오뱅크·국민은행 등 포용금융 우수기관 포상', null],
    ['전직 금통위원·한은 동우회 "한은, 금융 중심지에 있어야"(종합)', null],
    ['세이셸 중앙은행, 1분기 기준금리 1.75% 유지', null],
    ['스위스 중앙은행, 기준금리 동결', 'policy-rate'],
    ['각국 중앙은행 금리 인상 행렬', 'policy-rate'],
    ['유럽중앙은행 기준금리 인상', 'policy-rate'],
    ['튀르키예 중앙은행 기준금리 인하', null],
    ['정부와 중앙은행, 기준금리 인상 놓고 엇박자', 'policy-rate'],
    ['모건스탠리 “S&P500 조정 끝났다… 내년 8700까지 강력 랠리”', null],
    ['뉴욕증시, 내년 금리 인상 우려에 하락 마감', 'index'],
    ['아르헨 실업률 8.3%…밀레이 긴축정책에 산업·기업 붕괴 가속', null],
  ];
  for (const [title, kind] of cases) assert.equal(marketDriver(title), kind, title);
});

test('2026-12-27 독립 검토에서 잘못 잡힌 제목', () => {
  // '대전'은 도시일 때만 지역 소식이다
  for (const t of ['AI 대전환에 생산자물가 상승', '반도체 대전 속 수출 증가…무역수지 흑자', '관세 대전 여파에 미국 소비자물가 상승']) assert.equal(marketDriver(t), 'macro', t);
  for (const t of ['대전 12월 소비자심리지수 하락', '대전지역 소비자심리지수 하락']) assert.equal(marketDriver(t), null, t);
  // 나라 이름이 아닌 말이 '중앙은행' 앞에 온 것
  for (const t of ['선진국 중앙은행 기준금리 인하 마무리', '내년 중앙은행 금리 인상 이어진다', '일제히 중앙은행 금리 인하 멈췄다', '호주 이어 연준도 기준금리 인상']) assert.equal(marketDriver(t), 'policy-rate', t);
  for (const t of ['세이셸 중앙은행, 기준금리 1.75% 유지', '태국 중앙은행 기준금리 인하', '우루과이 중앙은행 기준금리 인하']) assert.equal(marketDriver(t), null, t);
  // 마감 소식을 지수 예상으로 본 것
  for (const t of ['[뉴욕증시] 월가 AI 거품론에 나스닥 급락…연말 랠리 흔들', '뉴욕증시, 산타랠리 기대 속 상승 마감…월가 "내년에도 강세"', '코스피 상승 마감, 증권주 강세에 4100까지 올라']) {
    assert.equal(isForecast(t), false, t);
    assert.equal(marketDriver(t), 'index', t);
  }
  assert.equal(isForecast('모건스탠리 "S&P500 상승 이어 내년 8700까지 강력 랠리"'), true);
  assert.equal(isForecast('KB증권, 내년 코스피 목표 5000 제시'), true);
});

test('[특징주] 표시가 붙어도 삼성전자·SK하이닉스 마감은 반도체 소식이다(2026-12-27: 갈래가 없다고 뒤로 밀렸다)', () => {
  assert.equal(marketDriver('[특징주] 삼전·닉스, 트럼프 반도체 수출통제 제동에 상승 마감(종합)'), 'chips');
  assert.equal(marketDriver('[특징주] 아이로보틱스, 최대주주 변경 기대에 상한가'), null);
});
