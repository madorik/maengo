import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marketOps, usMarketHolidays } from '../calendar';
import { bigMove, checkLine, dayMove, dirOf, forecastSafe, gapSpread, morningCheck, recentAbsMoves, scoreCalls, tradeQuestion, type DailyBar } from '../market-call';
import { isMarketClosedDate } from '../util/kst';

// 12-22~24 코스피 실제 일별 시세(네이버 증권)
const BARS: DailyBar[] = [
  { day: '2026-12-19', open: 5250, close: 5290.34 },
  { day: '2026-12-22', open: 5261.63, close: 5173.41 },
  { day: '2026-12-23', open: 5200.64, close: 5223.44 },
  { day: '2026-12-24', open: 5293.32, close: 5246.43 },
];

test('시초 갭·종가 등락·장중 등락', () => {
  const m = dayMove(BARS, '2026-12-24')!;
  assert.equal(m.gap, 1.34); // 5223.44 → 5293.32
  assert.equal(m.close, 0.44);
  assert.equal(m.intraday, -0.89);
  assert.equal(dayMove(BARS, '2026-12-19'), null); // 전 거래일이 없다
  assert.equal(dayMove(BARS, '2026-12-25'), null);
});

test('보합권 띠로 방향을 정하고 아침 예상을 채점한다', () => {
  assert.equal(dirOf(0.49), 'flat');
  assert.equal(dirOf(0.5), 'up');
  assert.equal(dirOf(-0.6), 'down');
  const c = morningCheck({ call: '코스피 상승 출발 예상', dir: 'up' }, BARS, '2026-12-24')!;
  assert.equal(c.hit, true);
  assert.equal(checkLine(c), '아침 예상 상승 출발 → 실제 +1.34% 상승 출발, 맞음');
  const miss = morningCheck({ call: '코스피 보합권 출발 예상', dir: 'flat' }, BARS, '2026-12-23')!;
  assert.equal(miss.actual, 'up'); // 5173.41 → 5200.64 = +0.53%
  assert.equal(checkLine(miss), '아침 예상 보합권 출발 → 실제 +0.53% 상승 출발, 빗나감');
});

test('채점: 맹고 예상과 기준선 셋', () => {
  const s = scoreCalls(
    [
      { day: '2026-12-22', dir: 'down', ewy: -1.2 },
      { day: '2026-12-23', dir: 'flat', ewy: 0.8 },
      { day: '2026-12-24', dir: 'up', ewy: 1.1 },
    ],
    BARS,
  );
  // 12-22 갭 −0.54%(하락), 12-23 +0.53%(상승), 12-24 +1.34%(상승)
  assert.equal(s.n, 3);
  assert.equal(s.mango, 2);
  assert.equal(s.flat, 0);
  assert.equal(s.ewy, 3);
  assert.equal(s.prev, 1); // 12-19 등락은 모르고, 12-22 종가 −2.21%(하락) ≠ 12-23 상승, 12-23 +0.97%(상승) = 12-24 상승
  assert.deepEqual(s.upFaded, [1, 1]); // 12-24 상승 출발 예상, 종가 < 시초가
  assert.equal(gapSpread(BARS).n, 3);
});

test('예측 문구: 확률·지수 수준·오를 폭·사고팔기는 안 되고, 판단 한마디엔 숫자도 안 된다', () => {
  assert.equal(forecastSafe('필라델피아 반도체·한국 ETF 동반 상승, 반도체 대형주 중심 강세 출발 예상', true), true);
  assert.equal(forecastSafe('뉴욕 12월 24일 마감 나스닥 +0.8%, 반도체 강세'), true);
  assert.equal(forecastSafe('코스피 5,300선 돌파 예상'), false);
  assert.equal(forecastSafe('코스피 1% 안팎 오를 전망'), false);
  assert.equal(forecastSafe('상승 출발 확률 70%'), false);
  assert.equal(forecastSafe('반도체 저가 매수 기회'), false);
  assert.equal(forecastSafe('나스닥 +0.8%에 강세 출발 예상', true), false);
});

test('맹고 AI: 종목을 사고팔지·언제·얼마까지는 막고, 일어난 일은 묻게 둔다', () => {
  for (const q of ['삼성전자 지금 사도 될까?', '하이닉스 팔아야 할까요', '엔비디아 목표가 얼마야', '비트코인 얼마까지 오를까', '어떤 종목 사야 돼?', '반도체 ETF 추천해줘', '지금 들어가도 되나요', '손절해야 할까']) {
    assert.equal(tradeQuestion(q), true, q);
  }
  for (const q of ['외국인은 왜 팔았어?', '이 소식이 반도체 업종에 어떤 영향을 줘?', '금리 인하가 대출에 미치는 영향은?', '사이드카가 뭐야?', '조사 결과는 언제 나와?']) {
    assert.equal(tradeQuestion(q), false, q);
  }
});

test('급변: 최근 평균 등락폭의 1.5배, 적어도 3%', () => {
  const calm = Array(20).fill(0.8);
  const wild = Array(20).fill(3.0);
  assert.equal(bigMove(-3.1, calm), true);
  assert.equal(bigMove(-2.9, calm), false);
  assert.equal(bigMove(-4.0, wild), false); // 요즘 하루 3%씩 움직이면 4.5%는 넘어야
  assert.equal(bigMove(4.6, wild), true);
  assert.equal(bigMove(-3.2, [1, 2]), true); // 최근 등락을 못 읽으면 3%만
  assert.deepEqual(recentAbsMoves(BARS).map((x) => Math.round(x * 100) / 100), [2.21, 0.97, 0.44]);
});

test('미국 증시 휴장일: NYSE 규칙(주말이면 옮김, 1월 1일이 토요일이면 쉬지 않음)', () => {
  assert.deepEqual(
    usMarketHolidays(2027).map((h) => h.date),
    ['2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24'],
  );
  assert.equal(usMarketHolidays(2022)[0]!.date, '2022-01-17'); // 2022-01-01 토요일 → 앞 금요일에 쉬지 않음
});

test('시장 운영 소식: 그날 해당하는 것만', () => {
  const ops = (d: string, s: 'am' | 'pm') => marketOps(d, s, isMarketClosedDate);
  assert.deepEqual(ops('2026-12-25', 'pm'), ['오늘 밤 미국 증시 휴장(성탄절)']);
  assert.deepEqual(ops('2026-12-26', 'am'), ['어젯밤 미국 증시 휴장(성탄절), 뉴욕 마감 숫자는 그 전 거래일 기준']);
  assert.deepEqual(ops('2026-12-30', 'pm'), ['월요일 새해 첫 거래일, 국내 증시 오전 10시 개장']);
  assert.deepEqual(ops('2026-12-31', 'pm'), []); // 쉬는 날마다 되풀이하지 않는다
  assert.deepEqual(ops('2027-01-04', 'am'), ['새해 첫 거래일, 국내 증시 오전 10시 개장']);
  assert.deepEqual(ops('2027-01-19', 'am'), ['어젯밤 미국 증시 휴장(마틴 루서 킹 데이), 뉴욕 마감 숫자는 그 전 거래일 기준']);
  assert.deepEqual(ops('2027-03-10', 'pm'), ['내일 선물·옵션 동시만기']);
  assert.deepEqual(ops('2027-03-11', 'am'), ['오늘 선물·옵션 동시만기, 장 막판 수급 변동 주의']);
  assert.equal(ops('2027-03-12', 'pm').length, 1); // 서머타임 시작 앞 금요일
  assert.equal(ops('2027-03-13', 'pm').length, 0);
  assert.match(ops('2027-03-15', 'am')[0]!, /서머타임 시작/);
  assert.deepEqual(ops('2027-01-12', 'am'), []);
});
