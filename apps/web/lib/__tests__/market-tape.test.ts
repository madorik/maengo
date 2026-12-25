import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ewyLine, flowLine, fxLine, krCloseLine, parseQuote, pctText, previewQuotes, us10yLine, usCloseLine } from '../market-tape';

// 2026-12-24 네이버 증권 실제 답(필요한 칸만)
const nasdaq = { closePrice: '25,028.96', compareToPreviousClosePrice: '282.98', fluctuationsRatio: '1.14', localTradedAt: '2026-12-23T17:15:59-05:00', marketStatus: 'CLOSE', compareToPreviousPrice: { code: '2', name: 'RISING' } };
const sox = { closePrice: '9,831.27', compareToPreviousClosePrice: '168.63', fluctuationsRatio: '1.75', localTradedAt: '2026-12-23T17:15:59-05:00', marketStatus: 'CLOSE', compareToPreviousPrice: { code: '2', name: 'RISING' } };
const dowDown = { closePrice: '49,100.10', compareToPreviousClosePrice: '310.5', fluctuationsRatio: '-0.63', localTradedAt: '2026-12-23T17:15:59-05:00', marketStatus: 'CLOSE', compareToPreviousPrice: { code: '5', name: 'FALLING' } };
const ewy = { closePrice: '127.34', compareToPreviousClosePrice: '2.73', fluctuationsRatio: '2.19', localTradedAt: '2026-12-23T16:00:00-05:00', marketStatus: 'CLOSE', compareToPreviousPrice: { code: '2', name: 'RISING' } };
const kospi = { closePrice: '5,246.43', compareToPreviousClosePrice: '22.99', fluctuationsRatio: '0.44', localTradedAt: '2026-12-24T20:15:00+09:00', marketStatus: 'CLOSE', compareToPreviousPrice: { code: '2', name: 'RISING' } };
const usdkrw = { closePrice: '1,335.40', fluctuationsRatio: '-0.23', fluctuations: '-3.10', localTradedAt: '2026-12-24T17:05:03+09:00', marketStatus: 'OPEN' };
const us10y = { closePrice: '5.0280', fluctuationsRatio: '-0.31', fluctuations: '-0.0160', localTradedAt: '2026-12-23T17:19:58-05:00', marketStatus: 'OPEN' };

test('네이버 답 읽기: 지수는 등락 표시로 부호를, 환율은 숫자 부호를 쓴다', () => {
  const d = parseQuote(dowDown)!;
  assert.equal(d.pct, -0.63);
  assert.equal(d.change, -310.5);
  assert.equal(d.day, '2026-12-23');
  assert.equal(parseQuote(usdkrw)!.change, -3.1);
  assert.equal(parseQuote({ closePrice: '' }), null);
  assert.equal(pctText(1.14), '+1.14%');
  assert.equal(pctText(-0.63), '−0.63%');
});

test('출근길: 뉴욕 마감·한국 ETF·국채·환율 한 줄씩, 오래된 값은 뺀다', () => {
  const us = usCloseLine(
    [
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: '다우', q: parseQuote(dowDown) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    '2026-12-24',
  );
  assert.equal(us, '뉴욕 12월 23일(현지) 마감: 나스닥 25,028.96(+1.14%) · 다우 49,100.10(−0.63%) · 필라델피아 반도체 9,831.27(+1.75%)');
  assert.equal(ewyLine(parseQuote(ewy), '2026-12-24'), '미국 상장 한국 ETF(MSCI 한국, EWY) 127.34달러(+2.19%), 뉴욕 12월 23일 마감');
  assert.equal(us10yLine(parseQuote(us10y), '2026-12-24'), '미 국채 10년 금리 5.028%(전일보다 −1.6bp), 현지 12월 23일 17:19 기준');
  assert.equal(fxLine(parseQuote(usdkrw), '2026-12-24'), '원/달러 1,335.40원(−3.10원, −0.23%), 12월 24일 17:05 기준');
  // 닷새 지난 미국 값은 '밤사이'가 아니다
  assert.equal(usCloseLine([{ name: '나스닥', q: parseQuote(nasdaq) }], '2026-12-29'), null);
});

test('오늘의 증시 예상 칸: 뉴욕 지수는 받은 차례대로, 한국 ETF·원/달러를 붙이고 기준은 뉴욕 마감일', () => {
  const p = previewQuotes(
    [
      { name: '다우', q: parseQuote(dowDown) },
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    parseQuote(ewy),
    parseQuote(usdkrw),
    '2026-12-24',
  )!;
  assert.deepEqual(
    p.quotes.map((q) => [q.name, q.value, q.pct]),
    [
      ['다우', '49,100.10', -0.63],
      ['나스닥', '25,028.96', 1.14],
      ['필라델피아 반도체', '9,831.27', 1.75],
      ['한국 ETF', '127.34달러', 2.19],
      ['원/달러', '1,335.40원', -0.23],
    ],
  );
  assert.equal(p.basis, '뉴욕 12월 23일 마감 기준');
  // 뉴욕 값이 오래됐으면(연휴 지나 닷새째) 칸을 그리지 않는다
  assert.equal(previewQuotes([{ name: '나스닥', q: parseQuote(nasdaq) }], parseQuote(ewy), parseQuote(usdkrw), '2026-12-29'), null);
});

test('퇴근길: 오늘 끝난 국내 지수와 오늘 수급만', () => {
  assert.equal(krCloseLine('코스피', parseQuote(kospi), '2026-12-24'), '코스피 5,246.43 마감(+0.44%, +22.99포인트), 12월 24일 15:30 기준');
  assert.equal(krCloseLine('코스피', parseQuote(kospi), '2026-12-26'), null);
  const trend = { bizdate: '20261224', personalValue: '-11,889', foreignValue: '-3,987', institutionalValue: '+15,421' };
  assert.equal(flowLine('코스피', trend, '2026-12-24'), '코스피 12월 24일 순매수(잠정): 외국인 −3,987억 원 · 기관 +1조 5,421억 원 · 개인 −1조 1,889억 원');
  assert.equal(flowLine('코스피', trend, '2026-12-26'), null);
});

test('외국인 연속 순매도: 반대 방향 날로 끝이 확인된 연속만, 5거래일이 다 있으면 합계', async () => {
  const { flowStreakLine } = await import('../market-tape');
  const days = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-22', '2026-12-23', '2026-12-24'];
  const f = (day: string, foreign: number) => ({ day, foreign, institution: 0, personal: 0 });
  const history = [f('2026-12-17', 500), f('2026-12-18', -1200), f('2026-12-19', -800), f('2026-12-22', -3000), f('2026-12-23', -9000), f('2026-12-24', -3987)];
  assert.equal(flowStreakLine('코스피', history, days), '코스피 12월 24일까지 외국인 5거래일 연속 순매도, 최근 5거래일 외국인 합계 −1조 7,987억 원');
  // 기록이 끊겨 끝을 모르면 연속은 쓰지 않는다
  assert.equal(flowStreakLine('코스피', history.slice(3), days), null);
});

test('업종 등락: 종목 적은 업종·기타·몇 종목만 튄 업종은 빼고 위아래 셋', async () => {
  const { sectorLine } = await import('../market-tape');
  const g = (name: string, changeRate: string, totalCount: number, riseCount: number, fallCount: number) => ({ name, changeRate, totalCount, riseCount, fallCount });
  const line = sectorLine([
    g('창업투자', '6.69', 86, 40, 31),
    g('전자제품', '5.27', 16, 9, 7),
    g('기타', '9.00', 1570, 900, 500),
    g('무선통신서비스', '2.46', 4, 3, 1),
    g('자동차', '2.46', 13, 10, 1),
    g('자동차부품', '2.02', 148, 90, 50),
    g('화학', '-0.98', 121, 40, 70),
    g('화장품', '-2.58', 65, 16, 45),
    g('건강관리기술', '-10.94', 13, 1, 12),
    g('철강', '0.01', 61, 30, 30),
  ]);
  assert.equal(
    line,
    '업종 평균 등락(네이버 업종, 업종 안 종목 평균): 오른 업종 전자제품 +5.27%(16종목 중 9개 상승) · 자동차 +2.46%(13종목 중 10개 상승) · 자동차부품 +2.02%(148종목 중 90개 상승) / 내린 업종 건강관리기술 −10.94%(13종목 중 12개 하락) · 화장품 −2.58%(65종목 중 45개 하락) · 화학 −0.98%(121종목 중 70개 하락)',
  );
});

test('오늘 장 마감 칸: 숫자 셋·누가(외국인 며칠째)·어디가(지수 방향 업종 둘), 오늘 마감이 아니면 그리지 않는다', async () => {
  const { closeBoard, foreignStreak, parseDaily } = await import('../market-tape');
  const fx = { closePrice: '1,446.20', fluctuations: '-3.30', fluctuationsRatio: '-0.23', localTradedAt: '2026-12-24T15:30:00+09:00', marketStatus: 'CLOSE' };
  const days = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-22', '2026-12-23', '2026-12-24'];
  const f = (day: string, foreign: number) => ({ day, foreign, institution: 15421, personal: -11889 });
  const history = [f('2026-12-17', 500), f('2026-12-18', -1200), f('2026-12-19', -800), f('2026-12-22', -3000), f('2026-12-23', -9000), f('2026-12-24', -3987)];
  const g = (name: string, changeRate: string, totalCount: number, riseCount: number, fallCount: number) => ({ name, changeRate, totalCount, riseCount, fallCount });
  const sectors = [g('반도체와반도체장비', '-2.10', 180, 30, 140), g('화장품', '-1.20', 65, 16, 45), g('조선', '1.80', 40, 30, 8), g('기타', '-5.00', 1500, 100, 1300)];
  const down = { ...kospi, fluctuationsRatio: '-1.80', compareToPreviousPrice: { code: '5', name: 'FALLING' } };
  const board = closeBoard({ kospi: parseQuote(down), kosdaq: null, fx: parseQuote(fx), flow: history.at(-1)!, streak: foreignStreak(history, days), sectors }, '2026-12-24')!;
  assert.deepEqual(board.quotes.map((q) => q.name), ['코스피', '원/달러']);
  assert.equal(board.who, '외국인 −3,987억 원(5거래일 연속 순매도) · 기관 +1조 5,421억 원 · 개인 −1조 1,889억 원');
  assert.equal(board.where, '반도체와반도체장비 −2.10% · 화장품 −1.20%');
  assert.equal(board.basis, '12월 24일 15:30 마감 기준');
  // 오른 날은 오른 업종, 오늘 마감 값이 아니면 null
  assert.equal(closeBoard({ kospi: parseQuote(kospi), kosdaq: null, fx: null, flow: null, streak: null, sectors }, '2026-12-24')!.where, '조선 +1.80%');
  assert.equal(closeBoard({ kospi: parseQuote(kospi), kosdaq: null, fx: null, flow: null, streak: null, sectors }, '2026-12-26'), null);
  assert.deepEqual(parseDaily([{ localTradedAt: '2026-12-24', openPrice: '5,293.32', closePrice: '5,246.43' }, { localTradedAt: '', openPrice: '1', closePrice: '1' }]), [{ day: '2026-12-24', open: 5293.32, close: 5246.43 }]);
});
