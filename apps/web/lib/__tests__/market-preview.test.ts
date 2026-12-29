import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exDividendText } from '../ex-dividend';
import type { OddsParts } from '@maengo/core/market-call';
import { lastDayName, movesOf, openWatch, opsParts, pointsOf, reachFor, reasonOf, sectorOf, stockLine, type StockMove } from '../market-preview';
import type { TapeQuote } from '../market-tape';

// 2026-12-28(현지) 뉴욕 마감, 12-29 출근길 화면의 여섯 칸
const QUOTES: TapeQuote[] = [
  { name: 'S&P 500', value: '7,418.97', pct: -0.16 },
  { name: '나스닥', value: '25,090.63', pct: -0.38 },
  { name: '필라델피아 반도체', value: '9,825.07', pct: 0.84 },
  { name: 'SK하이닉스(미국)', value: '', pct: -2.37 },
  { name: '한국 ETF', value: '', pct: -1.37 },
  { name: '원/달러', value: '1,340.00원', pct: 0 },
];
const STOCKS: StockMove[] = [
  { ref: 'MU', name: '마이크론', pct: -1.81 },
  { ref: 'AMD', name: 'AMD', pct: 0.63 },
  { ref: 'ASML', name: 'ASML', pct: 4.28 },
  { ref: 'NVDA', name: '엔비디아', pct: 0.01 },
];
const advises = (t: string) => /매수|매도하|사세요|담아/.test(t);
const CHECK = { advises, moves: movesOf(QUOTES, STOCKS) };
const CTX = { ...CHECK, stocks: STOCKS, quotes: QUOTES, ids: new Set([11, 12]), ops: ['오늘 배당락, 오늘 산 주식부터 올해 결산배당 제외'] };

// 12-29 아침 계산의 재료
const PARTS: OddsParts = { ewy: { move: -1.37, push: -0.38 }, sox: { move: 0.84, push: 0.3 }, prior: { intra: -0.66, close: -2.05, push: 0.24 }, base: 53, sessions: 1 };
const FLAT = { intra: 0.1, close: 0.2, push: -0.03 };
const why = (up: number, parts: Partial<OddsParts> = {}, quotes = QUOTES, last = '어제') => reasonOf({ odds: { up, down: 100 - up }, parts: { ...PARTS, ...parts } }, quotes, last);
/** 숫자 칸에 없는 값으로 보는 날 */
const night = (sox: number, ewy: number, prior: OddsParts['prior'] = FLAT): Partial<OddsParts> => ({ sox: { move: sox, push: sox * 0.4 }, ewy: { move: ewy, push: ewy * 0.3 }, prior });

test('이유 두 줄: 시안과 같은 글(12-29 엇갈린 날, 12-23 한쪽으로 기운 날)', () => {
  assert.deepEqual(why(52), ['미국 반도체 +0.84%, 한국 ETF −1.37%로 엇갈려,', '어제 급락 뒤 반등 여지까지 더해 거의 반반']);
  assert.deepEqual(why(35, { ewy: { move: -2.2, push: -0.65 }, sox: { move: -4.57, push: -1.77 }, prior: { intra: -1.68, close: -2.21, push: 0.6 } }, []), ['미국 반도체 −4.57%, 한국 ETF −2.20% 동반 하락,', '어제 급락 뒤 반등 여지에도 하락 쪽이 높음']);
});

test('이유 둘째 줄: 비율이 기운 쪽과 재료가 어긋나지 않는다', () => {
  const up = { intra: 1.5, close: 2.4, push: -0.6 };
  const down = { intra: -1.2, close: -0.8, push: 0.5 };
  // 뉴욕과 같은 쪽
  assert.deepEqual(why(70, night(2, 1), []), ['미국 반도체 +2.00%, 한국 ETF +1.00% 함께 상승,', '국내 증시도 상승 쪽이 높음']);
  assert.equal(why(70, night(2, 1, down), [])[1], '어제 하락 뒤 반등 여지까지 더해 상승 쪽이 높음');
  assert.equal(why(62, night(2, 1, up), [])[1], '어제 급등 뒤 숨 고르기에도 상승 쪽이 높음');
  // 뉴욕과 반대쪽: 전날 흐름이 까닭이거나, 없으면 지난 시세
  assert.equal(why(40, night(0.3, 0.2, up), [])[1], '어제 급등 뒤 숨 고르기로 하락 쪽이 높음');
  assert.equal(why(58, night(-0.3, -0.2), [])[1], '최근 반년 오른 날이 많아 상승 쪽이 높음');
  // 지난 반년이 그쪽이 아니면 없는 까닭을 짓지 않는다
  assert.equal(why(58, { ...night(-0.3, -0.2), base: 50 }, [])[1], '국내 증시는 상승 쪽이 높음');
  assert.equal(why(40, { ...night(0.3, 0.2), base: 45 }, [])[1], '최근 반년 내린 날이 많아 하락 쪽이 높음');
  // 뉴욕이 크게 움직인 날 작은 전날 흐름은 말하지 않는다
  assert.equal(why(80, night(4, 4, { intra: 1, close: 0.9, push: -0.3 }), [])[1], '국내 증시도 상승 쪽이 높음');
  assert.equal(why(62, night(1, 1, { intra: 1, close: 0.9, push: -0.3 }), [])[1], '어제 상승 뒤 숨 고르기에도 상승 쪽이 높음');
  // 엇갈린 날엔 더 크게 민 것
  assert.equal(why(60, night(3, -1), [])[1], '미국 반도체 영향이 더 커 상승 쪽이 높음');
  assert.equal(why(40, night(0.5, -3), [])[1], '한국 ETF 영향이 더 커 하락 쪽이 높음');
  assert.equal(why(60, night(2, 1, { intra: -1.2, close: 0.4, push: 0.6 }), [])[1], '어제 장중 하락 뒤 반등 여지로 상승 쪽이 높음');
  // 반반
  assert.equal(why(50, night(1, -1), [])[1], '서로 맞서 상승·하락 거의 반반');
  assert.equal(why(47, night(-1, -1, down), [])[1], '어제 하락 뒤 반등 여지로 거의 반반');
  assert.equal(why(52, night(0.5, 0.5), [])[1], '오름폭이 작아 거의 반반');
  // 큰 쪽이 55%부터 '높음'
  assert.match(why(55)[1], /상승 쪽이 높음$/);
  assert.match(why(54)[1], /거의 반반$/);
});

test('이유 첫 줄: 하룻밤이면 숫자 칸과 같은 값, 국내 연휴 뒤엔 쌓인 폭, 뉴욕 휴장이면 그 사실', () => {
  // 계산에 쓴 종가가 칸과 0.01 달라도 화면에서는 같은 값
  assert.match(why(52, { sox: { move: 0.83, push: 0.3 } })[0], /미국 반도체 \+0\.84%/);
  // 새해 첫 장(1월 4일): 12월 30일 아침 뒤 뉴욕이 두 번 열렸다
  assert.equal(why(60, { ...night(3.21, 1.1), sessions: 2 }, QUOTES, '수요일')[0], '쉬는 동안 미국 반도체 +3.21%, 한국 ETF +1.10% 함께 상승,');
  assert.deepEqual(why(60, { ...night(0, 0, { intra: -2, close: -2.5, push: 0.7 }), sessions: 0 }, QUOTES, '금요일'), ['간밤 뉴욕 증시 휴장으로 새 움직임 없고,', '금요일 급락 뒤 반등 여지로 상승 쪽이 높음']);
  // 제자리와, 계산이 거꾸로 쓴 재료(올랐는데 하락 쪽으로 민 것)
  assert.equal(why(60, night(1.2, 0.01), [])[0], '미국 반도체 +1.20%, 한국 ETF +0.01%로 마감,');
  assert.equal(why(60, { sox: { move: 1.2, push: 0.4 }, ewy: { move: 0.6, push: -0.05 }, prior: FLAT }, [])[0], '미국 반도체 +1.20% 상승,');
});

test('이유는 어느 날이든 두 줄이고 좁은 화면에서 세 줄을 넘지 않을 길이다(2026-12-29 사용자 "4줄은 너무 길어 … 2~3줄로")', () => {
  const priors = [FLAT, { intra: -1.2, close: -2.5, push: 0.6 }, { intra: -1.2, close: 0.4, push: 0.6 }, { intra: 1.2, close: 2.5, push: -0.6 }, { intra: 1.2, close: -0.4, push: -0.6 }];
  for (const base of [40, 60]) for (const up of [16, 45, 50, 55, 89]) for (const sox of [-10.55, 0, 10.55]) for (const ewy of [-10.55, 0, 10.55]) for (const prior of priors) for (const sessions of [0, 1, 3]) {
    const [first, second] = why(up, { ...night(sox, ewy, prior), base, sessions }, [], '금요일');
    // 폭 320(글자 14.5px, 한글 11.8·띄어쓰기 4)에서 276px 안: 첫 줄은 쉼표에서 나눠 두 줄까지, 둘째 줄은 한 줄
    const px = (t: string) => t.replace(/ /g, '').length * 11.8 + (t.length - t.replace(/ /g, '').length) * 4;
    assert.ok(first.split(/(?<=,)\s/).filter(Boolean).length <= 2 && [...first.split(/(?<=,)\s/), second].every((t) => px(t) <= 276), `${first} / ${second}`);
    assert.match(first, /,$/);
    assert.doesNotMatch(second, /지난 시세|null/);
    assert.match(second, up >= 55 ? /상승 쪽이 높음$/ : up <= 45 ? /하락 쪽이 높음$/ : /거의 반반$/);
  }
});

test('업종은 정해 둔 말만', () => {
  assert.equal(sectorOf('반도체주'), '반도체');
  assert.equal(sectorOf('없음'), '');
});

test('포인트: 근거 종목의 마감 값을 서버가 붙이고, 오른 종목을 하락 요인으로 적은 것은 버린다(2026-12-29 AMD)', () => {
  const got = pointsOf(
    [
      { name: '메모리주 약세', reach: '삼성전자·SK하이닉스에 부담', side: 'down', ref: 'MU' },
      { name: '반도체주 약세', reach: '국내 반도체에 부담', side: 'down', ref: 'AMD' },
      { name: '반도체 장비주 강세', reach: '국내 장비주에 힘', side: 'up', ref: 'ASML' },
      { name: '연말 양도세 매도 끝', reach: '대주주 기준 피하려는 매도 마무리', side: 'up', ref: '#11' },
      { name: '원화 약세', reach: '수출주엔 힘', side: 'up', ref: 'FX' },
    ],
    CTX,
  );
  assert.deepEqual(got, [
    { name: '메모리주 약세', reach: '삼성전자·SK하이닉스에 부담', side: 'down', quote: { name: '마이크론', pct: -1.81 } },
    { name: '반도체 장비주 강세', reach: '국내 장비주에 힘', side: 'up', quote: { name: 'ASML', pct: 4.28 } },
    { name: '연말 양도세 매도 끝', reach: '대주주 기준 피하려는 매도 마무리', side: 'up' },
  ]);
});

test('포인트: 한 줄에 힘과 부담을 같이 적으면 요인 쪽만 남기고, 섞인 일(혼조)과 안 움직인 원/달러는 버린다(2026-12-29 AI 연습 두 번째 답 그대로)', () => {
  const RAW = [
    { name: '미국 반도체주 혼조', reach: '국내 반도체주 투자심리에 부담', side: 'down', ref: '11' },
    { name: '원/달러 하락', reach: '수출 기업 환산 실적엔 부담, 외국인 수급엔 도움', side: 'up', ref: 'FX' },
    { name: '배당락', reach: '결산배당주 가격에 반영', side: 'down', ref: '시장 운영 소식' },
  ];
  const fx = (pct: number, p: object = {}) => pointsOf([{ ...RAW[1], ...p }], { ...CTX, quotes: QUOTES.map((q) => (q.name === '원/달러' ? { ...q, pct } : q)) });
  assert.deepEqual(pointsOf(RAW, { ...CTX, quotes: QUOTES.map((q) => (q.name === '원/달러' ? { ...q, pct: -0.55 } : q)) }), [
    { name: '원/달러 하락', reach: '외국인 수급엔 도움', side: 'up', quote: { name: '원/달러', pct: -0.55 } },
  ]);
  // 그날 아침 7시엔 원/달러가 그대로였다
  assert.deepEqual(fx(0), []);
  // 값과 반대로 말한 것
  assert.deepEqual(fx(0.55), []);
  assert.equal(fx(-0.55, { name: '원화 강세' }).length, 1);
  assert.equal(fx(0.55, { name: '원화 강세' }).length, 0);
  assert.equal(fx(0.55, { name: '원화 약세', reach: '외국인 수급에 부담', side: 'down' }).length, 1);
  // 길어서 잘린 말을 보이지 않는다
  assert.equal(fx(-0.55, { reach: '수출 기업 환산 실적엔 부담, 외국인 수급엔 도움이 될 수 있음' })[0]!.reach, '외국인 수급엔 도움이 될 수 있음');
  assert.deepEqual(fx(-0.55, { reach: '외국인 수급에 도움이 되고 국내 증시 전반의 투자심리에도 힘' }), []);
  // 요인과 반대인 말뿐이면 버린다. '부담 완화'는 힘
  assert.equal(reachFor('외국인 수급에 부담', 'up'), null);
  assert.equal(reachFor('반도체주 부담 완화', 'up'), '반도체주 부담 완화');
  assert.equal(reachFor('대주주 기준 피하려는 매도 마무리', 'up'), '대주주 기준 피하려는 매도 마무리');
});

test('포인트: 근거가 없거나, 거의 안 움직인 종목이거나, 위 오늘 일정에 있는 이야기거나, 숫자·권유가 든 것은 버린다', () => {
  const one = (p: object) => pointsOf([{ name: '메모리주 약세', reach: '반도체에 부담', side: 'down', ref: 'MU', ...p }], CTX).length;
  assert.equal(one({}), 1);
  assert.equal(one({ ref: '' }), 0);
  assert.equal(one({ ref: '99' }), 0);
  assert.equal(one({ ref: 'NVDA' }), 0);
  assert.equal(one({ name: '배당락', ref: '11' }), 0);
  assert.equal(one({ reach: '삼성전자 매수 기회' }), 0);
  assert.equal(one({ side: 'flat' }), 0);
  // 오늘 장이 어느 쪽으로 갈지는 비율 막대로만
  assert.equal(one({ reach: '반도체주 하락 출발 예상' }), 0);
  assert.deepEqual(pointsOf(null, CTX), []);
});

test('개장 뒤 볼 것: 업종과 전 거래일 외국인 순매수, 사흘 넘으면 연속 일수, 새해 첫날은 10시', () => {
  const flow = { day: '2026-12-28', foreign: 5294, institution: 1000, personal: -6294 };
  assert.deepEqual(openWatch('2026-12-29', '반도체', flow, { sign: 1, run: 1 }), { text: '9시 개장 뒤, 외국인이 반도체를 사는지 보기', note: '외국인은 어제 코스피 5,294억 원 순매수' });
  assert.equal(openWatch('2026-12-29', '', { ...flow, foreign: -300 }, { sign: -1, run: 4 }).text, '9시 개장 뒤, 외국인이 다시 사는지 보기');
  assert.equal(openWatch('2026-12-29', '', { ...flow, foreign: -300 }, { sign: -1, run: 4 }).note, '외국인은 어제까지 4거래일 연속 순매도');
  assert.match(openWatch('2027-01-04', '은행', { ...flow, day: '2026-12-30' }, null).text, /^10시 개장 뒤, 외국인이 은행을 사는지/);
  assert.equal(openWatch('2026-12-29', '반도체', null, null).note, undefined);
});

test('직전 거래일 이름: 바로 어제면 어제, 주말·연휴 뒤면 요일', () => {
  assert.equal(lastDayName('2026-12-28', '2026-12-29'), '어제');
  assert.equal(lastDayName('2027-01-08', '2027-01-11'), '금요일');
  // 새해 첫 장의 직전 거래일은 12월 30일 수요일
  assert.equal(lastDayName('2026-12-30', '2027-01-04'), '수요일');
});

test('시장 운영 소식 한 줄을 제목과 덧붙임으로 나눈다', () => {
  assert.deepEqual(opsParts('오늘 배당락, 오늘 산 주식부터 올해 결산배당 제외'), { title: '오늘 배당락', note: '오늘 산 주식부터 올해 결산배당 제외' });
  assert.deepEqual(opsParts('올해 결산배당은 오늘 산 주식까지(배당 기준일이 12월 말인 회사)'), { title: '올해 결산배당은 오늘 산 주식까지', note: '배당 기준일이 12월 말인 회사' });
  assert.deepEqual(opsParts('오늘 국내 증시 휴장(신정), 다음 장은 1월 4일 월요일 오전 10시'), { title: '오늘 국내 증시 휴장(신정)', note: '다음 장은 1월 4일 월요일 오전 10시' });
  assert.deepEqual(opsParts('내일 선물·옵션 동시만기'), { title: '내일 선물·옵션 동시만기' });
});

test('AI에게 주는 종목 줄에는 고를 이름이 대괄호로 붙는다', () => {
  assert.equal(stockLine(STOCKS.slice(0, 2), '2026-12-28'), '미국 주요 종목, 뉴욕 12월 28일(현지) 마감: 마이크론[MU] −1.81% · AMD[AMD] +0.63%');
  assert.equal(stockLine([], '2026-12-28'), null);
});

test('배당락 설명: 전날 저녁에는 하루 옮겨 말하고, 지수 몫은 확인한 해에만 숫자로', () => {
  const day = exDividendText('오늘', '2026-12-29');
  assert.equal(day.mean, '오늘 산 주식부터 올해 배당을 못 받는 날');
  assert.deepEqual([day.had, day.not], ['어제까지 산 사람', '오늘 산 사람']);
  assert.match(day.checks[0]!, /1% 안팎이 배당 몫\(증권가 추정\)/);
  const eve = exDividendText('내일', '2026-12-29');
  assert.deepEqual([eve.had, eve.not], ['오늘까지 산 사람', '내일 산 사람']);
  assert.match(eve.why, /내일은 낮은 값에서/);
  assert.match(exDividendText('월요일', '2027-12-29').checks[2]!, /월요일과 상관없음/);
  assert.doesNotMatch(exDividendText('오늘', '2027-12-29').checks[0]!, /%/);
});
