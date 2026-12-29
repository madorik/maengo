import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marketOps, usMarketHolidays } from '../calendar';
import { bigMove, callsDirection, closeMove, closeOdds, domesticMarket, forecastSafe, isOdds, moveMismatch, oddsCheck, oddsHit, oddsTop, recentAbsMoves, rightMoves, scoreOdds, tradeQuestion, type DailyBar, type DailyPoint, type MarketOdds } from '../market-call';
import { isMarketClosedDate } from '../util/kst';

// 12-22~24 코스피 실제 일별 시세(네이버 증권)
const BARS: DailyBar[] = [
  { day: '2026-12-19', open: 5250, close: 5290.34 },
  { day: '2026-12-22', open: 5261.63, close: 5173.41 },
  { day: '2026-12-23', open: 5200.64, close: 5223.44 },
  { day: '2026-12-24', open: 5293.32, close: 5246.43 },
];

test('종가 등락은 전 거래일 종가와 견준다(시초가가 아니라, 2026-12-29 사용자 "출발말고 종가가 중요한거 아냐?")', () => {
  assert.equal(closeMove(BARS, '2026-12-24'), 0.44); // 시초가로는 +1.34%
  assert.equal(closeMove(BARS, '2026-12-19'), null); // 전 거래일이 없다
  assert.equal(closeMove(BARS, '2026-12-25'), null);
});

test('비율은 상승·하락 둘뿐이고 더하면 꼭 100(2026-12-29 사용자 "보합빼고 상승, 하락 비율로"), 옛 예상은 그리지 않는다', () => {
  assert.equal(isOdds({ up: 52, down: 48 }), true);
  assert.equal(isOdds(undefined), false);
  assert.equal(isOdds({ call: '코스피 보합권 출발 예상', dir: 'flat' }), false);
  assert.equal(isOdds({ up: 43, flat: 15, down: 42 }), false);
  assert.equal(isOdds({ up: 52.5, down: 47.5 }), false);
});

test('지난 비율과 실제 종가: 기운 쪽만 말하고 맞음·빗나감은 기운 날만(거의 반반이라 한 날엔 매기지 않는다)', () => {
  const odds: MarketOdds = { up: 45, down: 55 };
  assert.deepEqual(oddsCheck(odds, BARS, '2026-12-22'), { odds, close: -2.21 });
  assert.equal(oddsCheck(odds, BARS, '2026-12-25'), null);
  assert.equal(oddsTop(odds), '하락 55%');
  assert.equal(oddsTop({ up: 70, down: 30 }), '상승 70%');
  assert.equal(oddsHit({ odds, close: -2.21 }), true);
  assert.equal(oddsHit({ odds: { up: 35, down: 65 }, close: 0.97 }), false); // 12-23
  // 12-28: 하락 54%라 아침에 '거의 반반'이라고 했다 → 실제가 −2.05%여도 '맞음'이라고 하지 않는다
  for (const up of [46, 50, 54]) {
    assert.equal(oddsTop({ up, down: 100 - up }), '거의 반반');
    assert.equal(oddsHit({ odds: { up, down: 100 - up }, close: -2.05 }), null);
  }
  assert.equal(oddsHit({ odds, close: 0 }), null);
});

test('채점: 큰 쪽으로 끝난 날과 어긋남을 센다', () => {
  // 12-22 −2.21%, 12-23 +0.97%, 12-24 +0.44%
  const s = scoreOdds(
    [
      { day: '2026-12-22', odds: { up: 30, down: 70 } },
      { day: '2026-12-23', odds: { up: 62, down: 38 } },
      { day: '2026-12-24', odds: { up: 40, down: 60 } },
      { day: '2026-12-25', odds: { up: 50, down: 50 } }, // 쉬는 날은 세지 않는다
    ],
    BARS,
  );
  assert.equal(s.n, 3);
  assert.equal(s.top, 2);
  assert.deepEqual(s.bins.map((b) => [b.from, b.n, b.said, b.hit]), [[60, 2, 61, 1], [70, 1, 70, 1]]);
  assert.ok(Math.abs(s.brier - (0.09 + 0.1444 + 0.36) / 3) < 1e-6, String(s.brier));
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

// ── 비율 계산(2026-12-29) ──

/** 평일만 이어지는 가짜 시세: 코스피 종가 등락 = 0.6×한국 ETF + 0.2×반도체 − 0.1×전날 장중 + 작은 흔들림 */
function market(days: number) {
  const kospi: DailyBar[] = [];
  const [ewy, sox, nasdaq]: DailyPoint[][] = [[], [], []];
  let [k, e, s, n] = [5000, 100, 9000, 25000];
  let [de, ds, intra] = [0, 0, 0];
  const dates: string[] = [];
  for (let t = Date.UTC(2026, 5, 1); dates.length < days; t += 86_400_000) if (new Date(t).getUTCDay() % 6) dates.push(new Date(t).toISOString().slice(0, 10));
  dates.forEach((day, i) => {
    // 아침 국내 장(간밤 뉴욕을 본다) → 밤 뉴욕 장
    const close = k * (1 + (0.6 * de + 0.2 * ds - 0.1 * intra + Math.sin(i * 3.1) * 0.3) / 100);
    intra = Math.sin(i * 1.7) * 0.8;
    k = close;
    kospi.push({ day, open: close / (1 + intra / 100), close });
    [de, ds] = [Math.sin(i * 2.3) * 1.5, Math.cos(i * 1.1) * 1.8];
    e *= 1 + de / 100;
    s *= 1 + ds / 100;
    n *= 1 + Math.sin(i * 0.9) / 100;
    ewy!.push({ day, close: e });
    sox!.push({ day, close: s });
    nasdaq!.push({ day, close: n });
  });
  return { dates, input: { kospi, ewy: ewy!, sox: sox!, nasdaq: nasdaq! }, next: 0.6 * de + 0.2 * ds - 0.1 * intra };
}
const nextDay = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);

test('비율 계산: 간밤 뉴욕과 전날 장중 흐름에서 종가 등락을 되찾고, 그쪽 몫이 더 크다', () => {
  const m = market(130);
  const last = m.dates.at(-1)!;
  const f = closeOdds(m.input, nextDay(last), last)!;
  assert.ok(Math.abs(f.pct - m.next) < 0.15, `${f.pct} ≈ ${m.next}`);
  assert.ok(isOdds(f.odds));
  assert.equal(f.odds.up > f.odds.down, f.pct > 0, JSON.stringify(f));
  assert.equal(f.usDay, last);
  assert.equal(f.n, 120);
});

test('비율 계산: 뉴욕이 크게 올랐을 때 상승 몫이 크게 내렸을 때보다 크고, 어느 쪽도 0%나 100%라고 하지 않는다', () => {
  const m = market(130);
  const last = m.dates.at(-1)!;
  const bent = (pct: number) => ({ ...m.input, ewy: [...m.input.ewy.slice(0, -1), { day: last, close: m.input.ewy.at(-2)!.close * (1 + pct / 100) }] });
  const [good, bad] = [5, -5].map((p) => closeOdds(bent(p), nextDay(last), last)!.odds);
  assert.ok(good!.up > bad!.up && good!.down < bad!.down, JSON.stringify([good, bad]));
  for (const o of [good!, bad!]) for (const v of Object.values(o)) assert.ok(v >= 1 && v < 90, JSON.stringify(o));
});

test('비율 계산: 이유에 쓸 재료(움직인 폭과 민 몫)를 함께 낸다. 뉴욕이 여러 날 열렸으면 그 날 수와 쌓인 폭', () => {
  const m = market(130);
  const last = m.dates.at(-1)!;
  const { parts } = closeOdds(m.input, nextDay(last), last)!;
  const [a, b] = m.input.ewy.slice(-2);
  assert.equal(parts.sessions, 1);
  assert.equal(parts.ewy.move, Math.round((b!.close / a!.close - 1) * 10000) / 100);
  assert.equal(parts.ewy.push > 0, parts.ewy.move > 0);
  assert.ok(parts.base > 0 && parts.base < 100);
  const bar = m.input.kospi.at(-1)!;
  assert.equal(parts.prior.intra, Math.round((bar.close / bar.open - 1) * 10000) / 100);
  assert.equal(parts.prior.push > 0, parts.prior.intra < 0); // 가짜 시세에선 전날 장중 흐름이 거꾸로 민다
  // 코스피가 마지막 두 날을 쉬었으면 그사이 뉴욕 세 밤이 쌓인다
  const rest = m.dates.at(-3)!;
  const long = closeOdds({ ...m.input, kospi: m.input.kospi.slice(0, -2) }, nextDay(last), rest)!;
  assert.equal(long.parts.sessions, 3);
  assert.equal(long.parts.sox.move, Math.round((m.input.sox.at(-1)!.close / m.input.sox.at(-4)!.close - 1) * 10000) / 100);
});

test('비율 계산: 그날 뒤의 시세를 넣어도 답이 같다(앞날을 보지 않는다)', () => {
  const m = market(130);
  const [last, day] = [m.dates[109]!, m.dates[110]!];
  const cut = { kospi: m.input.kospi.slice(0, 110), ewy: m.input.ewy.slice(0, 110), sox: m.input.sox.slice(0, 110), nasdaq: m.input.nasdaq.slice(0, 110) };
  assert.deepEqual(closeOdds(m.input, day, last), closeOdds(cut, day, last));
});

test('비율 계산: 코스피 기록이 전 거래일까지 없거나 60일이 안 되면 보이지 않는다', () => {
  const m = market(130);
  const last = m.dates.at(-1)!;
  assert.equal(closeOdds({ ...m.input, kospi: m.input.kospi.slice(0, -1) }, '2027-01-01', last), null);
  const few = market(40);
  assert.equal(closeOdds(few.input, '2027-01-01', few.dates.at(-1)!), null);
  assert.equal(closeOdds({ ...m.input, sox: [] }, '2027-01-01', last), null);
});

test('비율 막대 옆에 한쪽을 고른 말이 붙지 않게 한다(2026-12-29 사용자 "예상해주지말자, 퍼센트로하자")', () => {
  for (const t of ['반도체 강세에 상승 출발', '오늘은 하락 마감 예상', '보합권 등락 예상', '한국 ETF 하락에 약세로 출발', '코스피 상승 우세', '오를 것으로 보임']) assert.equal(callsDirection(t), true, t);
  for (const t of ['미국 반도체 지수는 올랐지만, 오늘은 배당 몫만큼 낮게 시작하기 쉬움', '나스닥 하락 마감, 반도체 지수는 상승', '한국 ETF와 미국 반도체 지수가 함께 올라 대형주에 힘']) assert.equal(callsDirection(t), false, t);
});

test('종목 등락을 반대로 쓴 글을 찾는다(2026-12-29 출근길: 오른 AMD를 약세로)', () => {
  const moves = [{ name: /AMD/, pct: 0.63 }, { name: /마이크론/, pct: -1.81 }];
  assert.equal(moveMismatch('마이크론·AMD 하락', moves), true);
  assert.equal(moveMismatch('마이크론 하락, AMD 상승', moves), false);
  assert.equal(moveMismatch('마이크론 강세', moves), true);
  assert.equal(moveMismatch('AMD 신제품 공개', moves), false);
  assert.equal(moveMismatch('AMD 하락', [{ name: /AMD/, pct: 0.02 }]), false);
  // 방향이 끝났다는 말·조건은 방향을 말한 것이 아니다(12-18·12-24 출근길에 실제로 나간 글)
  assert.equal(moveMismatch('AMD 하락세가 멈추며 반도체주 부담이 줄었어요', moves), false);
  assert.equal(moveMismatch('AMD 약세가 이어지면 변동성 확대', moves), false);
  // 쉼표가 앞마디의 끝이면 이름만 빼지 않는다('나스닥은 내렸고 약세를 보였습니다'가 되지 않게)
  assert.equal(rightMoves('나스닥은 내렸고, AMD는 약세를 보였습니다.', moves), null);
  assert.equal(rightMoves('나스닥 1.08% 하락 마감, AMD 4.60% 하락', moves), null);
});

test('우리 장은 국내 증시로 부른다(2026-12-29 사용자)', () => {
  assert.equal(domesticMarket('우리 장은 큰 변동 없이, 우리 장이 열리면 우리 장에서'), '국내 증시는 큰 변동 없이, 국내 증시가 열리면 국내 증시에서');
  assert.equal(domesticMarket('오늘 우리 장, 우리장으로 번질지'), '오늘 국내 증시, 국내 증시로 번질지');
  assert.equal(domesticMarket('우리 장비 업체와 우리 장관'), '우리 장비 업체와 우리 장관');
});

test('종목 방향: 그 회사 주가를 말한 때만 견준다. 맞는 문장을 깨지 않는다(2026-12-29 따로 읽은 검토에서 나온 실수)', () => {
  const m = (name: string, pct: number) => ({ name: new RegExp(name), pct });
  const [amd, mu, tsla, aapl, intc, nv] = [m('AMD', 0.63), m('마이크론', -1.8), m('테슬라', 3), m('애플', -1), m('인텔', 2), m('엔비디아', 1.2)];
  const all = [amd, mu, tsla, aapl, intc, nv];
  for (const t of [
    'AMD와 달리 마이크론 하락',
    '오른 AMD와 달리 마이크론 하락',
    '오른 AMD와 마이크론 하락',
    'AMD와 경쟁하는 마이크론 하락',
    '엔비디아 대비 마이크론 하락 폭 커',
    '테슬라는 유럽에서 값을 내렸습니다.',
    '테슬라 판매 급락',
    '애플 금리 상승 부담',
    '애플 납품가 인상에 부품주 상승',
    '인텔 감원에 비용 내려',
    '인텔 신용등급 하락',
    '엔비디아 목표가 하락',
    '엔비디아 우려에 나스닥 하락',
    '애플 강세론 유지',
  ])
    assert.equal(rightMoves(t, all), t, t);
  // 급등했다가 내린 날: 앞의 말만 보면 거꾸로 읽는다
  for (const t of ['테슬라 급등 뒤 하락 반전', '테슬라는 올랐다가 내렸습니다.']) assert.equal(rightMoves(t, [m('테슬라', -3)]), t, t);
  // 정말 거꾸로 말한 것은 그대로 잡는다
  for (const [t, want] of [
    ['마이크론·퀄컴·AMD 하락', '마이크론·퀄컴 하락'],
    ['마이크론과 퀄컴, AMD가 약세', '마이크론과 퀄컴이 약세'],
    ['AMD와 마이크론 하락', '마이크론 하락'],
    ['AMD·마이크론·퀄컴 등 반도체주 약세', '마이크론·퀄컴 등 반도체주 약세'],
    ['엔비디아 수출 규제 우려에 약세', null],
    ['엔비디아 주가 2.1% 급락', null],
    ['엔비디아가 소폭 내렸습니다.', null],
  ] as [string, string | null][])
    assert.equal(rightMoves(t, all), want, t);
});
