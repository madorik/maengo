import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OutlookDeep } from '../deep';
import { fixDataMonth } from '../event-facts';
import type { ReportMarket } from '../markets';
import type { Outlook, OutlookEvent } from '../outlook';
import type { OutlookResult } from '../result';
import {
  aiIssues, badFix, conditionDir, deepIssues, marketTextIssue, namesEvent, outlookIssues, outlookReviewPrompt, outlookTone, pathIssues, rebasedIn, resultIssues, reviewDeepWith, reviewDue, reviewOutlookWith,
  reviewResultWith, strayNumbers, versusExpected, weekLineIssue, type ReviewPart,
} from '../outlook-review';

// 2026-12-21 주에 실제로 나간 글(운영 report_outlooks)로 시험한다

const market = (key: 'kospi' | 'kosdaq' | 'usdkrw', name: string, from: number, to: number): ReportMarket => ({
  key, name, unit: key === 'usdkrw' ? '원' : '', points: [{ date: '2026-12-11', value: from }, { date: '2026-12-14', value: (from + to) / 2 }, { date: '2026-12-18', value: to }],
});
const MARKETS = [market('kospi', '코스피', 5064.32, 5150.48), market('kosdaq', '코스닥', 707.88, 746.92), market('usdkrw', '원·달러 환율', 1410.2, 1418.5)];

const GDP: OutlookEvent = {
  date: '2026-12-23',
  title: '미국 GDP·PCE, 성장과 물가에 출렁일 증시',
  teaser: '미국 3분기 GDP와 개인소비지출 물가가 함께 나옵니다. 금리 부담이 성장과 물가 숫자에 달려 있습니다.',
  mark: '금리 부담이 성장과 물가 숫자에',
  detail: '',
  paths: [
    { when: '물가가 예상 웃돌면', then: '근원 PCE가 월간 0.2% 전망을 웃돌면 물가 경계가 다시 살아날 수 있습니다. 추가 긴축 경계와 금리 부담이 커질 가능성이 큽니다.', signal: 'red', mark: '금리 부담이 커질 가능성' },
    { when: '물가가 예상 밑돌면', then: '근원 PCE가 월간 0.2% 전망을 밑돌면 물가가 꺾였다는 신호가 됩니다. 추가 인상 우려가 줄고 위험자산 심리가 살아날 수 있습니다.', signal: 'green' },
  ],
  tags: [],
  ids: [1],
  source: 'calendar',
};
const IPO: OutlookEvent = {
  date: '2026-12-24',
  title: '코스닥 4곳 상장, 공모가 하회에 새내기주 부담',
  teaser: '인터엑스·데스틴파워·엠디에스코리아·제논이 코스닥에 상장합니다. 4곳 중 3곳의 공모가가 희망 범위 하단을 밑돌았습니다.',
  detail: '',
  paths: [
    { when: '공모가를 웃돌면', then: '공모가를 밑돈 3곳의 투자심리 부담이 일부 줄어들 가능성이 있습니다.', signal: 'green' },
    { when: '공모가를 밑돌면', then: '새내기주 투자심리가 위축되는 쪽에 무게가 실립니다.', signal: 'red' },
  ],
  tags: [],
  ids: [2],
  source: 'news',
};
const SOURCE = [
  '[이번 주] 12월 21일(월)~27일(일)',
  'C1 12월 23일(수) 미국 GDP·PCE 물가. 근원 PCE 전월 대비 0.2%, GDP 연율 4.3% 전망',
  'C2 12월 24일(목) 인터엑스·데스틴파워·엠디에스코리아·제논 4곳 코스닥 상장. 3곳의 공모가가 희망 범위 하단을 밑돌았다',
  '[지난주 시장] 코스피 5,064.32 → 5,150.48(1.7% 상승) · 코스닥 707.88 → 746.92(5.5% 상승)',
].join('\n');
const outlook = (over: Partial<Outlook> = {}): Outlook => ({
  v: 1,
  start: '2026-12-21',
  headline: '미국 GDP·PCE 발표, 물가와 성장 숫자에 출렁일 증시',
  pushTitle: '미국 GDP·물가, 증시 향방 가를 숫자',
  events: [GDP, IPO],
  recap: [],
  economy: { headline: 'AI 반도체주 강세와 함께 코스피·코스닥 상승, 환율도 상승', notes: [{ key: 'kosdaq', text: 'AI 반도체주 급등에 필라델피아 반도체지수 강세, 코스닥 5.5% 상승' }, { key: 'kospi', text: 'AI 반도체주 급등에 뉴욕증시 주요 지수 동반 상승, 코스피 1.7% 상승' }] },
  markets: MARKETS,
  items: {},
  model: 'test',
  ...over,
});
const none = async () => null;
const answer = (...problems: Record<string, unknown>[]) => async () => ({ problems: problems.map((p) => ({ kind: 'fact', evidence: '', problem: '틀림', sure: true, fix: '', ...p })) });

test('맞는 글은 규칙이 하나도 짚지 않고 그대로 나간다', async () => {
  assert.deepEqual(outlookIssues(outlook(), { source: SOURCE }), []);
  const o = outlook();
  const r = await reviewOutlookWith(o, { source: SOURCE }, none);
  assert.deepEqual(r.notes, []);
  assert.deepEqual(r.value, o);
});

test('AI가 짚은 곳: 거르기를 넘는 고침만 넣고, 못 고치면 뺀다', async () => {
  const r = await reviewOutlookWith(
    outlook(),
    { source: SOURCE },
    answer(
      { key: 'e2.title', problem: '희망 범위 하단을 밑돈 공모가를 공모가 하회로', fix: '코스닥 4곳 상장, 낮아진 공모가에 새내기주 시험대' },
      { key: 'e2.p1.then', fix: '희망 범위를 밑돈 공모가로 상장한 3곳의 투자심리 부담이 일부 줄어들 가능성.' },
      // 자료에 없는 숫자로 고친 글은 받지 않고 그 칸을 뺀다(갈래는 둘 다)
      { key: 'e1.p1.then', kind: 'number', fix: '근원 PCE가 월간 0.7% 전망을 웃도는 물가 확인. 금리 부담 확대 가능성.' },
      // 확실하지 않다고 한 것과 모르는 칸은 버린다
      { key: 'e1.teaser', sure: false, fix: '다른 글' },
      { key: 'e9.title', fix: '없는 일정 제목이에요' },
    ),
  );
  assert.equal(r.value.events[1]!.title, '코스닥 4곳 상장, 낮아진 공모가에 새내기주 시험대');
  assert.match(r.value.events[1]!.paths![0]!.then, /희망 범위를 밑돈/);
  assert.match(r.value.events[1]!.detail, /희망 범위를 밑돈/);
  assert.equal(r.value.events[0]!.paths, undefined);
  assert.equal(r.value.events[0]!.teaser, GDP.teaser);
  assert.deepEqual(r.notes.map((n) => [n.key, n.action]), [['e2.title', 'fixed'], ['e2.p1.then', 'fixed'], ['e1.p1.then', 'dropped']]);
});

test('뜻이 어색한 곳은 못 고쳐도 두고, 큰 제목은 비지 않고, 제목의 걸린 것이 틀리면 이름만 남긴다', async () => {
  const r = await reviewOutlookWith(outlook(), { source: SOURCE }, answer({ key: 'headline' }, { key: 'pushTitle' }, { key: 'e2.title' }, { key: 'e1.teaser', kind: 'wording' }));
  assert.equal(r.value.headline, GDP.title);
  assert.equal(r.value.pushTitle, undefined);
  assert.equal(r.value.events[1]!.title, '코스닥 4곳 상장');
  assert.deepEqual(r.notes.map((n) => n.action), ['fixed', 'dropped', 'fixed', 'kept']);
});

test('부동산 일정은 일정째 빼고, 이미 저장한 글에선 차례 번호가 밀리지 않게 둔다', async () => {
  const home: OutlookEvent = { ...IPO, date: '2026-12-21', title: '대신동 542가구 분양, 청약 경쟁에 실수요 갈림', teaser: '부산 대신동 542가구 분양의 특별공급과 1순위 청약. 청약 수요가 가르는 일정.', paths: undefined };
  const o = outlook({ events: [home, GDP] });
  const ask = answer({ key: 'e1.title', kind: 'rule', problem: '부동산 이야기' });
  const source = `${SOURCE}\n대신동 542가구 1순위`;
  assert.deepEqual((await reviewOutlookWith(o, { source }, ask)).value.events.map((e) => e.title), [GDP.title]);
  assert.equal((await reviewOutlookWith(o, { source, keepEvents: true }, ask)).value.events.length, 2);
});

test('나중에 다시 볼 때 건너뛸 칸은 보여 주지도 고치지도 않는다', async () => {
  let part: ReviewPart | null = null;
  const r = await reviewOutlookWith(outlook({ headline: '코스피 9% 급등' }), { source: SOURCE, keepEvents: true, skip: new Set(['headline', 'e1']) }, async (p) => ((part = p), null));
  assert.ok(!part!.cells.some((c) => c.key === 'headline' || c.key.startsWith('e1.')));
  assert.equal(r.value.headline, '코스피 9% 급등');
});

test('날짜와 요일: 달력과 다르면 바로잡고, 해가 바뀌는 주도 센다', async () => {
  const o = outlook({ events: [{ ...GDP, teaser: '12월 23일(목) 미국 3분기 GDP와 개인소비지출 물가 발표. 금리 부담이 갈리는 숫자.', mark: undefined }, IPO] });
  assert.match((await reviewOutlookWith(o, { source: SOURCE }, none)).value.events[0]!.teaser, /12월 23일\(수\)/);
  const next = outlook({ start: '2026-12-28', events: [{ ...GDP, date: '2027-01-02', teaser: '1월 2일(토) 미국 물가 발표. 금리 부담이 갈리는 숫자를 확인하는 자리.' }], economy: undefined });
  assert.deepEqual(outlookIssues(next, { source: `${SOURCE}\n1월 2일(토)` }).filter((i) => i.kind === 'time'), []);
  // 제목의 요일이 그 일정 날과 다르다
  const head = await reviewOutlookWith(outlook({ headline: '금요일 미국 GDP·PCE, 물가에 출렁일 증시' }), { source: SOURCE }, none);
  assert.equal(head.value.headline, '수요일 미국 GDP·PCE, 물가에 출렁일 증시');
});

test('자료에 없는 숫자: 비율·금액은 짚고, 센 개수는 넘어간다', () => {
  assert.deepEqual(strayNumbers('4곳 중 3곳, 갈래 2개', '상장 네 곳'), []);
  assert.deepEqual(strayNumbers('근원 PCE 7% 상승', SOURCE), [7]);
  assert.deepEqual(strayNumbers('S&P500·HBM4·G20', SOURCE), []);
});

test('갈래: 방향이 다른 두 조건, 신호 색은 글과 같은 쪽', () => {
  assert.equal(conditionDir('물가가 예상 웃돌면'), 1);
  assert.equal(conditionDir('물가가 예상 밑돌면'), -1);
  assert.equal(conditionDir('기존 계획을 유지하면'), 0);
  assert.equal(outlookTone('추가 긴축 경계와 금리 부담 확대 가능성'), 'bad');
  assert.equal(outlookTone('추가 인상 우려 완화와 위험자산 심리 개선 가능성'), 'good');
  assert.equal(outlookTone('금리 인상 기대 후퇴'), 'good');
  assert.equal(outlookTone('금리 인하 기대 후퇴'), 'bad');
  assert.equal(outlookTone('수입물가 부담 완화, 수출 회복 기대 후퇴'), 'mixed');
  const key = (k: number, part: string) => `p${k + 1}.${part}`;
  assert.deepEqual(pathIssues(GDP.paths!, key), []);
  assert.deepEqual(pathIssues(IPO.paths!, key), []);
  const flipped = [{ ...GDP.paths![0]!, signal: 'green' as const }, GDP.paths![1]!];
  assert.deepEqual(pathIssues(flipped, key).map((i) => [i.key, i.fix]), [['p1.signal', 'red']]);
  const same = [{ when: '물가가 높으면', then: '금리 부담 확대 가능성.' }, { when: '물가가 높으면', then: '금리 부담 완화 가능성.' }];
  assert.deepEqual(pathIssues(same, key).map((i) => i.key), ['p2.when']);
});

test('지난주 시장: 한 주 등락 값은 바로잡고, 방향이 반대면 AI가 보게 하고, 다른 것의 등락은 넘어간다', () => {
  const at = (t: string) => marketTextIssue(t, MARKETS, '2026-12-14');
  assert.equal(at('AI 반도체주 급등에 뉴욕증시 주요 지수 동반 상승, 코스피 1.7% 상승'), null);
  assert.equal(at('외국인 매수에 코스피 2.4% 상승')?.fix, '외국인 매수에 코스피 1.7% 상승');
  assert.equal(at('외국인 매도에 코스피 1.7% 하락')?.soft, true);
  assert.equal(at('유가 하락에 매수세 회복'), null);
  assert.equal(at('코스피 하락 우려 완화'), null);
  assert.equal(at('금요일 하루 코스피 0.4% 하락'), null);
});

test('시장 예상과 실제 값 견주기: 기준이 다르거나 터무니없이 벌어지면 견주지 않는다', () => {
  assert.equal(versusExpected('전월 대비 0.3% 상승', '전월 대비 0.2% 상승'), 'up');
  assert.equal(versusExpected('전월 대비 0.1% 하락', '전월 대비 0.1% 하락'), 'same');
  assert.equal(versusExpected('전월 대비 0.1% 하락', '전월 대비 0.2% 상승'), 'unlike');
  assert.equal(versusExpected('전년 대비 2.9%', '근원 전년 대비 2.8%'), null);
  assert.equal(versusExpected('전월 0.2%, 전년 2.9%', '전월 0.3%'), null);
  assert.equal(versusExpected('4.3%', '0.0%'), null);
  assert.equal(versusExpected('3.75~4.00%', '4.00%로 0.25%p 인상'), null);
  assert.equal(versusExpected('0.25%p 인상', '동결'), 'unlike');
  assert.equal(versusExpected('6천 명 감소', '5만 명 증가'), 'unlike');
  assert.equal(versusExpected('8만 6,000명', '8만 8,000~9만 3,000명'), 'down');
  assert.equal(versusExpected('영업이익 14조 2천억 원', '영업이익 13조 원'), 'up');
  assert.equal(versusExpected('22만 건', '4~5만 명'), null);
});

const DEEP: OutlookDeep = {
  v: 1,
  asOf: '2026-12-22T12:10:01.277Z',
  newsUntil: '2026-12-22',
  summary: ['12월 23일 미국 3분기 GDP 3차 추정치와 11월 PCE 물가지수가 함께 발표됩니다.', '쟁점은 GDP 연율 4.3% 증가 전망과 근원 PCE 월간 0.2% 상승 전망이 맞을지입니다.', '근원 PCE 둔화 기대와 연준 추가 인상 관측이 맞서고 있습니다.'],
  figures: [{ label: 'GDP 예상', note: '전분기 대비 연율 환산 시장 전망', value: '4.3%' }, { label: '근원 PCE', note: '전월 대비 상승률 전망', value: '0.2%' }],
  issues: [{ title: '물가 둔화와 긴축 경계', sides: [{ who: '시장', says: '근원 PCE가 0.2% 오르는 데 그쳐 월간 물가가 둔화할 것으로 봅니다.' }, { who: '연준', says: '물가가 아직 목표를 웃돌아 추가 인상 기조를 이어갈 수 있습니다.' }] }],
  history: '',
  scenarios: GDP.paths!,
  checks: [{ what: '근원 PCE 월간', now: '0.2%', why: '근원 물가가 둔화했는지에 따라 긴축 경계가 달라집니다.' }],
  expect: '0.0%',
  expectPrev: '0.1%',
  sources: [],
  model: 'test',
};

test('딥리서치: 묶은 일정의 예상 한 값은 빼고, 뺀 칸 때문에 차례가 밀리지 않고, 쟁점은 두 입장이 남을 때만', async () => {
  const ctx = { source: `${SOURCE}\n0.0% 0.1%`, event: GDP };
  assert.deepEqual(deepIssues(DEEP, ctx).map((i) => i.key), ['expect']);
  const r = await reviewDeepWith(DEEP, ctx, answer({ key: 's1' }, { key: 's2' }, { key: 'f1' }, { key: 'i1.s2' }, { key: 'c1', fix: '근원 PCE 월간: 0.2% (전월보다 둔화했는지에 따라 긴축 경계가 달라집니다)' }));
  assert.equal(r.value.expect, undefined);
  assert.equal(r.value.expectPrev, undefined);
  // 세 줄 가운데 하나까지만 뺀다
  assert.deepEqual(r.value.summary, DEEP.summary.slice(1));
  assert.deepEqual(r.value.figures, []);
  assert.deepEqual(r.value.issues, []);
  assert.equal(r.value.checks[0]!.why, '전월보다 둔화했는지에 따라 긴축 경계가 달라집니다.');
  assert.deepEqual(r.notes.map((n) => [n.key, n.action]), [['s1', 'dropped'], ['s2', 'kept'], ['f1', 'dropped'], ['i1.s2', 'dropped'], ['c1', 'fixed'], ['expect', 'dropped']]);
});

// 2026-12-27 딥리서치 점검에서 나온 세 가지(실제 기사 문장과 실제로 나온 고침)
const CPI = { date: '2026-12-31', title: '한국 12월 소비자물가, 대출 부담 커질까', last: [{ value: '2.7%', basis: '전년 대비', period: '11월' }], split: ['2.7%보다 높으면', '2.7%보다 낮으면'] as [string, string] };
const REBASE = "국가데이터처가 소비자물가지수를 개편했다. 올해 11월 전년 동월 대비 상승률은 새 지수 기준 2.8%로 기존 지수(2.7%)보다 0.1%p 올랐다. 새 기준 1~11월 누계 상승률은 2.7%로 종전과 같다. 11월 근원물가는 새 지수 기준 2.4%다.";
const CPI_DEEP: OutlookDeep = {
  ...DEEP, expect: undefined, expectPrev: undefined, history: '', issues: [], figures: [], checks: [],
  summary: ['12월 31일 한국 12월 소비자물가 발표, 물가 둔화 여부 확인', '11월 상승률은 2.7%, 한은은 물가 압력 지속 경고'],
  scenarios: [
    { when: '2.7%보다 높으면', then: '12월 물가가 2.7%를 웃도는 결과. 금리 부담 우려가 커져 건설·증권의 부담 확대 가능성.', signal: 'red' },
    { when: '2.7%보다 낮으면', then: '12월 상승률이 2.7% 아래로 둔화하는 결과. 금리 부담 완화로 건설·증권의 숨통이 트일 가능성.', signal: 'green' },
  ],
};

test('기준 숫자: 기사가 새 지수·수정치로 다르게 적었으면 짚고, 누계·근원·다른 나라·맞는 값은 넘어간다', () => {
  const r = rebasedIn(CPI.last, CPI.title, REBASE);
  assert.match(r!.problem, /11월 값이 2\.8%/);
  assert.match(r!.evidence, /새 지수 기준 2\.8%$/);
  assert.equal(rebasedIn([{ ...CPI.last[0]!, value: '2.8%' }], CPI.title, REBASE), null);
  assert.equal(rebasedIn(CPI.last, CPI.title, '소비자물가 새 기준 1~11월 누계 상승률은 2.9%다. 11월 근원물가는 새 지수 기준 2.4%다. 미국 소비자물가 11월 확정치는 3.1%다.'), null);
  assert.equal(rebasedIn(CPI.last, '한국 12월 수출, 반도체 기대', REBASE), null);
  assert.equal(rebasedIn([{ value: '4.00~4.25%', name: '지금 금리' }], '미국 FOMC 의사록', REBASE), null);
});

test('기준 숫자가 다르면 고치지 않고 알림으로 남기고, 결과 칸의 기준만 바꾼 고침은 받지 않는다', async () => {
  const ctx = { source: `${CPI_DEEP.summary.join('\n')}\n${REBASE}`, event: CPI };
  const swap = { key: 'p1.then', kind: 'number', problem: '비교 기준을 기존 지수로 둠', fix: '12월 물가가 2.8%를 웃도는 결과. 금리 부담 우려가 커져 건설·증권의 부담 확대 가능성.' };
  // AI가 못 짚어도 규칙이 남긴다
  for (const ask of [none, answer(swap, { key: 'last', kind: 'number', evidence: '올해 11월 전년 동월 대비 상승률은 새 지수 기준 2.8%로 기존 지수(2.7%)보다', fix: '11월 2.8%(전년 대비)' })]) {
    const r = await reviewDeepWith(CPI_DEEP, ctx, ask);
    assert.deepEqual(r.value.scenarios, CPI_DEEP.scenarios);
    const last = r.notes.filter((n) => n.key === 'last');
    assert.equal(last.length, 1);
    assert.equal(last[0]!.action, 'kept');
    assert.match(last[0]!.before, /2\.7%/);
    assert.match(last[0]!.evidence!, /2\.8%/);
  }
  // 서버가 정한 조건은 고칠 칸으로 주지 않고, 자료에 없는 말로 짚은 직전 값은 받지 않는다
  let seen: string[] = [];
  const clean = { source: CPI_DEEP.summary.join('\n'), event: CPI };
  const r = await reviewDeepWith(CPI_DEEP, clean, async (part) => {
    seen = part.cells.map((c) => c.key);
    return answer({ key: 'last', kind: 'number', evidence: '11월 상승률은 3.0%로 고쳐졌다고 한다', fix: '3.0%' })();
  });
  assert.ok(seen.includes('last') && !seen.includes('p1.when'));
  assert.deepEqual(r.notes, []);
  // 이번 주 일정도 같은 규칙
  const o = outlook({ events: [{ ...IPO, ...CPI, teaser: '한국 12월 소비자물가 발표.', paths: CPI_DEEP.scenarios }], recap: [] });
  assert.ok(outlookIssues(o, { source: `${SOURCE}\n[9] 11월 소비자물가 상승률, 새 지수 기준 2.8% — 기존 2.7%` }).some((i) => i.key === 'e1.last'));
});

test('숫자·근거를 지운 고침은 받지 않고 원래 글을 둔다. 방향이 반대라고 짚은 것은 받는다', async () => {
  const before = '12월 증가율이 100.2% 밑으로 발표되는 결과. 반도체 실적 눈높이 조정 가능성 확대. 11월 반도체 수출액 630억 달러와 비교해 증가 흐름의 둔화 여부 확인.';
  const vague = '반도체 실적 눈높이 조정 가능성으로 반도체가 먼저 반응. 잠정 수출로 큰 방향이 알려져 있어 반응 폭은 제한적일 수 있음.';
  const i = { key: 'p2.then', kind: 'logic' as const, problem: '조건을 되풀이하고 업종 반응이 없음', fix: vague };
  assert.match(badFix(i, before)!, /숫자·근거가 빠져/);
  assert.equal(badFix({ ...i, problem: '조건과 결과의 방향이 반대' }, before), null);
  assert.equal(badFix({ ...i, kind: 'number' }, before), null);
  assert.equal(badFix({ ...i, fix: '12월 증가율이 100.2%를 밑도는 결과. 반도체 수출액 630억 달러에서 둔화 여부 확인.' }, before), null);
  // 숫자가 없던 글, 제목·소개는 이 자로 보지 않는다
  assert.equal(badFix(i, '반도체 실적 눈높이 조정 가능성 확대. 증가 흐름의 둔화 여부 확인.'), null);
  assert.equal(badFix({ ...i, key: 'e1.title' }, before), null);
  const deep = { ...DEEP, expect: undefined, expectPrev: undefined, scenarios: [{ when: '높으면', then: '반도체 실적 눈높이 상향 가능성 확대. 11월 반도체 수출액 630억 달러.' }, { when: '낮으면', then: before }] };
  const r = await reviewDeepWith(deep, { source: `${SOURCE}\n${before}`, event: IPO }, answer({ ...i }));
  assert.equal(r.value.scenarios[1]!.then, before);
  assert.equal(r.notes.find((n) => n.key === 'p2.then')!.action, 'kept');
});

test("'결과에 따라'가 빈 채 나가면 기록을 남긴다", async () => {
  const r = await reviewDeepWith({ ...DEEP, expect: undefined, expectPrev: undefined, scenarios: [] }, { source: SOURCE, event: IPO }, none);
  assert.deepEqual(r.notes.map((n) => [n.key, n.action]), [['paths', 'kept']]);
  const o = outlook({ events: [{ ...IPO, ...CPI, teaser: '한국 12월 소비자물가 발표.', paths: undefined }], recap: [] });
  assert.ok((await reviewOutlookWith(o, { source: `${SOURCE} 2.7%` }, none)).notes.some((n) => n.key === 'e1.paths'));
});

const RESULT: OutlookResult = {
  v: 1,
  at: '2026-12-24T02:30:04.931Z',
  headline: '제논, 코스닥 상장 첫날 공모가 대비 장 초반 158.75% 상승',
  meaning: '제논이 공모가를 크게 웃돌며 거래돼 신규 상장주의 투자심리 부담이 일부 줄어들 수 있습니다.',
  mark: '투자심리 부담이 일부 줄어들 수',
  scenario: 0,
  sources: [],
  model: 'test',
};

test('결과: 한 종목으로 전체를 말한 뜻은 빼고, 아직 결과가 아니면 결과째 거둔다', async () => {
  const ctx = { source: '제논 공모가 대비 158.75% 상승. 상장 4곳', event: IPO, scenarios: IPO.paths! };
  const drop = await reviewResultWith(RESULT, ctx, answer({ key: 'meaning', kind: 'logic', problem: '한 종목으로 새내기주 전체를 말함' }, { key: 'scenario', kind: 'logic', problem: '넷 중 하나의 결과' }));
  assert.equal(drop.value!.meaning, '');
  assert.equal(drop.value!.mark, undefined);
  assert.equal(drop.value!.scenario, null);
  const fix = await reviewResultWith(RESULT, ctx, answer({ key: 'meaning', kind: 'logic', fix: '제논 한 종목의 첫 거래라 나머지 상장 종목의 흐름은 더 확인할 필요' }));
  assert.match(fix.value!.meaning, /한 종목/);
  const none = await reviewResultWith(RESULT, ctx, answer({ key: 'headline', problem: '아직 예정인 일' }));
  assert.equal(none.value, null);
  assert.equal(none.notes[0]!.action, 'dropped');
});

test('결과의 예상 대비 말이 실제 값과 다르면 AI가 먼저 보고, 남으면 규칙이 고친다', async () => {
  const cpi = { ...GDP, title: '미국 소비자물가, 금리 향방 가를 숫자', expect: '전월 대비 0.2%' };
  const bad: OutlookResult = { ...RESULT, headline: '미국 11월 소비자물가 전월 대비 0.3% 상승, 예상대로 나온 물가', actual: '전월 대비 0.3%', short: '0.3% 상승, 예상대로', push: '미국 소비자물가 0.3% 상승, 예상대로', call: '예상대로 나왔어요', meaning: '물가 부담이 이어지며 금리 인하 기대가 뒤로 밀릴 수 있습니다.', mark: undefined, scenario: 1 };
  const ctx = { source: '미국 11월 소비자물가 전월 대비 0.3% 상승, 예상 0.2%', event: cpi, scenarios: GDP.paths! };
  let hints: string[] = [];
  const r = await reviewResultWith(bad, ctx, async (p) => ((hints = p.hints.map((h) => h.key)), null));
  // 뜻(부담이 이어지며)이 맞은 갈래(초록)와 엇갈리는 것도 같이 보인다. 갈래 번호가 바로잡히면 뜻은 그대로 남는다
  assert.deepEqual(hints, ['headline', 'short', 'push', 'call', 'scenario', 'meaning']);
  assert.equal(r.value!.meaning, bad.meaning);
  assert.equal(r.value!.short, '0.3% 상승, 예상보다 높게');
  assert.equal(r.value!.push, '미국 소비자물가 0.3% 상승, 예상보다 높게');
  assert.equal(r.value!.call, undefined);
  assert.equal(r.value!.scenario, 0);
  // 맞는 결과는 그대로
  assert.deepEqual(resultIssues({ ...bad, headline: '미국 11월 소비자물가 0.3% 상승, 예상보다 높게 나온 물가', short: undefined, push: undefined, call: '예상보다 높게 나왔어요', scenario: 0 }, ctx), []);
});

test('이번 주 한 줄: 나온 결과와 다른 예상 대비 말이면 버린다', () => {
  const cpi = { ...GDP, title: '미국 소비자물가, 금리 향방 가를 숫자', expect: '전월 대비 0.2%' };
  const o = { events: [cpi, IPO], results: { '0': { ...RESULT, actual: '전월 대비 0.3%', call: '예상보다 높게 나왔어요' } } };
  assert.match(weekLineIssue('물가는 예상대로, 다음 관문은 24일 코스닥 상장', o) ?? '', /예상보다 높게/);
  assert.equal(weekLineIssue('물가는 예상보다 높게, 다음 관문은 24일 코스닥 상장', o), null);
  assert.match(weekLineIssue('물가는 예상대로, 다음 관문은 고용', { events: [cpi], results: {} }) ?? '', /아직/);
  assert.equal(weekLineIssue('미국 물가 앞두고 긴장, 관문은 23일', { events: [cpi], results: {} }), null);
});

test('제목이 일정을 말하는지, 다시 볼 차례, AI 답 받기와 줄 글', () => {
  assert.ok(namesEvent('제논 등 코스닥 상장, 새내기주 시험대', IPO.title));
  assert.ok(!namesEvent('30일 한국 산업활동', IPO.title));
  assert.ok(reviewDue({ at: '', ms: 1, notes: [], error: '시간 초과', tries: 1 }));
  assert.ok(!reviewDue({ at: '', ms: 1, notes: [], error: '시간 초과', tries: 3 }));
  assert.ok(!reviewDue({ at: '', ms: 1, notes: [] }));
  assert.ok(!reviewDue(undefined));
  assert.equal(aiIssues({ problems: [{ key: 'meaning (그래서 달라지는 것)', kind: 'logic', problem: '비약', sure: true }] }, [{ key: 'meaning', label: '', text: '가' }])[0]!.key, 'meaning');
  assert.deepEqual(aiIssues('이상한 답', [{ key: 'headline', label: '', text: '가' }]), []);
  const text = outlookReviewPrompt({ source: '자료', part: { cells: [{ key: 'headline', label: '맨 위 큰 제목', text: '제목' }], hints: [{ key: 'headline', kind: 'time', problem: '요일' }] }, facts: ['한 주 등락'] });
  assert.match(text, /\[서버가 확인한 값\]\n한 주 등락/);
  assert.match(text, /\[규칙 검사가 의심한 곳\]\n- headline: 요일/);
  assert.match(text, /headline \| 맨 위 큰 제목 \| 제목/);
});

test('월 지표의 달: 발표하는 달이 아니라 지표의 달로 맞춘다', () => {
  const events = [
    { title: '한국 수출입 동향, 반도체 독주 이어질까', last: [{ value: '100.2% 증가', basis: '전년 대비', period: '11월' }] },
    { title: '한국 소비자물가, 2.7% 웃돌면 대출 부담', last: [{ value: '2.7%', basis: '전년 대비', period: '11월' }] },
    { title: '미국 FOMC 의사록, 더 올리자는 말 많으면 부담', last: [{ value: '지금 금리 4.00~4.25%' }] },
  ];
  const f = (t: string) => fixDataMonth(t, events);
  assert.equal(f('1월 수출 증가율 100.2%, 반도체주 기대에 쏠린 시선'), '12월 수출 증가율, 반도체주 기대에 쏠린 시선');
  assert.equal(f('1월 수출 100.2% 넘으면 반도체 기대'), '12월 수출 100.2% 넘으면 반도체 기대');
  assert.equal(f('1월 수출, 반도체주 되살릴까'), '12월 수출, 반도체주 되살릴까');
  assert.equal(f('1월 소비자물가 2.7% 웃돌면 부담'), '12월 소비자물가 2.7% 웃돌면 부담');
  assert.equal(f('12월 수출 100.2%, 반도체 숨통'), '12월 수출, 반도체 숨통');
  assert.equal(f('11월 수출 증가율 100.2%, 12월 수출은 반도체 기대'), '11월 수출 증가율 100.2%, 12월 수출은 반도체 기대');
  assert.equal(f('한국 1월 수출, 100.2% 증가 재현할까'), '한국 12월 수출, 100.2% 증가 재현할까');
  for (const t of ['한국 12월 수출, 100.2% 증가 재현할까', '11월 수출 100.2% 증가 뒤, 반도체 독주 이어질까', '12월 수출, 11월 100.2% 증가 뒤 반도체 기대', '11월 두 배 뛴 수출, 반도체 독주 이어질까', '1월 1일 수출 발표, 새해 첫 장에 반영', '12월 소비자물가, 2.7% 웃돌까']) assert.equal(f(t), t);
});

test('갈래 말투: 반대쪽 말이 섞이면 신호를 뒤집지 않는다', () => {
  assert.equal(outlookTone('금리 민감한 증권주에 숨통이 트일 여지. 은행주는 이자 이익 기대 약화가 상쇄 요인.'), 'mixed');
  assert.equal(outlookTone('석 달 새 밀린 건설주부터 반등할 여지. 다음 결정까지는 제한적.'), null);
  assert.equal(outlookTone('건설주에 금리 부담 확대. 지수 전체로 번질 가능성.'), 'bad');
});

test('금리 방향: 일정·딥리서치·결과 글이 공식 최근 방향과 반대면 AI가 넘겨도 바꾸거나 뺀다', async () => {
  const rates = { us: 'up', kr: 'up' } as const;
  const turned = (then: string) => outlook({ events: [{ ...GDP, paths: [{ ...GDP.paths![0]!, then, mark: undefined }, GDP.paths![1]!] }, IPO] });
  const o = turned('근원 PCE가 월간 0.2% 전망을 웃도는 물가 확인. 금리 인하 시점이 늦춰질 가능성.');
  const ctx = { source: SOURCE, markets: MARKETS, rates };
  const found = outlookIssues(o, ctx as never).filter((i) => /기준금리는/.test(i.problem));
  assert.deepEqual(found.map((i) => i.key), ['e1.p1.then']);
  assert.match(found[0]!.fix ?? '', /금리 부담이 이어질 가능성/);
  // 공식 방향을 모르고 자료에도 없으면 짚지 않는다
  assert.equal(outlookIssues(o, { ...ctx, rates: undefined } as never).filter((i) => /기준금리는/.test(i.problem)).length, 0);
  const done = await reviewOutlookWith(o, ctx as never, async () => ({ problems: [] }));
  assert.match(done.value.events[0]!.paths![0]!.then, /금리 부담이 이어질 가능성/);
  assert.ok(done.notes.some((n) => n.key === 'e1.p1.then' && n.action === 'fixed'));
});

test('업종 등락 숫자가 그 업종의 값이 아니면 짚는다', () => {
  const sectors = { asOf: '2026-12-18', list: [{ name: '코스피', m1: 11.2, m3: -24.2 }, { name: '건설', m1: 22.7, m3: -10.7 }, { name: '반도체', m1: 10.3, m3: -34.9 }] };
  const paths = GDP.paths!.map((p, i) => (i ? { ...p, then: '석 달 새 24% 내린 건설주에 되돌림 여지. 다음 발표까지 제한적일 가능성.' } : p));
  const found = outlookIssues(outlook({ sectors, events: [{ ...GDP, paths }, IPO] }), { source: `${SOURCE} 건설 24%` }).filter((x) => /업종 등락/.test(x.problem));
  assert.deepEqual(found.map((x) => x.key), ['e1.p2.then']);
  const right = paths.map((p, i) => (i ? { ...p, then: '석 달 새 35% 내린 반도체주에 되돌림 여지. 다음 발표까지 제한적일 가능성.' } : p));
  assert.equal(outlookIssues(outlook({ sectors, events: [{ ...GDP, paths: right }, IPO] }), { source: `${SOURCE} 반도체 35%` }).some((x) => /업종 등락/.test(x.problem)), false);
});

// 2026-12-27 연습: '한 달 새 23% 오른 만큼 새 악재가 이미 반영돼 충격은 제한될 수 있습니다'
test('이미 반영된 소식이 오르내림과 거꾸로면 짚는다', () => {
  const of = (then: string, line?: string) => pathIssues([{ when: '2.8%보다 높으면', then, ...(line ? { line } : {}) }], (k, part) => `${k}.${part}`).map((x) => x.key);
  assert.deepEqual(of('건설주가 먼저 눌릴 수 있습니다.', '건설주가 먼저 눌릴 수 있습니다. 한 달 새 23% 오른 만큼 새 악재가 이미 반영돼 충격은 제한될 수 있습니다.'), ['0.line']);
  assert.deepEqual(of('반도체가 석 달 새 크게 빠진 만큼 호재가 이미 반영돼 반응이 작을 수 있습니다.'), ['0.then']);
  for (const ok of ['석 달 새 크게 빠진 만큼 나쁜 소식이 상당 부분 반영됐을 여지도 있습니다.', '한 달 새 많이 오른 만큼 호재가 이미 반영됐을 가능성이 있어 차익 매물이 나오기 쉽습니다.', '한 달 새 오른 종목에는 이미 기대가 반영돼 차익 매물이 나올 수 있습니다.']) assert.deepEqual(of(ok), [], ok);
});

test('해가 자료와 다른 것에 붙으면 고치고, 한 번에 두 줄을 같은 글로 고치지 않는다(2026-12-27)', async () => {
  const src = `${SOURCE}\n한국은행은 2029년 경제전망을 앞당겨 2027년 8월에 공개한다.`;
  const said = '한국은행이 2027년 경제전망을 앞당겨 공개하면 금리 경로를 미리 볼 수 있습니다.';
  const o = outlook({ events: [{ ...GDP, teaser: said }, IPO] });
  const found = outlookIssues(o, { source: src }).filter((i) => /해가 자료와/.test(i.problem));
  assert.deepEqual(found.map((i) => i.key), ['e1.teaser']);
  const done = await reviewOutlookWith(o, { source: src }, async () => null);
  assert.match(done.value.events[0]!.teaser, /2029년 경제전망/);
  // 딥리서치와 결과도 같은 규칙을 거친다
  const deep = { ...DEEP, expect: undefined, expectPrev: undefined, summary: [DEEP.summary[0]!, '한국은행의 2027년 경제전망 공개도 앞당김', DEEP.summary[2]!] };
  assert.deepEqual(deepIssues(deep, { source: src, event: GDP }).filter((i) => /해가 자료와/.test(i.problem)).map((i) => i.key), ['s2']);
  assert.deepEqual(resultIssues({ ...RESULT, meaning: said, mark: undefined }, { source: src, event: IPO, scenarios: IPO.paths! }).filter((i) => /해가 자료와/.test(i.problem)).map((i) => i.key), ['meaning']);
  const same = '근원 PCE 월간 0.2% 상승 전망과 연준 추가 인상 관측 대립';
  const twice = await reviewDeepWith({ ...DEEP, expect: undefined, expectPrev: undefined }, { source: src, event: GDP }, answer({ key: 's2', fix: same }, { key: 's3', fix: same }));
  assert.equal(twice.value.summary.filter((s) => s === same).length, 1);
});
