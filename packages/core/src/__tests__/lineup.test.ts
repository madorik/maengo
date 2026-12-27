import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCoin, isKrClose, isPromo, isUsClose, reopenCandidates, spineCandidates, spineKinds, type LineupCandidate } from '../feed/lineup';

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

test('오늘 우리 장 마감: 15시 20분 뒤 처음 보인 국내 지수 기사', () => {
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

test('줄기: 출근길은 뉴욕 마감 → 지표 → 우리 장, 퇴근길은 장이 열린 날만 마감부터', () => {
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
