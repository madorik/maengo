import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyReview, fixFlowNight, nightProblems } from '../briefing-review';
import type { StockMove } from '../market-preview';
import type { TapeQuote } from '../market-tape';
import { fixNight, nightMoves, withNight } from '../night-moves';
import type { BriefingInsight } from '../server/briefing-insight';

// 2026-12-28(현지) 뉴욕 마감: 반도체 지수는 올랐는데 마이크론은 내리고 ASML은 올랐다
const sox = (pct: number): TapeQuote[] => [{ name: '필라델피아 반도체', value: '9,825.07', pct }];
const STOCKS: StockMove[] = [
  { ref: 'MU', name: '마이크론', pct: -1.81 },
  { ref: 'AMD', name: 'AMD', pct: 0.63 },
  { ref: 'ASML', name: 'ASML', pct: 4.28 },
  { ref: 'NVDA', name: '엔비디아', pct: 0.01 },
];
const N = nightMoves(sox(0.84), STOCKS)!;
const ABOUT = '뉴욕 증시 하락';
const fix = (t: string, context = '', n = N) => {
  const f = fixNight(t, n, context);
  return f ? f.text || f.alt : t;
};

test('12-29 실제 제목: 지수가 올랐는데 반도체주 약세 → 엇갈려', () => {
  assert.equal(fix('나스닥 0.38% 하락, 반도체주 약세'), '나스닥 0.38% 하락, 반도체주 엇갈려');
  assert.equal(fix('뉴욕 증시 하락, 반도체 약세'), '뉴욕 증시 하락, 반도체주 엇갈려');
  assert.equal(fix('뉴욕 3대 지수 하락, 반도체주 약세 번져'), '뉴욕 3대 지수 하락, 반도체주 엇갈려');
  assert.equal(fix('대중 규제 우려에 반도체주 하락, 장 후반 낙폭 축소', ABOUT), '대중 규제 우려에 반도체주 엇갈려, 장 후반 낙폭 축소');
  assert.equal(fix('나스닥 하락, 반도체주도 동반 약세…대중 규제 우려'), '나스닥 하락, 반도체주는 엇갈려…대중 규제 우려');
  // 오른 AMD는 내린 회사에서 뺀다
  assert.equal(fix('대중 첨단 반도체 수출 규제 강화 우려에 마이크론·퀄컴·AMD 하락'), '대중 첨단 반도체 수출 규제 강화 우려에 마이크론·퀄컴 하락');
  // 이름이 하나뿐이면 그 마디를 뺀다
  assert.equal(fix('나스닥 0.38% 하락 마감, AMD 2% 하락'), '나스닥 0.38% 하락 마감');
  // 고친 글은 다시 봐도 그대로
  assert.equal(fixNight('나스닥 0.38% 하락, 반도체주 엇갈려', N), null);
});

test('반대로도: 지수가 내렸는데 강세라고 하면 바로잡고, 크게 내렸으면 엇갈렸다고도 하지 않는다', () => {
  assert.equal(fix('나스닥 최고치, 반도체주 강세', '', nightMoves(sox(-0.9), STOCKS)!), '나스닥 최고치, 반도체주 엇갈려');
  assert.equal(fix('나스닥 최고치 경신, 반도체주 강세', '', nightMoves(sox(-3.1), STOCKS)!), '나스닥 최고치 경신');
  // 반대로 간 종목이 하나도 없으면 엇갈린 것이 아니다
  assert.equal(fix('나스닥 0.38% 하락, 반도체주 약세', '', nightMoves(sox(0.84), [{ ref: 'ASML', name: 'ASML', pct: 4.28 }])!), '나스닥 0.38% 하락');
  // 문장 가운데라 말을 바꿀 수 없으면 그 마디를 뺀다. 남는 것이 없으면 빈 글(다른 후보나 첫 이슈 제목으로)
  assert.equal(fix('반도체주 약세에 나스닥 하락, 다우는 소폭 상승', ABOUT), '다우는 소폭 상승');
  assert.deepEqual(fixNight('미국 반도체주 약세에 투자심리 위축', N), { text: '', alt: '', problem: "미국 반도체 지수(+0.84%)와 반대: '반도체주 약세'" });
});

test('맞는 말, 국내 이야기, 다른 때·다른 것 이야기는 그대로 둔다', () => {
  for (const [t, context] of [
    ['나스닥 0.38% 하락, 반도체주 강세'],
    ['나스닥 0.38% 하락, 반도체 규제 우려'],
    ['코스피 2% 급락, 반도체주 약세'],
    ['뉴욕 증시 하락에 국내 반도체주 약세'],
    ['미국 규제 우려에 반도체주 급락', '코스피 2% 하락'],
    ['반도체주 급락, 외국인 매도'],
    ['뉴욕 증시 하락, 메모리 반도체 약세'],
    ['뉴욕 증시 하락, 반도체 장비주 약세'],
    ['반도체 수출 증가 전망과 자동차·철강 등 6개 업종 흐림', ABOUT],
    ['뉴욕 증시 상승, 반도체주 하락 우려'],
    ['나스닥 사상 최고, 올해 반도체주 하락'],
    ['AMD 시간외 5% 급락'],
    ['필라델피아 반도체지수는 이틀 동안 약 15% 뛰었고, AMD도 7.2% 하락'],
    ['마이크론 등 반도체주 하락', ABOUT],
    ['마이크론 하락'],
    // 2026-12-29 따로 읽은 검토: 맞는 말이 '달리 마이크론 하락'으로 깨졌다. 일본 반도체주는 뉴욕 지수와 견주지 않는다
    ['AMD와 달리 마이크론 하락'],
    ['日 증시, 반도체주 약세에 일제히 하락…닛케이 1.34% 내려', ABOUT],
    // 2026-12-18·24 출근길에 실제로 나간 글
    ['엔비디아 하락세가 멈추며 반도체주 부담이 줄었어요', '뉴욕 증시 상승'],
    ['반도체주 약세가 이어지면 미국 주식 변동성 확대', '뉴욕 증시 하락'],
  ] as [string, string?][])
    assert.equal(fixNight(t, N, context ?? ''), null, t);
  // 지수가 거의 안 움직인 날·값을 못 받은 날은 견주지 않는다
  assert.equal(fixNight('나스닥 하락, 반도체주 약세', nightMoves(sox(0.1), STOCKS)!), null);
  assert.equal(nightMoves([], STOCKS), null);
});

test('재검토 단계: 큰 제목·알림·이슈 줄을 고치고 기록을 남긴다. 못 고친 큰 제목은 고친 첫 이슈 제목으로', () => {
  const base = {
    headline: '나스닥 0.38% 하락, 반도체주 약세',
    push: '나스닥 0.38% 하락, 반도체 규제 우려',
    lead: { fact: '대중 반도체 규제 우려에 마이크론·퀄컴·AMD 하락', tone: 'minus', about: '', flow: 0 },
    flows: [{ title: '뉴욕 증시 하락, 반도체 약세', text: '대중 규제 우려에 반도체주 하락, 장 후반 낙폭 축소', claim: '대중 규제 우려에 반도체주 하락, 장 후반 낙폭 축소', fact: '뉴욕 3대 지수 하락, 나스닥 0.38% 하락 마감', ids: [1], tag: '', watch: [], tone: 'minus' }],
    checks: [],
    personal: [],
  } as unknown as BriefingInsight;
  const env = { items: [{ id: 1, title: '뉴욕증시 하락, 나스닥 0.38% 내려', text: '마이크론과 퀄컴, AMD 등 반도체주가 하락했어요.' }], known: '', advises: () => false, date: '2026-12-29' };
  const run = (x: BriefingInsight) => applyReview(x, nightProblems(x, N), env);
  const { insight, notes } = run(base);
  assert.equal(insight.headline, '나스닥 0.38% 하락, 반도체주 엇갈려');
  assert.equal(insight.push, base.push);
  assert.equal(insight.lead?.fact, '대중 반도체 규제 우려에 마이크론·퀄컴 하락');
  assert.equal(insight.flows[0]!.title, '뉴욕 증시 하락, 반도체주 엇갈려');
  assert.equal(insight.flows[0]!.claim, '대중 규제 우려에 반도체주 엇갈려, 장 후반 낙폭 축소');
  assert.equal(insight.flows[0]!.text, insight.flows[0]!.claim);
  assert.ok(notes.length === 4 && notes.every((n) => n.action === 'fixed'));
  assert.deepEqual(nightProblems(insight, N), []);
  assert.deepEqual(nightProblems(base, null), []);
  assert.equal(run({ ...base, headline: '미국 반도체주 약세에 투자심리 위축' }).insight.headline, '뉴욕 증시 하락, 반도체주 엇갈려');
});

test('시트 안 근거 줄: 반대로 말한 이름·반도체주를 고치고, 못 고치면 그 줄을 뺀다. 결과에 따라는 앞일이라 그대로', () => {
  const flow = {
    title: '뉴욕 증시 하락, 반도체주 엇갈려',
    fact: '뉴욕 3대 지수 하락, 나스닥 0.38% 하락 마감',
    // 첫째는 12-29 출근길에 실제로 나간 근거 줄
    reasons: ['대중 반도체 수출 규제 우려에 마이크론·퀄컴·AMD 약세', '반도체주 약세', '미국 반도체주 약세에 투자심리 위축', '쿠바 공습 소식에 투자심리 위축'],
    counter: '필라델피아 반도체 지수는 12월 28일 0.84% 상승',
    points: ['반도체주 약세에 투자심리 위축', '장 후반 낙폭 축소'],
    analysis: ['규제 우려가 커진 영향', '저가 매수 유입'],
    branches: [{ when: '규제가 시행되면', then: '반도체주 약세' }],
    ids: [1],
  } as unknown as BriefingInsight['flows'][number];
  const { flow: got, notes } = fixFlowNight(flow, N);
  assert.deepEqual(got.reasons, ['대중 반도체 수출 규제 우려에 마이크론·퀄컴 약세', '반도체주 엇갈려', '쿠바 공습 소식에 투자심리 위축']);
  assert.equal(got.counter, flow.counter);
  assert.deepEqual([got.points, got.analysis], [['장 후반 낙폭 축소'], ['저가 매수 유입']]);
  assert.deepEqual(got.branches, flow.branches);
  assert.equal(notes.length, 4);
  // 국내 이슈의 근거 줄과 퇴근길(간밤 숫자 없음)은 그대로
  assert.equal(fixFlowNight({ ...flow, title: '코스피 2% 급락', fact: '코스피 5,139.09 마감', reasons: ['반도체주 약세'], points: undefined, analysis: undefined }, N).notes.length, 0);
  assert.equal(fixFlowNight(flow, null).flow, flow);
});

test('앵커 원고: 반도체주를 지수와 반대로 말한 문장은 엇갈렸다고 바꾸거나 뺀다', () => {
  const say = (s: string, n = N) => withNight([`간밤 뉴욕부터 보겠습니다. ${s}`], n)[0]!.replace(/^간밤 뉴욕부터 보겠습니다\.\s?/, '');
  assert.equal(say('나스닥은 0.38% 내렸고, 반도체주도 약세를 보였습니다.'), '나스닥은 0.38% 내렸고, 반도체주는 엇갈렸습니다.');
  assert.equal(say('대중 규제 우려에 반도체주가 일제히 하락했습니다.'), '대중 규제 우려에 반도체주가 엇갈렸습니다.');
  assert.equal(say('반도체주가 약세를 보이면서 나스닥은 0.38% 내렸습니다.'), '반도체주가 엇갈리면서 나스닥은 0.38% 내렸습니다.');
  assert.equal(say('반도체주가 하락한 가운데 나스닥은 0.38% 내렸습니다.'), '반도체주가 엇갈린 가운데 나스닥은 0.38% 내렸습니다.');
  assert.equal(say('반도체주 약세에 나스닥이 0.38% 내렸습니다.'), '나스닥이 0.38% 내렸습니다.');
  // 말만 바꾸면 뜻이 이상해지는 문장은 뺀다
  assert.equal(say('반도체주가 약세를 보이며 지수를 끌어내렸습니다. 다우는 소폭 내렸습니다.'), '다우는 소폭 내렸습니다.');
  // 지수가 크게 오른 날은 엇갈린 것이 아니다. 까닭으로 앞세운 말만 떼거나 문장을 뺀다
  const big = nightMoves(sox(3.2), STOCKS)!;
  assert.equal(say('반도체주는 약세를 보였습니다. 다우는 올랐습니다.', big), '다우는 올랐습니다.');
  // 반대쪽: 지수가 내렸는데 강세
  assert.equal(say('반도체주는 강세를 보였습니다.', nightMoves(sox(-0.9), STOCKS)!), '반도체주는 엇갈렸습니다.');
  // 12-29 출근길 원고의 실제 문장: 오른 AMD만 뺀다
  assert.equal(say('마이크론과 퀄컴, AMD 등 반도체주가 약세를 보였고, 주요 지수의 낙폭이 일부 줄었습니다.'), '마이크론과 퀄컴 등 반도체주가 약세를 보였고, 주요 지수의 낙폭이 일부 줄었습니다.');
});

test('앵커 원고: 맞는 말·국내 이야기·앞날 이야기는 그대로 둔다', () => {
  const keep = [
    '간밤 뉴욕에서 나스닥은 0.38% 내렸고, 반도체주는 강세를 보였습니다.',
    '어제 코스피는 2.05% 급락했습니다. 반도체주가 약세를 보였습니다.',
    '간밤 뉴욕 증시는 내렸습니다. 국내 반도체주는 어제 약세를 보였습니다.',
    '간밤 뉴욕 증시는 내렸습니다. 반도체주가 약세를 이어 가면 외국인 매도가 늘 수 있습니다.',
    '간밤 뉴욕 증시는 내렸습니다. 올해 반도체주는 크게 내렸습니다.',
    '마이크론 약세는 삼성전자와 SK하이닉스에 부담입니다.',
    '내년 반도체 수출은 28.8% 늘어날 전망입니다.',
  ];
  assert.deepEqual(withNight(keep, N), keep);
  assert.equal(withNight(keep, null), keep);
});
