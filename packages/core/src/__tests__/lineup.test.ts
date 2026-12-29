import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCoin, isHousing, isKrClose, isOldDecision, isOldIntraday, isPromo, isTip, isUsClose, nextBatch, reopenCandidates, spineCandidates, spineKinds, type LineupCandidate } from '../feed/lineup';

const c = (id: number, title: string, extra: Partial<LineupCandidate> = {}): LineupCandidate => ({
  id,
  title,
  ageHours: 1,
  sourceWeight: 1,
  size: 1,
  isVideo: false,
  topics: [{ topicId: 'economy', relevance: 1 }],
  ...extra,
});

test('밤사이 뉴욕 마감: 지수+등락이면 마감, 장 시작·전망·종목 순위는 아니다(12-15~24 실제 제목)', () => {
  assert.ok(isUsClose(c(1, '[뉴욕증시 마감] 엔비디아 11%·AMD 10%↑…나스닥 4.1% 상승')));
  assert.ok(isUsClose(c(2, '뉴욕증시 급등, 나스닥 4.14% 올라')));
  assert.ok(isUsClose(c(3, '미국 수출규제 강화에 뉴욕증시 하락, 나스닥 1.08%↓')));
  assert.ok(!isUsClose(c(4, '뉴욕증시 혼조 출발, 기술주 매수에 나스닥 0.43% 상승')));
  assert.ok(!isUsClose(c(5, '월가, S&P500 내년 13% 상승 전망, 금리·AI 변수')));
  assert.ok(!isUsClose(c(6, '모더나, 연초 대비 수익률 733%로 S&P500 선두')));
  assert.ok(!isUsClose(c(7, '앤트로픽, 나스닥100 편입 첫날 4.2% 하락')));
  // 12시간 지난 것은 어제 밤 마감이 아니다
  assert.ok(!isUsClose(c(8, '[뉴욕증시 마감] 다우 1.62%↓', { ageHours: 20 })));
});

test('오늘 국내 증시 마감: 15시 20분 뒤 처음 보인 국내 지수 기사', () => {
  const now = new Date('2026-12-23T08:10:00Z'); // 17:10 KST
  assert.ok(isKrClose(c(1, '코스피, 외국인 매도에 2%대 하락…4000선 붕괴', { ageHours: 1 }), '2026-12-23', now));
  assert.ok(isKrClose(c(2, '[마감시황] 코스피 0.8% 상승 마감', { ageHours: 0.5 }), '2026-12-23', now));
  // 15시 20분 전(오전 기사)·장중 기사는 아니다
  assert.ok(!isKrClose(c(3, '코스피, 반도체 강세에 1% 상승', { ageHours: 3 }), '2026-12-23', now));
  assert.ok(!isKrClose(c(4, '코스피 장중 2% 하락', { ageHours: 1 }), '2026-12-23', now));
});

test('코인: 분류·관심사·제목 가운데 하나면 코인', () => {
  assert.ok(isCoin(c(1, '15년 잠든 비트코인 500개 이동')));
  assert.ok(isCoin(c(2, '이더 옵션 데일리', { category: 'crypto' })));
  assert.ok(isCoin(c(3, 'DBS은행 유동성 관리', { topics: [{ topicId: 'ethereum', relevance: 0.9 }] })));
  assert.ok(!isCoin(c(4, '뉴욕증시 급등, 나스닥 4.14% 올라')));
});

test('홍보 글: 기부·평가·인증은 빼고, 지수 이름이 있으면 시장 소식', () => {
  assert.ok(isPromo('롯데건설, 에너지 취약계층에 연탄 8만 장 기부'));
  assert.ok(isPromo('SK에코플랜트, 공정거래 CP 평가 4년 연속 AAA'));
  assert.ok(isPromo("SH, 국제표준 'ISO 22301' 인증 획득"));
  assert.ok(!isPromo('수상한 자금 흐름, 금감원 조사'));
  assert.ok(!isPromo('기부 문화 확산에 코스피 상승'));
});

test('줄기: 출근길은 뉴욕 마감 → 지표 → 국내 증시, 퇴근길은 장이 열린 날만 마감부터', () => {
  assert.deepEqual(spineKinds('am', true), ['us-close', 'macro', 'kr-today']);
  assert.deepEqual(spineKinds('pm', true), ['kr-close', 'fx-rates']);
  assert.deepEqual(spineKinds('pm', false), ['fx-rates']);
  const now = new Date('2026-12-23T22:10:00Z'); // 12-24 07:10 KST
  const pool = [
    c(1, '[뉴욕증시 마감] 근원물가 3년래 최고에도 반도체주 반등…다우 5만선 회복', { size: 4 }),
    c(2, '뉴욕증시 3대 지수 나흘 연속 상승, 기술주 강세', { size: 2 }),
    c(3, '파월 "1월 금리 인상 열어 둬"…미 국채 금리 급등'),
    c(4, '비트코인 4만8000달러 돌파, 하루 새 7% 상승'),
    c(5, '코스피, 반도체 훈풍에 상승 출발 기대', { ageHours: 2 }),
    c(6, '현대엔지니어링, 사랑나눔기금 2억 기부'),
  ];
  const spine = spineCandidates(pool, 'am', { date: '2026-12-24', now, marketOpen: true, exclude: new Set() });
  assert.deepEqual(
    spine.map((s) => [s.kind, s.picks.map((p) => p.id)]),
    [
      ['us-close', [1, 2]],
      ['macro', [3]],
      ['kr-today', [5]],
    ],
  );
  // 이미 준 소식은 줄기에 넣지 않는다
  const again = spineCandidates(pool, 'am', { date: '2026-12-24', now, marketOpen: true, exclude: new Set([1]) });
  assert.deepEqual(again[0]!.picks.map((p) => p.id), [2]);
});

test('법안 기사에 코인 관심사가 붙어도 제목이 증시 갈래면 코인이 아니다(12-26 반도체수출통제법이 앞자리에서 빠졌다)', () => {
  const topics = [{ topicId: 'crypto-reg', relevance: 0.64 }];
  assert.ok(!isCoin(c(1, '트럼프 "대중 반도체 수출통제법 서명하겠다"', { topics })));
  assert.ok(isCoin(c(2, '비트코인 5만 달러 돌파', { topics })));
});

test('쉬는 사이 나온 큰 소식: 여러 언론사가 다룬 증시 소식만, 지수 마감·코인·생활·쉬기 전 소식은 빼고 큰 것부터', () => {
  const pool = [
    c(1, '美 "중국과 무역휴전 내년 7월 10일까지 6개월 연장 합의"(종합)', { ageHours: 50, size: 7 }),
    c(2, '트럼프 "대중 반도체 수출 통제법 서명하겠다"', { ageHours: 30, size: 9 }),
    c(3, '뉴욕증시 이틀째 상승 마감', { ageHours: 50, size: 9 }),
    c(4, '비트코인 5만 달러 돌파', { ageHours: 20, size: 9 }),
    c(5, '관세청도 AI 해킹에 당했다…86만명 세관신고 정보 등 유출', { ageHours: 20, size: 9 }),
    c(6, '미국, 중국산 수입품 관세 인상 예고', { ageHours: 90, size: 9 }),
    c(7, '미국, 캐나다산 철강 관세 인상 예고', { ageHours: 20, size: 1 }),
  ];
  const outlets = new Map([[1, 7], [2, 9], [3, 9], [4, 9], [5, 9], [6, 9], [7, 2]]);
  const got = reopenCandidates(pool, { sinceHours: 63, outletsOf: (id) => outlets.get(id) ?? 0, exclude: new Set() });
  assert.deepEqual(got.map((x) => x.id), [2, 1]);
  assert.deepEqual(reopenCandidates(pool, { sinceHours: 63, outletsOf: (id) => outlets.get(id) ?? 0, exclude: new Set([2]) }).map((x) => x.id), [1]);
});

test('코인은 남은 몫만큼만 요약해 본다(12-26·27 출근길에 여덟 개씩 요약하고 버렸다)', () => {
  const list = ['코인1', '증시1', '코인2', '코인3', '증시2', '증시3', '코인4'];
  const coin = (x: string) => x.startsWith('코인');
  assert.deepEqual(nextBatch(list, 0, 3, coin, 1), { batch: ['코인1', '증시1', '증시2'], next: 5 });
  assert.deepEqual(nextBatch(list, 5, 3, coin, 0), { batch: ['증시3'], next: 7 });
  // 첫 코인이 요약에 실패하면(몫이 남으면) 다음 묶음에서 다른 코인을 다시 본다
  assert.deepEqual(nextBatch(list, 5, 3, coin, 1), { batch: ['증시3', '코인4'], next: 7 });
  assert.deepEqual(nextBatch(list, 7, 3, coin, 1), { batch: [], next: 7 });
});

test('집 이야기만 하는 소식은 고르지 않는다. 금리·소비심리처럼 증시 말이 있으면 남긴다(12-24 부동산 뺌)', () => {
  for (const t of ['내년 전국 민간아파트 분양 18만6천호…올해보다 3.5% 감소', '"재건축하면 돈 번다더니"…분담금·재초환에 달라진 셈법', '디에이치 반포124 분양가 3.3㎡당 9768만 원, 1월 4일 청약', '서울 아파트값 4주째 하락, 전셋값은 98주 연속 상승', '서울시, 미리내집 823세대 공급…87개 단지']) assert.equal(isHousing(t), true, t);
  for (const t of ['한은 분석, 금리 0.75%p 인상 시 서울 아파트값 11.3% 하락', '소비심리 3개월째 하락, 집값 상승 기대도 큰 폭 후퇴', '3분기 건설공사 계약액 77조 원, 전년보다 28.4% 증가', '건설주, 재건축 규제 완화 기대에 급등', '코스피 상승 마감', null]) assert.equal(isHousing(t), false, String(t));
});

test('다른 나라 증시가 주인공이면 뉴욕 마감이 아니다(2026-12-27 연습)', () => {
  assert.ok(!isUsClose(c(1, '[올댓차이나] 대만 증시, 美 증시 강세에 나흘째 상승 마감…2.82%↑')));
  assert.ok(!isUsClose(c(2, '美증시 하락에도 코스피, 5200선 회복…외국인·기관 동반 매수')));
  assert.ok(!isUsClose(c(3, '美뉴욕증시, 물가 부담에도 장 초반 강세… 엔비디아 반등')));
  assert.ok(!isUsClose(c(5, '모건스탠리 “S&P500 조정 끝났다… 내년 8700까지 강력 랠리”')));
  assert.ok(isUsClose(c(4, '뉴욕증시, 기술주 반등에 나흘 연속 상승···국제유가도 소폭 올라')));
});

test('상장지수펀드 상장·출시 알림은 홍보다(이름에 지수가 있어도)', () => {
  for (const t of ["삼성액티브운용, 'KoAct 미국S&P액티브' 22일 상장", "미래운용, '글로벌 메모리 완제품 제조사 10곳 투자' 첫 ETF 상장", '미래운용, 신한은행 퇴직연금 로보어드바이저 일임서비스 제공']) assert.ok(isPromo(t), t);
  for (const t of ['이찬진 "단일종목 레버리지 ETF 도입 후회…일부 상폐 논의"', '삼성그룹 아니네 … 개미들이 가장 많이 산 건 현대차그룹 ETF', '하이닉스 “AI-반도체 펀드 100억달러 출자”', '거래소, 레버리지 ETF 상장폐지 검토']) assert.ok(!isPromo(t), t);
});

test('마감 숫자가 나온 뒤의 장중 기사는 뺀다', () => {
  const old = '미래대응기금 투입, 코스피 1% 안팎 강세…상승탄력은 다소 둔화';
  assert.ok(isOldIntraday(c(1, old, { ageHours: 18 }), 'am'));
  assert.ok(!isOldIntraday(c(1, old, { ageHours: 2 }), 'pm'));
  assert.ok(isOldIntraday(c(2, '코스피 장중 5,300선 돌파', { ageHours: 5 }), 'pm'));
  assert.ok(!isOldIntraday(c(3, '[마감시황] 코스피, 기관 1조원대 매수에 5290선 회복', { ageHours: 16 }), 'am'));
  assert.ok(!isOldIntraday(c(4, '코스피 매도 사이드카 발동, 장중 5% 급락', { ageHours: 5 }), 'pm'));
  assert.ok(!isOldIntraday(c(5, '한은 기준금리 인상', { ageHours: 18 }), 'am'));
});

test('마감 기사: 새로 상장한 종목·환율 기사는 아니고, 장중 이야기가 섞인 마감 시황은 맞다(실제 제목)', () => {
  const now = new Date('2026-12-18T16:45:00+09:00');
  const at = (title: string, ageHours = 1) => ({ ...c(1, title, { ageHours }) });
  const kr = (title: string) => isKrClose(at(title), '2026-12-18', now);
  assert.ok(kr('[마감시황] 코스피, 장중 5200선 넘었지만…외인 매도에 약보합 마감'));
  assert.ok(kr('코스피 2% 하락 마감…원/달러 환율 1,340원'));
  for (const t of ['[특징주] 인터엑스, 코스닥 입성 첫날 58% 급등 마감(종합)', '[특징주] 다비오, 코스닥 신규 상장일 180% 급등(종합)', '원/달러 환율, 코스피 반등에 소폭 하락…1,338.9원', '코스피 상승폭 축소에 국고채 금리 장기물은 하락(종합)']) assert.ok(!kr(t), t);
  assert.ok(isUsClose(at('[뉴욕증시 마감] 1월 금리 인상 확률 85% 속 기술주 강세…다우 225p↑')));
  assert.ok(!isUsClose(at('칼시, S&P500 연말 상승 확률 70%로 하락')));
  // 퇴근길에 아침 출발 기사는 지난 숫자
  assert.ok(isOldIntraday(at('코스피, 0.2% 하락 출발 후 보합권서 등락', 7), 'pm'));
  assert.ok(!isOldIntraday(at('[마감시황] 코스피, 장중 5200선 넘었지만…외인 매도에 약보합 마감', 1), 'pm'));
});

test('건설·부동산 말이 있어도 회사 실적·수주·매각 소식은 집 이야기가 아니다(2026-12-27 검토)', () => {
  for (const t of ['DL이앤씨 4분기 영업익 급증 전망…분양 호조', '현대건설 재건축 1조 수주', '삼성물산, 한남 재건축 수주전 승리', 'HMM 사옥 매각…부동산 정리', '신세계 부동산 매각으로 1조 확보', 'PF 부실에 부동산 신탁사 적자']) assert.equal(isHousing(t), false, t);
  for (const t of ['민간아파트 분양 18만 호', '재건축의 역설', '서울 아파트 청약 경쟁률 100대 1']) assert.equal(isHousing(t), true, t);
});

test('월가 말이 섞인 뉴욕 마감도 마감으로 본다(2026-12-27 검토)', () => {
  for (const title of ['[뉴욕증시] 월가 AI 거품론에 나스닥 급락…연말 랠리 흔들', '뉴욕증시, 산타랠리 기대 속 상승 마감…월가 "내년에도 강세"']) assert.equal(isUsClose({ title, ageHours: 2 }), true, title);
  assert.equal(isUsClose({ title: '모건스탠리 "S&P500 상승 이어 내년 8700까지 강력 랠리"', ageHours: 2 }), false);
});

test('며칠 지난 금리 결정을 옮긴 글은 고르지 않는다(12-14 월요일 연습의 큰 제목이 나흘 전 연준 인상이었다)', () => {
  const t = '美 연준, 금리 4.00~4.25%로 인상…유가 충격 분석 엇갈려';
  assert.equal(isOldDecision(t, new Date('2026-12-14T06:40:00+09:00')), true);
  assert.equal(isOldDecision(t, new Date('2026-12-10T06:40:00+09:00')), false);
  const mon = new Date('2026-12-14T06:40:00+09:00');
  for (const x of ['美 연준 내부서 물가 재반등 경고…내년 추가 금리 인상 무게', '비트코인, 연준 금리 인상 뒤 저가 매수 논의 줄어', '뉴욕증시, 연준 금리 인상에 보합권 마감']) assert.equal(isOldDecision(x, mon), false, x);
  assert.equal(isOldDecision('한은, 기준금리 3.25%로 동결', new Date('2027-01-14T16:40:00+09:00')), false);
  assert.equal(isOldDecision('한은, 기준금리 3.25%로 동결', new Date('2027-01-18T06:40:00+09:00')), true);
});

test('무연탄 관세는 연탄 나눔이 아니다(2026-12-27: 언론사 여섯 곳이 쓴 관세 소식이 후보에서 빠지고 있었다)', async () => {
  const { isPromo: promo, marketDriver: driver } = await import('../feed');
  assert.equal(promo('트럼프, 무연탄 수입에 100% 관세…한국은 15%'), false);
  assert.equal(driver('트럼프, 무연탄 수입에 100% 관세…한국은 15%'), 'trade');
  assert.equal(driver('[오늘의 원화] 달러-원 1,335.4원…3.5원 내려'), 'fx-rates');
  assert.equal(promo('롯데건설, 연탄 8만 장 나눔'), true);
});

test('쉬는 사이 큰 소식은 먼저 나왔다고 밀리지 않는다(2026-12-28 월요일 연습의 실제 후보·언론사 수·시간)', () => {
  const pool = [
    c(71324, 'SK하이닉스, 7세대 HBM4E 8단 개발 완료…양산 돌입', { ageHours: 18, size: 1 }),
    c(71374, '엔비디아, 내년 고대역폭메모리 수요 비중 43%로 하락 전망', { ageHours: 15, size: 2 }),
    c(71259, 'SK하이닉스 "8단 HBM4E 조기 양산"…삼성 대비 성능 우위 강조', { ageHours: 31, size: 5 }),
    c(71303, '새해 제조업 기상도 ‘흐림’…반도체 웃고 자동차 울고', { ageHours: 21, size: 2 }),
    c(69475, '주미 中대사관, 트럼프 美칩통제법 서명 방침에 "단호 대응"', { ageHours: 73, size: 5 }),
    c(69061, '국민연금, 국내주식 투자비중 허용범위 축소…환헤지 1년 연장', { ageHours: 83, size: 7 }),
  ];
  const outlets = new Map([[71324, 7], [71374, 4], [71259, 5], [71303, 4], [69475, 8], [69061, 8]]);
  const got = reopenCandidates(pool, { sinceHours: 88, outletsOf: (id) => outlets.get(id) ?? 0, exclude: new Set() });
  assert.deepEqual(got.slice(0, 2).map((x) => x.id), [69475, 69061]);
});

test('한 사람의 매매·종목 고르기 글은 고르지 않는다(2026-12-28: 12-27 퇴근길 넷째가 크레이머의 스페이스X 권하기였다, 2주치 실제 제목)', () => {
  for (const t of [
    '“엔비디아가 강세주? 30% 팔았다”…대신 ‘이 주식’ 사라는 美 전문가, 종목 보니',
    '“삼전닉스도 코스피도 더 갈 수 있다”…20년 가치투자 고수의 통찰',
    '‘빅쇼트’ 버리 “닷컴버블 붕괴 재현 땐 주도주보다 하락주가 유리”',
    '2027년 증시 폭락한다면?…워런 버핏은 이렇게 했다',
    '초고수, 삼전닉스 풀매수…레인보우로보틱스는 ‘차익 실현’[주식 초고수는 지금]',
    '[MK시그널] 한라캐스트, 로봇 부품 수주 확대에 주가 상승세... MK시그널 추천 후 상승률 28.24% 기록',
    '"하나만 산다면 2차전지"…2027년 주목할 투자처로 꼽힌 이유',
    'UBS가 꼽은 2027년 유럽 자본재 유망주 5종목',
    '삼전닉스 요란떨때… 수익률 400·500% 찍은 톱종목 따로 있었다',
    '엔비디아 팔더니 또 돈 냄새 맡았나 “상당한 규모” 매수…‘빅쇼트’ 주인공이 꽂힌 종목',
  ]) assert.ok(isPromo(t), t);
  for (const t of [
    '외국인, 11월 국내 주식 20조원 가까이 팔았다…3개월째 순매도',
    '9일 연속 코스피 쓸어담은 기관…‘6조’ 장바구니 들여다보니 [마켓시그널]',
    '외국인 코스피 비중 8개월來 최저…삼성전자는 17년 만에 최저 [이런국장 저런주식]',
    '중국 전문가 “반도체 수출통제 시행하면 휴전 깨고 반격할 것”',
    '[올댓차이나] 中 증권 당국, AI 악용 불법 주식 추천·허위정보 단속 강화',
    '이찬진 "단일종목 레버리지 ETF 도입 후회…일부 상폐 논의"(종합)',
    '삼성전자 주주들 ‘새해 선물’ 받나…75조 주주환원에 쏠리는 눈 [줍줍리포트]',
    '비트코인 현물 ETF 순자산 539억8406만 달러...하루 1982만 달러 더 담았다',
  ]) assert.ok(!isPromo(t), t);
  // '고수'(지킨다)·'버리'(지명)는 사람이 아니다
  for (const t of ['트럼프, 주식 기부한 머스크에 "위대한 사람"…민주 \'부자 증세\' 고수', '버리 카운티 공장 가동, 반도체 투자 확대']) assert.ok(!isTip(t), t);
});
