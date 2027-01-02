import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ewyLine, flowLine, fxLine, krCloseLine, oilSettle, parseCloses, parseOfficialCloses, parseQuote, pctText, previewQuotes, quoteNote, quoteStats, recordLine, scriptBoard, us10yLine, usCloseLine, withNotes, type DailyClose } from '../market-tape';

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

test('오늘의 증시 예상 칸: 뉴욕 지수는 받은 차례대로, 한국 ETF(값 없이 등락만)·원/달러를 붙이고 기준은 뉴욕 마감일', () => {
  const p = previewQuotes(
    [
      { name: '다우', q: parseQuote(dowDown) },
      { name: '나스닥', q: parseQuote(nasdaq) },
      { name: '필라델피아 반도체', q: parseQuote(sox) },
    ],
    null,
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
      ['한국 ETF', '', 2.19],
      ['원/달러', '1,335.40원', -0.23],
    ],
  );
  assert.equal(p.basis, '뉴욕 12월 23일 마감 기준');
  // 뉴욕 값이 오래됐으면(연휴 지나 닷새째) 칸을 그리지 않는다
  assert.equal(previewQuotes([{ name: '나스닥', q: parseQuote(nasdaq) }], null, parseQuote(ewy), parseQuote(usdkrw), '2026-12-29'), null);
});

test('밤사이 숫자 칸: SK하이닉스(미국)를 받았으면 다우 자리에 넣고(등락만), 마감일이 다르면 다우 그대로(2026-12-29)', () => {
  const us = [
    { name: '다우', q: parseQuote(dowDown) },
    { name: 'S&P 500', q: parseQuote(nasdaq) },
    { name: '나스닥', q: parseQuote(nasdaq) },
    { name: '필라델피아 반도체', q: parseQuote(sox) },
  ];
  const hynix = { ...ewy, closePrice: '88.10', fluctuationsRatio: '-2.37', compareToPreviousPrice: { code: '5', name: 'FALLING' } };
  const p = previewQuotes(us, parseQuote(hynix), parseQuote(ewy), parseQuote(usdkrw), '2026-12-24')!;
  assert.deepEqual(p.quotes.map((q) => q.name), ['S&P 500', '나스닥', '필라델피아 반도체', 'SK하이닉스(미국)', '한국 ETF', '원/달러']);
  assert.deepEqual([p.quotes[3]!.value, p.quotes[3]!.pct], ['', -2.37]);
  const old = previewQuotes(us, parseQuote({ ...hynix, localTradedAt: '2026-12-22T16:00:00-05:00' }), parseQuote(ewy), parseQuote(usdkrw), '2026-12-24')!;
  assert.equal(old.quotes[0]!.name, '다우');
  assert.equal(old.quotes.length, 6);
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

// 하루 step%씩 번갈아 오르내리다 마지막 날 크게 움직이는 1년치(2026-12-26 칸 아래 작은 줄). 4월 말에 하루 깊이 빠진 날을 넣어 1년 새 최저는 거기로
const year = (last: number, step = 0.5, days = 300): DailyClose[] => {
  const out: DailyClose[] = [];
  let close = 100;
  // 마지막 날이 12월 23일이 되게 거꾸로(최근 쪽 기록이 있어야 계산한다)
  const end = Date.parse('2026-12-23T00:00:00Z');
  for (let i = 0; i < days; i++) {
    close *= i % 2 ? 1 + step / 100 : 1 - step / 100;
    out.push({ day: new Date(end - (days - 1 - i) * 1.4 * 86_400_000).toISOString().slice(0, 10), close: i === 150 ? close * 0.8 : close });
  }
  return [...out, { day: '2026-12-24', close: out.at(-1)!.close * (1 + last / 100) }];
};
const noteOf = (h: DailyClose[], kind?: 'index' | 'fx') => quoteNote(quoteStats(h.slice(0, -1), { day: '2026-12-24', value: h.at(-1)!.close }), kind);

test('칸 아래 작은 줄: 1년 새 최고 > 평소 폭의 N배 > 사흘째 같은 쪽, 눈에 띄지 않으면 없음', () => {
  // 1년 새 최고가 먼저(평소의 6배라도)
  assert.equal(noteOf(year(3)), '1년 새 최고');
  // 평소 폭(0.5%)의 몇 배: −1.2%면 2.4배
  assert.equal(noteOf(year(-1.2)), '평소 폭의 2.4배');
  // 지수는 1% 안쪽이면 평소의 몇 배라도 말하지 않는다
  assert.equal(noteOf(year(-0.45, 0.15)), undefined);
  // 환율은 0.4%부터
  assert.equal(noteOf(year(-0.45, 0.15), 'fx'), '평소 폭의 3.0배');
  // 평소만큼 움직였으면 없음
  assert.equal(noteOf(year(-0.5)), undefined);
});

test('사흘째·닷새째·6거래일 연속, 기록이 1년이 안 되면 1년 새 최고를 말하지 않는다', () => {
  const base: DailyClose[] = Array.from({ length: 31 }, (_, i) => ({ day: `2026-10-${String(i + 1).padStart(2, '0')}`, close: i % 2 ? 101 : 100 }));
  // 오른 날들은 12월 23일에서 끝난다(최근 쪽 기록이 있어야 계산한다)
  const up = (n: number) => [...base, ...Array.from({ length: n - 1 }, (_, i) => ({ day: `2026-12-${String(24 - (n - 1) + i).padStart(2, '0')}`, close: 101 + (i + 1) * 0.01 }))];
  const at = (h: DailyClose[]) => quoteStats(h, { day: '2026-12-24', value: h.at(-1)!.close + 0.01 });
  assert.equal(quoteNote(at(up(3))), '사흘째 상승');
  assert.equal(quoteNote(at(up(5))), '닷새째 상승');
  assert.equal(quoteNote(at(up(6))), '6거래일 연속 상승');
  // 기록이 두 달뿐이라 가장 높아도 '1년 새 최고'라 하지 않는다
  assert.equal(at(up(6))!.isHigh, false);
});

test('AI에게 줄 기록 줄: 1년 최고치에서 5% 넘게 내려와 있으면 그 폭과 날짜까지', () => {
  const h = year(0);
  const peakAt = h.findIndex((d) => d.day >= '2026-06-10');
  const peak = { day: h[peakAt]!.day, close: h.at(-1)!.close * 1.1 };
  const withPeak = h.slice(0, -1).map((d, k) => (k === peakAt ? peak : d));
  const s = quoteStats(withPeak, { day: '2026-12-24', value: h.at(-1)!.close });
  assert.equal(recordLine([{ name: '나스닥', s }]), `기록·흐름(일별 종가로 서버 계산): 나스닥 1년 최고치(${Number(peak.day.slice(5, 7))}월 ${Number(peak.day.slice(8, 10))}일)보다 −9.1%`);
  assert.equal(recordLine([{ name: '나스닥', s: null }]), null);
});

test('일별 종가 읽기: 오래된 것부터, 같은 날은 하나만', () => {
  assert.deepEqual(
    parseCloses([
      { localTradedAt: '2026-12-24T14:15:59-05:00', closePrice: '25,187.15' },
      { localTradedAt: '2026-12-23', closePrice: '25,028.96' },
      { localTradedAt: '2026-12-23', closePrice: '1' },
      { localTradedAt: 'x', closePrice: '3' },
    ]),
    [
      { day: '2026-12-23', close: 25028.96 },
      { day: '2026-12-24', close: 25187.15 },
    ],
  );
  assert.deepEqual(withNotes([{ name: '나스닥', value: '1', pct: 1 }], new Map([['나스닥', '사흘째 상승']])), [{ name: '나스닥', value: '1', pct: 1, note: '사흘째 상승' }]);
});

test('최근 쪽 기록이 없으면(마지막 기록이 일주일 넘게 앞서면) 계산하지 않는다', () => {
  const h = year(3).slice(0, -1).filter((d) => d.day < '2026-12-10');
  assert.equal(quoteStats(h, { day: '2026-12-24', value: 200 }), null);
});

test('원고에 넘기는 국내 증시 앞 숫자: 미국 3대 지수는 빼고 한국 ETF·수급을 말로(2026-12-26)', () => {
  const board = { title: '밤사이 미국 증시', basis: '뉴욕 12월 23일 마감 기준', quotes: [{ name: '다우', value: '50,106.50', pct: 0.65 }, { name: '필라델피아 반도체', value: '9,831.27', pct: 1.75 }, { name: '한국 ETF', value: '', pct: 2.19 }] };
  const flow = { day: '2026-12-23', foreign: -30, institution: 9596, personal: -9839 };
  assert.deepEqual(scriptBoard(board, flow), [
    '필라델피아 반도체 9,831.27(+1.75%), 뉴욕 12월 23일 마감 기준',
    '미국에 상장된 한국 증시 ETF(+2.19%), 뉴욕 12월 23일 마감 기준',
    '전 거래일(12월 23일) 코스피 외국인 순매도 30억 원, 기관 순매수 9,596억 원',
  ]);
  // 오늘 예상부터 말하는 원고는 전 거래일 코스피와 견줄 수 있게(2026-12-29)
  assert.ok(scriptBoard(board, flow, { prev: { day: '2026-12-28', pct: -2.05 } }).includes('전 거래일(12월 28일) 코스피 −2.05%'));
  assert.deepEqual(scriptBoard(null, flow), []);
  assert.deepEqual(scriptBoard({ ...board, quotes: board.quotes.slice(0, 1) }, flow), []);
});

test('공식 지수(공공데이터포털): 이름이 같은 줄만 오래된 날부터, 깨진 답은 빈 목록', () => {
  const item = [
    { basDt: '20261223', idxNm: '코스피', clpr: '5223.44', fltRt: '.97' },
    { basDt: '20261222', idxNm: '코스피', clpr: '5173.41', fltRt: '-2.21' },
    { basDt: '20261222', idxNm: '코스피 200', clpr: '700.1' },
    { basDt: '20261221', idxNm: '코스피', clpr: '' },
  ];
  assert.deepEqual(parseOfficialCloses({ response: { body: { items: { item } } } }, '코스피'), [
    { day: '2026-12-22', close: 5173.41 },
    { day: '2026-12-23', close: 5223.44 },
  ]);
  assert.deepEqual(parseOfficialCloses({ OpenAPI_ServiceResponse: {} }, '코스피'), []);
  assert.deepEqual(parseOfficialCloses(null, '코스피'), []);
});

test('앵커에 넘기는 누가·업종은 부호를 말로 바꾼다(2026-12-29)', async () => {
  const { spokenClose } = await import('../market-tape');
  assert.deepEqual(spokenClose({ who: '외국인 +5,181억 원 · 기관 +1조 7,008억 원 · 개인 −2조 1,623억 원', where: '항공화물운송과물류 −4.94% · 자동차 −4.72%' }), {
    who: '외국인 5,181억 원 순매수 / 기관 1조 7,008억 원 순매수(1조 원 넘게) / 개인 2조 1,623억 원 순매도(2조 원 넘게)',
    where: '항공화물운송과물류 4.94% 하락 / 자동차 4.72% 하락',
  });
  assert.equal(spokenClose({ who: '외국인 −3,987억 원(3거래일 연속 순매도)', where: '' }).who, '외국인 3,987억 원 순매도, 3거래일 연속');
  assert.deepEqual(spokenClose({ who: '', where: '' }), {});
});

test('유가 정산가: 전일 값에 적힌 날짜가 그날일 때, 아니면 장이 닫힌 그날 값(2027-01-02)', () => {
  const info = (keyDesc: string) => [{ code: 'openPrice', keyDesc, value: '77.43' }, { code: 'lastClosePrice', keyDesc, value: '80.87' }];
  const live = { closePrice: '81.20', localTradedAt: '2027-01-04T02:10:00-06:00', marketStatus: 'OPEN' };
  assert.equal(oilSettle({ ...live, marketIndexTotalInfos: info('2026.12.31.') }, '2026-12-31'), 80.87);
  assert.equal(oilSettle({ ...live, marketIndexTotalInfos: info('2027.01.04.') }, '2026-12-31'), null);
  assert.equal(oilSettle({ closePrice: '80.87', localTradedAt: '2026-12-31T16:00:00-06:00', marketStatus: 'CLOSE' }, '2026-12-31'), 80.87);
  assert.equal(oilSettle(null, '2026-12-31'), null);
});
