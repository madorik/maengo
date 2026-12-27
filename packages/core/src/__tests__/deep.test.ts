import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEEP_SYSTEM, deepWithSplit, asOfLabel, cleanDeep, cleanDeepScript, cleanScenarios, DEEP_PATHS_SYSTEM, deepPathsPrompt, scriptMinutes, spaceAmounts, cleanKeywords, deepDue, deepPreview, deepPrompt, deepTargets, DEEP_MARKET_NOW, eventWithDeep, numbersIn, numbersOk, sourceNumbers, type DeepArticle } from '../deep';
import { aheadPreview, type Outlook } from '../outlook';

const SOURCE = [
  '2027년도 예산안. 내년 총지출이 올해 추가경정예산보다 67조9000억원, 9.0% 늘어난 820조9000억원이다.',
  '미래대응기금은 162조3000억원이다. 사업비로 45조4000억원, 신규 국채 발행 축소 등에 12조5000억원을 쓰고 104조4000억원은 여유자금으로 운용한다.',
  '국회는 9조3517억원을 깎고 9조2249억원을 늘렸다. 국고채 3년물은 연 3.674%, 기준금리는 3.25%. 2029년부터 추가세수가 없다. 12월 2일(수) 시한.',
  '청년미래보금자리론 이차보전 1조7400억원, 지난달 조달금리 4.07%. 반복 지출 21조1973억원(46.7%).',
].join('\n');

test('숫자 읽기: 조·억·만 금액은 값으로, 나머지는 그대로', () => {
  assert.deepEqual(numbersIn('162조 3천억 원').amounts, [162.3e12]);
  assert.deepEqual(numbersIn('162조3000억원').amounts, [162.3e12]);
  assert.deepEqual(numbersIn('9조 3,517억 원을 깎고').amounts, [9.3517e12]);
  assert.deepEqual(numbersIn('820.9조 원').amounts, [820.9e12]);
  assert.deepEqual(numbersIn('1천억 원, 3천만 원').amounts, [1e11, 3e7]);
  assert.deepEqual(numbersIn('1,520조 원').amounts, [1.52e15]);
  assert.deepEqual(numbersIn('연 3.674%, 2029년, 12월 2일').plains, [3.674, 2029, 12, 2]);
  // '만기'·'5년 만에'의 만은 금액이 아니다
  assert.deepEqual(numbersIn('3만기 상환, 5년 만에').amounts, []);
});

test('숫자 맞추기: 표기를 바꾼 같은 값과 반올림은 통과, 자료에 없는 값은 막는다', () => {
  const idx = sourceNumbers(SOURCE);
  assert.ok(numbersOk('총지출은 820.9조 원이에요', idx));
  assert.ok(numbersOk('162조 원 규모 기금', idx)); // 162.3조를 162조로
  assert.ok(numbersOk('9.35조 원을 깎았어요', idx));
  assert.ok(numbersOk('104조 4천억 원은 여유자금', idx));
  assert.ok(numbersOk('3년물 연 3.674%, 기준금리 3.25%', idx));
  assert.ok(numbersOk('12월 2일(수) 처리 시한', idx));
  assert.ok(!numbersOk('금리 차 0.22%p', idx)); // 계산해서 만든 숫자
  assert.ok(!numbersOk('국가채무 106조 원', idx)); // 자료에 없는 금액(104.4조와 1.5% 차이)
  assert.ok(!numbersOk('2030년부터', idx));
  // 반올림은 듣는 원고(rounded)에서만 받는다
  assert.ok(!numbersOk('연 3.7%', idx));
  assert.ok(numbersOk('연 3.7%', idx, { rounded: true }));
  assert.ok(numbersOk('약 4%', idx, { rounded: true })); // 3.674 → 4(8.9% 차이)
  assert.ok(!numbersOk('2030년부터', idx, { rounded: true }));
  assert.ok(!numbersOk('국가채무 106조 원', idx, { rounded: true }));
});

const articles: DeepArticle[] = [
  { ref: 'A1', outlet: '연합뉴스', title: '예결위, 시한 내 예산안 합의 불발', url: 'https://example.com/1', date: '2026-11-30', text: SOURCE },
  { ref: 'A2', outlet: '뉴시스', title: '미래기금 103조 쌓고 국채로 100조 빌린다', url: 'https://example.com/2', date: '2026-11-01', text: '' },
];

const good = {
  summary: [
    '12월 2일(수)은 820.9조 원 규모 2027년도 예산안의 법정 처리 시한이에요.',
    '최대 쟁점은 162.3조 원 미래대응기금이고, 이 가운데 104.4조 원을 여유자금으로 쌓는 구조를 두고 맞서요.',
    '예결위가 합의하지 못해 원내대표 담판으로 넘어갔어요.',
  ],
  figures: [
    { label: '총지출', value: '820.9조 원', note: '추경보다 67.9조 원 많아요' },
    { label: '미래대응기금', value: '162.3조 원', note: '' },
    { label: '금리 차', value: '0.22%p', note: '계산한 숫자' },
  ],
  issues: [
    { title: '국채 상환 규모', sides: [{ who: '야당', says: '여유자금 104.4조 원을 국채 상환에 먼저 써야 한다고 해요.' }, { who: '여당', says: '지금은 적극적으로 투자할 때라는 입장이에요.' }] },
    { title: '한쪽만 남는 쟁점', sides: [{ who: '정부', says: '근거 없는 106조 원 숫자를 든 주장이에요.' }, { who: '여당', says: '지금은 적극적으로 투자할 때라는 입장이에요.' }] },
  ],
  history: '지난해에도 예결위에서 합의하지 못했지만 12월 2일 처리했고, 9조3517억 원을 깎았어요.',
  scenarios: [
    { when: '합의로 처리되면', then: '기금의 틀은 남고 운용 규칙이 좁아질 가능성이 커요. 국채 상환 쪽으로 기울면 국고채 공급이 줄 여지가 있어요.', signal: 'green' },
    { when: '처리가 미뤄지면', then: '사업 집행 일정이 늦춰질 수 있어요. 코스피는 반드시 내릴 거예요.', signal: 'red' },
    { when: '단독 처리되면', then: '집행 일정은 예정대로 가지만 기금 운용 논란은 이어질 가능성이 커요. 지금 사세요.', signal: 'yellow' },
  ],
  checks: [
    { what: '미래대응기금 최종 규모', now: '162.3조 원', why: '기금이 남는지, 얼마나 줄어드는지가 갈려요.' },
    { what: '여유자금 적립액', now: '104.4조 원', why: '쌓을지 갚을지 논쟁의 결론이에요.' },
  ],
  refs: ['A1', 'A9'],
};

// 2026-12-27 '요약은 개조식으로 해도돼': 설명 글은 원고 말투, 세 줄 요약만 짧게 끊는다
test('딥리서치 세 줄 요약은 개조식으로 저장한다(합쇼체로 와도 끝만 바꾼다)', () => {
  const summary = ['12월 2일은 820.9조 원 규모 2027년도 예산안의 법정 처리 시한입니다.', '예결위가 합의하지 못해 원내대표 담판으로 넘어갔습니다.', '12월 2일 국회 본회의, 820.9조 원 규모 예산안 표결'];
  const d = cleanDeep({ ...good, summary }, { source: SOURCE, articles, model: 'm', asOf: 'x' })!;
  assert.equal(d.summary.length, 3);
  assert.ok(d.summary.every((x) => !/(?:니다|요)\.?$/.test(x)), d.summary.join(' / '));
  assert.equal(d.summary[2], summary[2]);
  assert.match(DEEP_SYSTEM, /summary: 꼭 3줄[^\n]*개조식/);
});

test('딥리서치 다듬기: 자료에 없는 숫자·권유·오르내림 단정은 줄째 버린다', () => {
  const d = cleanDeep(good, { source: SOURCE, articles, model: 'm', asOf: '2026-12-01T12:00:00Z' })!;
  assert.ok(d);
  assert.equal(d.summary.length, 3);
  assert.deepEqual(d.figures.map((f) => f.label), ['총지출', '미래대응기금']); // 0.22%p는 버림
  assert.deepEqual(d.issues.map((i) => i.title), ['국채 상환 규모']); // 106조 줄이 빠져 한쪽만 남은 쟁점은 버림
  assert.equal(d.scenarios.length, 0); // 남은 갈래가 하나라 시나리오 칸을 비움(오르내림 단정·권유 갈래를 버림)
  assert.equal(d.history.length > 0, true);
  assert.equal(d.checks.length, 2);
  assert.deepEqual(d.sources.map((s) => s.outlet), ['연합뉴스']); // 모르는 번호(A9)는 무시
  assert.equal(d.newsUntil, '2026-11-30');
});

test('딥리서치 다듬기: 요약이 둘 넘게 안 남거나 숫자·시나리오가 모두 비면 실패', () => {
  assert.equal(cleanDeep({ ...good, summary: ['짧음', '자료에 없는 2030년 이야기를 길게 쓴 요약 문장이에요 정말로요.'] }, { source: SOURCE, articles, model: 'm', asOf: 'x' }), null);
  assert.equal(cleanDeep({ ...good, figures: [], scenarios: [] }, { source: SOURCE, articles, model: 'm', asOf: 'x' }), null);
  assert.equal(cleanDeep(null, { source: SOURCE, articles, model: 'm', asOf: 'x' }), null);
});

test('딥리서치 다듬기: 받은 자료 번호가 글에 새면 버린다', () => {
  const d = cleanDeep({ ...good, summary: [...good.summary.slice(0, 2), 'A1에 따르면 예결위가 합의하지 못했어요.'] }, { source: SOURCE, articles, model: 'm', asOf: 'x' })!;
  assert.equal(d.summary.length, 2);
});

test('Free 딥리서치: 요약·숫자·기사만, 나머지는 칸 이름과 개수', () => {
  const d = cleanDeep(good, { source: SOURCE, articles, model: 'm', asOf: '2026-12-01T12:00:00Z' })!;
  const p = deepPreview(d);
  assert.deepEqual(Object.keys(p).sort(), ['asOf', 'figures', 'locked', 'newsUntil', 'sources', 'summary']);
  assert.deepEqual(p.locked, [
    { label: '쟁점과 양쪽 입장', count: 1 },
    { label: '지난 기록', count: 1 },
    { label: '결과 때 확인할 숫자', count: 2 },
  ]);
  assert.ok(!JSON.stringify(p).includes('적극적으로 투자할 때'));
});

test('검색어: 띄어 쓴 말은 가장 긴 낱말로, 넓은 말·숫자·기호는 빼고 5개까지', () => {
  assert.deepEqual(cleanKeywords({ keywords: ['예산안', '경제', "미래대응기금'", '50%', '예산안', '미국 고용보고서', '코스피 5000선', '예결위', '소소위', '본회의'] }), [
    '예산안', '미래대응기금', '고용보고서', '예결위', '소소위', // '코스피 5000선'은 긴 낱말이 숫자라 뺀다
  ]);
});

test('언제 만드나: 앞 3개 중 지나지 않은 일정, 없으면 만들고 전날 21시 뒤엔 다시', () => {
  const ev = [{ date: '2026-12-02' }, { date: '2026-11-30' }, { date: '2026-12-04' }, { date: '2026-12-03' }];
  assert.deepEqual(deepTargets(ev, '2026-12-01'), [0, 2]);
  const e = { date: '2026-12-02' };
  assert.equal(deepDue(e, undefined, '2026-12-01', 6, '2026-12-02'), true);
  const monday = { asOf: '2026-11-29T20:30:00Z' }; // 11-30 05:30 KST
  assert.equal(deepDue(e, monday, '2026-12-01', 20, '2026-12-02'), false); // 아직 저녁 전
  assert.equal(deepDue(e, monday, '2026-12-01', 21, '2026-12-02'), true); // 전날 21시 뒤
  const evening = { asOf: '2026-12-01T12:05:00Z' }; // 12-01 21:05 KST
  assert.equal(deepDue(e, evening, '2026-12-01', 22, '2026-12-02'), false); // 이미 다시 만듦
  assert.equal(deepDue({ date: '2026-12-04' }, monday, '2026-12-01', 22, '2026-12-02'), false); // 모레 일정
});

test('자료 글과 기준 시각', () => {
  assert.equal(asOfLabel('2026-12-01T12:05:00Z'), '12월 1일 오후 9시');
  assert.equal(asOfLabel('2026-11-29T20:30:00Z'), '11월 30일 오전 5시');
  assert.equal(asOfLabel('2026-12-01T03:00:00Z'), '12월 1일 낮 12시');
  assert.equal(spaceAmounts('총지출은 820조9000억원, 기금 162.3조원, 지수 4,915.68, 2027년'), '총지출은 820조 9,000억 원, 기금 162.3조 원, 지수 4,915.68, 2027년');
  const p = deepPrompt({ date: '2026-12-02', title: '예산안 처리 시한', teaser: '맛보기' }, articles, ['kospi 4,915.68'], '2026-12-01T12:05:00Z');
  assert.match(p, /\[지금\] 12월 1일 오후 9시/);
  assert.match(p, /A1 연합뉴스 · 11월 30일\(월\) · 예결위/);
  assert.match(p, /\[시장\] 앞 주 마지막 거래일 → 지난주 마지막 거래일/);
  // 다시 만들 때는 지난주 마감 → 가장 최근(2026-12-04 품질 점검)
  const now = deepPrompt({ date: '2026-12-04', title: '고용', teaser: '맛보기' }, articles, ['- kospi 코스피: 4,915.68 → 5,518.27 (▲ 12.3%)'], '2026-12-03T12:10:00Z', DEEP_MARKET_NOW);
  assert.match(now, /\[시장\] 지난주 마지막 거래일 → 가장 최근 거래일\(오른쪽이 지금 값\)\n- kospi 코스피: 4,915.68 → 5,518.27/);
});

test('매체마다 다른 예상치는 범위로 써도 숫자 검사를 지난다', () => {
  const src = sourceNumbers('11월 비농업 신규고용이 9만3000명 증가 … 일자리 증가폭을 8만8000개로 둔화');
  assert.ok(numbersOk('시장 예상은 8만8,000~9만3,000명 증가예요', src));
  assert.ok(!numbersOk('시장 예상은 8만~9만5,000명 증가예요', src));
});

test('딥리서치를 만들면 일정 갈래를 딥리서치 시나리오로 맞춘다', () => {
  const e = { date: '2026-12-04', title: '고용', teaser: '맛보기', detail: '예상보다 강하면 금리 인하 기대가 줄어요.', paths: [{ when: '예상보다 강하면', then: '금리 인하 기대가 줄어요.' }, { when: '예상보다 약하면', then: '인하 기대가 커져요.' }], tags: [], ids: [], source: 'calendar' as const };
  const scenarios = [
    { when: '고용이 예상 웃돌면', then: '추가 긴축 경계가 커질 수 있어요.', signal: 'red' as const },
    { when: '예상에 부합하면', then: '지금 흐름이 이어질 수 있어요.', signal: 'neutral' as const },
    { when: '고용이 예상 밑돌면', then: '긴축 부담이 줄어들 수 있어요.', signal: 'green' as const },
  ];
  const next = eventWithDeep(e, { scenarios });
  assert.deepEqual(next.paths, scenarios);
  assert.equal(next.detail, '고용이 예상 웃돌면 추가 긴축 경계가 커질 수 있어요. 예상에 부합하면 지금 흐름이 이어질 수 있어요. 고용이 예상 밑돌면 긴축 부담이 줄어들 수 있어요.');
  assert.equal(next.title, '고용');
  // 시나리오가 하나뿐이면 그대로
  assert.equal(eventWithDeep(e, { scenarios: scenarios.slice(0, 1) }), e);
});

test('Free 미리 보기: 딥리서치가 있는 일정엔 차례 번호를 붙인다', () => {
  const o = {
    v: 1, start: '2026-11-30', headline: '이번 주 한 줄이에요 길게', recap: [], items: {}, model: 'm',
    events: [
      { date: '2026-12-04', title: '고용', teaser: '맛보기 글', detail: '', tags: [], ids: [], source: 'calendar' },
      { date: '2026-12-02', title: '예산안', teaser: '맛보기 글', detail: '', tags: [], ids: [], source: 'news' },
    ],
    deep: { 1: cleanDeep(good, { source: SOURCE, articles, model: 'm', asOf: 'x' })! },
  } as unknown as Outlook;
  const p = aheadPreview(o);
  assert.equal(p.start, '2026-11-30');
  assert.deepEqual(p.events.map((e) => [e.title, e.deep]), [['예산안', 1], ['고용', undefined]]);
});

test('음성 대본 다듬기: 기호·자료에 없는 숫자가 든 문단은 버리고, 네 문단 넘게 남아야 쓴다', () => {
  const p = (t: string) => `${t} 이 문단은 듣기 좋게 길이를 맞춘 문장이에요. 출근길에 귀로만 들어도 따라올 수 있게 차분하게 풀어 줘요. 한 번 더 이어서 설명하면 흐름이 잡혀요.`;
  const ok = [p('이번 주 딥리서치, 수요일 예산안 처리 시한이에요.'), p('정부안 총액은 820조 9천억 원이에요.'), p('미래대응기금은 162조 3천억 원 규모예요.'), p('결과가 나오면 맹고가 바로 알려 드릴게요.'), p('여야 입장이 엇갈려요.')];
  const got = cleanDeepScript({ paragraphs: [...ok, p('금리 차는 (0.22%p)예요.'), p('국가채무가 999조 원 늘어요.')] }, SOURCE)!;
  assert.equal(got.length, 5); // 괄호 문단·자료에 없는 숫자 문단을 버림
  assert.equal(cleanDeepScript({ paragraphs: ok.slice(0, 3) }, SOURCE), null); // 세 문단뿐
  assert.equal(cleanDeepScript({}, SOURCE), null);
  assert.equal(scriptMinutes(got), 1);
  assert.equal(scriptMinutes(['가'.repeat(957)]), 2); // 시험 합성 2분 3초
  assert.equal(scriptMinutes(['가'.repeat(1400)]), 3);
});

test('딥리서치 형광펜: 쟁점은 어느 한 입장 글 안의 구절만, 시나리오는 그 글 안의 구절만(2026-12-07)', () => {
  const marked = {
    ...good,
    issues: [
      { ...good.issues[0]!, mark: '국채 상환에 먼저 써야 한다고 해요' }, // 야당 글 안
      { title: '집행 속도', sides: [{ who: '정부', says: '사업 집행이 늦어지면 예산 효과가 줄어든다고 해요.' }, { who: '야당', says: '기금 운용 규칙을 먼저 정해야 한다는 입장이에요.' }], mark: '어느 쪽 글에도 없는 구절이에요' },
    ],
    scenarios: [
      { ...good.scenarios[0]!, mark: '운용 규칙이 좁아질 가능성이 커요.' },
      { when: '처리가 미뤄지면', then: '사업 집행 일정이 늦춰질 수 있어요. 기금 논쟁이 해를 넘길 가능성이 커요.', signal: 'red', mark: '집행 일정이 늦춰질 수 있어요' },
      { when: '단독 처리되면', then: '집행 일정은 예정대로 가지만 기금 운용 논란은 이어질 가능성이 커요.', signal: 'yellow', mark: '' },
    ],
  };
  const d = cleanDeep(marked, { source: SOURCE, articles, model: 'm', asOf: 'x' })!;
  // 글을 합쇼체로 바꾸면 구절도 같이(2026-12-27)
  assert.equal(d.issues[0]!.mark, '국채 상환에 먼저 써야 한다고 합니다');
  assert.equal(d.issues[1]!.mark, undefined); // 글에 없는 구절은 버린다
  assert.deepEqual(d.scenarios.map((s) => s.mark), ['운용 규칙이 좁아질 가능성이 큽니다', '집행 일정이 늦춰질 수 있습니다', undefined]); // 끝 마침표는 뗀다
});

test('딥리서치: 일정의 기준 숫자를 갈래 조건으로 쓰고, 찾은 시장 예상이 있으면 예상이 기준(2026-12-27)', () => {
  const e = { date: '2026-12-31', title: '한국 소비자물가, 생활비 부담', teaser: 't', detail: 'd', tags: [], ids: [], source: 'calendar' as const, last: [{ value: '2.7%', basis: '전년 대비', period: '11월' }], split: ['2.7%보다 높으면', '2.7%보다 낮으면'] as [string, string] };
  const p = deepPrompt(e, articles, [], '2026-12-28T12:00:00Z');
  assert.match(p, /직전 값\(통계 원자료\): 11월 2\.7%\(전년 대비\)/);
  assert.match(p, /\[갈래 조건\] '2\.7%보다 높으면' \/ '2\.7%보다 낮으면'/);
  const d = { ...cleanDeep(good, { source: SOURCE, articles, model: 'm', asOf: 'x' })!, scenarios: [{ when: '높으면', then: '시장금리 부담 확대' }, { when: '낮으면', then: '대출 이자 부담 완화' }] };
  assert.deepEqual(deepWithSplit(e, d).scenarios.slice(0, 2).map((s) => s.when), e.split);
  const found = deepWithSplit(e, { ...d, expect: '전년 대비 2.6% 상승' });
  assert.equal(found.scenarios[0]!.when, '예상 2.6%보다 높으면');
  // 일정 화면의 갈래와 기억하는 조건도 같이 바뀐다
  const next = eventWithDeep(e, found);
  assert.deepEqual(next.split, ['예상 2.6%보다 높으면', '예상 2.6%보다 낮으면']);
  assert.equal(next.paths![0]!.when, '예상 2.6%보다 높으면');
  assert.deepEqual(next.last, e.last);
  // 코드가 정한 조건이 없으면 그대로
  assert.equal(deepWithSplit({ ...e, split: undefined }, d), d);
});

test('딥리서치: then을 비우고 line만 쓴 갈래는 line으로 살린다(2026-12-27 의사록)', () => {
  const line = '반도체는 금리 부담에 먼저 눌릴 여지. 이어질 고용 발표까지 반응은 하루에 그칠 가능성';
  const scenarios = [{ when: '더 올리자는 뜻이 강하면', then: '', line, signal: 'yellow', mark: '' }, { when: '멈추자는 뜻이 강하면', then: '', line: '반도체는 금리 부담이 줄어 먼저 숨을 돌릴 여지. 대체로 올랐던 기록상 하루 반등에 그치지 않을 가능성', signal: 'green', mark: '' }, { when: '비슷하면', then: '', line: '짧은 글', signal: 'neutral', mark: '' }];
  const d = cleanDeep({ ...good, scenarios }, { source: SOURCE, articles, model: 'm', asOf: '2026-12-01T12:00:00Z' })!;
  assert.deepEqual(d.scenarios, [
    { when: '더 올리자는 뜻이 강하면', then: '반도체는 금리 부담에 먼저 눌릴 여지가 있습니다. 이어질 고용 발표까지 반응은 하루에 그칠 가능성이 있습니다.', signal: 'yellow' },
    { when: '멈추자는 뜻이 강하면', then: '반도체는 금리 부담이 줄어 먼저 숨을 돌릴 여지가 있습니다. 대체로 올랐던 만큼 하루 반등에 그치지 않을 가능성이 있습니다.', signal: 'green' },
  ]);
});

test("딥리서치: 빈 '결과에 따라'만 다시 쓸 때 줄 글과 받는 자(2026-12-27)", () => {
  // 갈래 규칙은 처음 쓸 때와 같은 줄을 그대로 쓴다
  assert.match(DEEP_PATHS_SYSTEM, /- scenarios: 결과에 따른 갈래/);
  assert.match(DEEP_PATHS_SYSTEM, /- signal: green/);
  assert.doesNotMatch(DEEP_PATHS_SYSTEM, /- checks:|- figures:/);
  const p = deepPathsPrompt('자료 글', { summary: ['한 줄', '두 줄'] }, ['조건과 결과가 반대']);
  assert.match(p, /^자료 글\n\n\[이미 쓴 요약\]\n한 줄\n두 줄\n\n\[지난 갈래에서 틀린 곳\]\n- 조건과 결과가 반대$/);
  const then = '금리 부담 우려가 커져 건설·증권의 부담 확대 가능성. 한은 결정까지 반응은 제한.';
  const two = [{ when: '높으면', then, line: '', signal: 'red', mark: '부담 확대 가능성' }, { when: '낮으면', then: `${then} 완화`, line: '', signal: 'green', mark: '' }];
  assert.equal(cleanScenarios(two, () => true).length, 2);
  assert.equal(cleanScenarios(two, () => true)[0]!.mark, '부담 확대 가능성');
  // 하나만 남거나 답이 이상하면 비운다
  assert.deepEqual(cleanScenarios(two.slice(0, 1), () => true), []);
  assert.deepEqual(cleanScenarios(undefined, () => true), []);
});
