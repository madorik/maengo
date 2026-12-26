import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefingScriptSystem } from '../briefing-script';
import { cleanDeep, eventWithDeep, type DeepArticle } from '../deep';
import { cleanCall, cleanExpect, cleanPrev, combinedEvent, expectLine, expectNote, isExpectFigure, shownExpect, shownPrev } from '../expect';
import { aheadPreview, cleanOutlook, type Outlook, type OutlookCandidate } from '../outlook';
import { cleanResult, cleanWatchResult, resultPrompt, resultPushBody, resultPushTitle, type ResultArticle } from '../result';

// 결과에 '예상보다' 한마디(2026-12-09 사용자 ① '시장 예상은 2.8%로 동결이에요' ② 가 ③ 나 ④ 나 ⑤ 가)

const any = () => true;

test('시장 예상 값: 값만 2~18자, 문장·이름·자료에 없는 숫자는 버린다', () => {
  assert.equal(cleanExpect(' 2.8%로  동결 ', any), '2.8%로 동결');
  assert.equal(cleanExpect('동결', any), '동결');
  assert.equal(cleanExpect('8만 8,000~9만 3,000명', any), '8만 8,000~9만 3,000명');
  assert.equal(cleanExpect('8만6천 명', any), '8만 6천 명'); // 만·억·조 뒤는 띄운다
  assert.equal(cleanExpect('', any), undefined);
  assert.equal(cleanExpect('시장 예상 2.8%', any), undefined); // 이름을 붙였다
  assert.equal(cleanExpect('동결 전망', any), undefined);
  assert.equal(cleanExpect('동결로 봐요', any), undefined); // 문장
  assert.equal(cleanExpect('동결?', any), undefined);
  assert.equal(cleanExpect('−0.02%, +0.23%', any), undefined); // 값 여럿(12-09 미국 CPI 시험)
  assert.equal(cleanExpect('2.8%·3.0%', any), undefined);
  assert.equal(cleanExpect('아주 길게 늘여 쓴 시장 예상 값 설명이에요', any), undefined);
  assert.equal(cleanExpect('2.8%', () => false), undefined); // 자료에 없는 숫자
  assert.equal(cleanExpect(3, any), undefined);
});

test("시장 예상 한 줄: 개조식(2026-12-19 사용자 '원고랑 권유 정도만 해요체이면 되지않나')", () => {
  assert.equal(expectLine('2.8%로 동결'), '시장 예상 2.8%로 동결');
  assert.equal(expectLine('5만 명'), '시장 예상 5만 명');
  assert.equal(expectLine('동결'), '시장 예상 동결');
  // 직전 값(2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘')
  assert.equal(expectLine('전년 대비 2.8% 상승', '2.7%'), '시장 예상 전년 대비 2.8% 상승 · 직전 2.7%');
  assert.equal(expectLine('0.25%p 인상', '3.75~4.00%'), '시장 예상 0.25%p 인상 · 직전 3.75~4.00%');
  assert.equal(expectNote('5만 명', '11만 9,000명'), '시장 예상 5만 명, 직전 11만 9,000명');
  assert.equal(expectNote('동결'), '시장 예상 동결');
});

test('직전 값: 숫자가 든 1~16자 값 하나, 자료에 없는 숫자·문장·이름은 버린다', () => {
  assert.equal(cleanPrev(' 2.7% ', any), '2.7%');
  assert.equal(cleanPrev('11만9,000명', any), '11만 9,000명');
  assert.equal(cleanPrev('전월 대비 0.1% 하락', any), '전월 대비 0.1% 하락');
  assert.equal(cleanPrev('', any), undefined);
  assert.equal(cleanPrev('동결', any), undefined); // 숫자가 없다
  assert.equal(cleanPrev('직전 2.7%', any), undefined); // 이름을 붙였다
  assert.equal(cleanPrev('2.7%로 나왔어요', any), undefined);
  assert.equal(cleanPrev('2.7%, 2.6%', any), undefined);
  assert.equal(cleanPrev('2.7%', () => false), undefined);
});

test('보여 줄 직전 값: 결과가 일정과 같은 예상으로 견줬으면 일정 것, 기사에서 따로 찾은 예상이면 결과 것', () => {
  const e = { expect: '2.8%', expectPrev: '2.7%' };
  assert.equal(shownPrev(e), '2.7%');
  assert.equal(shownPrev(e, { expected: '2.8%' }), '2.7%');
  assert.equal(shownPrev(e, { expected: '2.9%', expectedPrev: '2.6%' }), '2.6%');
  assert.equal(shownPrev(e, { expected: '2.9%' }), undefined); // 다른 예상 옆에 일정의 직전 값을 두지 않는다
  assert.equal(shownPrev({}, { expected: '하락', expectedPrev: '전월 대비 0.1% 상승' }), '전월 대비 0.1% 상승');
});

test("결과 한마디: '예상대로·예상보다 높게(많이)·낮게(적게)·예상과 달리'로 시작하고, 그 말이 결과 한 줄에도 있을 때만", () => {
  const headline = '미국 11월 소비자물가가 2.9% 올라 예상보다 높게 나왔어요';
  assert.equal(cleanCall('예상보다 높게 나왔어요.', headline), '예상보다 높게 나왔어요');
  assert.equal(cleanCall('예상대로 동결됐어요', '연준이 예상대로 기준금리를 동결했어요'), '예상대로 동결됐어요');
  assert.equal(cleanCall('예상과 달리 내렸어요', '한국은행이 예상과 달리 기준금리를 내렸어요'), '예상과 달리 내렸어요');
  assert.equal(cleanCall('예상과 달리 줄었어요', '미국 11월 비농업 일자리가 6,000명 줄어 예상보다 낮게 나왔어요'), '예상과 달리 줄었어요'); // 같은 말이 아니어도 된다
  assert.equal(cleanCall('예상대로 동결됐어요', '연준이 기준금리를 동결했어요'), undefined); // 결과 한 줄에 한마디 말이 없다
  // 방향이 엇갈리면 버린다(12-09 검토): 예상대로 ↔ 예상보다, 높게 ↔ 낮게
  assert.equal(cleanCall('예상대로 나왔어요', headline), undefined);
  assert.equal(cleanCall('예상보다 낮게 나왔어요', headline), undefined);
  assert.equal(cleanCall('예상과 달리 올랐어요', headline), '예상과 달리 올랐어요');
  assert.equal(cleanCall('예상보다 높게 나왔어요', '연준이 예상대로 기준금리를 동결했어요'), undefined);
  // 권유·자료에 없는 숫자 검사
  assert.equal(cleanCall('예상보다 높게 나왔어요', headline, () => false), undefined);
  assert.equal(cleanCall('예상을 웃돌았어요', headline), undefined); // 쉬운 말이 아니다
  assert.equal(cleanCall('예상보다 높게', headline), undefined); // 너무 짧다
  assert.equal(cleanCall('예상보다 높게 나왔다', headline), undefined); // 해요체 아님
  assert.equal(cleanCall('', headline), undefined);
});

const articles: ResultArticle[] = [
  { ref: 'N1', outlet: '연합뉴스', title: '美 11월 CPI 2.9% 상승…예상 웃돌아', url: 'https://example.com/1', at: '2026-12-10T13:40:00Z', text: '미국 11월 소비자물가는 1년 전보다 2.9% 올라 시장 예상치 2.8%를 웃돌았다.' },
];
const event = { date: '2026-12-10', title: '미국 소비자물가, 금리 인하 시점을 가를 숫자', expect: '2.8%' };
const deep = { scenarios: [{ when: '예상보다 높으면', then: '금리 인하가 늦어질 수 있어요.' }, { when: '예상보다 낮으면', then: '인하 기대가 커져요.' }], checks: [] };
const AT = '2026-12-10T13:50:00Z';

test('결과 프롬프트: 알림 이름과 시장 예상을 함께 준다', () => {
  const p = resultPrompt(event, deep, articles, AT);
  assert.match(p, /\[알림 이름\] 미국 소비자물가\n/);
  assert.match(p, /\[시장 예상\] 2\.8%\n/);
  // 시장 예상을 모르면 그 줄이 없다
  assert.doesNotMatch(resultPrompt({ date: event.date, title: event.title }, deep, articles, AT), /\[시장 예상\]/);
});

test('결과 다듬기: 시장 예상은 자료의 숫자만, 한마디는 결과 한 줄과 맞을 때만', () => {
  const source = resultPrompt(event, deep, articles, AT);
  const base = { source, articles, scenarios: 2, model: 'm', at: AT };
  const raw = {
    decided: true,
    headline: '미국 11월 소비자물가가 2.9% 올라 예상보다 높게 나왔어요',
    scenario: 'S1',
    meaning: '금리 내리는 건 늦어질 수 있어요. 미리 본 첫 시나리오 쪽이에요.',
    mark: '',
    expected: '2.8%',
    call: '예상보다 높게 나왔어요',
    refs: ['N1'],
  };
  const r = cleanResult(raw, base)!;
  assert.equal(r.expected, '2.8%');
  assert.equal(r.call, '예상보다 높게 나왔어요');
  // 자료에 없는 예상 값은 버리고(결과는 남는다), 결과 한 줄에 한마디 말이 없으면 한마디도 버린다
  const r2 = cleanResult({ ...raw, headline: '미국 11월 소비자물가가 2.9% 올랐어요 지난달보다 높아요', expected: '2.7%' }, base)!;
  assert.equal('expected' in r2, false);
  assert.equal('call' in r2, false);
  // 일정에 시장 예상이 있으면 AI가 기사 값을 적어도 일정 값 그대로(12-09 사용자 'B': 딥리서치 글·예상 줄·종이 한 값으로)
  assert.equal(cleanResult({ ...raw, expected: '2.7%' }, { ...base, expect: '2.8%' })!.expected, '2.8%');
  assert.equal(cleanResult({ ...raw, expected: '' }, { ...base, expect: '2.8%' })!.expected, '2.8%');
  // 직전 값(2026-12-24): 기사에서 따로 찾은 예상일 때만, 숫자는 자료에 있는 것만. 일정에 예상이 있으면 일정의 직전 값을 쓰니 남기지 않는다
  const prevArticles: ResultArticle[] = [{ ...articles[0]!, text: `${articles[0]!.text} 10월에는 2.7% 올랐다.` }];
  const pbase = { ...base, source: resultPrompt(event, deep, prevArticles, AT), articles: prevArticles };
  assert.equal(cleanResult({ ...raw, expectedPrev: '2.7%' }, pbase)!.expectedPrev, '2.7%');
  assert.equal(cleanResult({ ...raw, expectedPrev: '2.6%' }, pbase)!.expectedPrev, undefined);
  assert.equal(cleanResult({ ...raw, expectedPrev: '2.7%' }, { ...pbase, expect: '2.8%' })!.expectedPrev, undefined);
  // 일정의 직전 값은 결과 AI에게 따로 한 줄로
  assert.match(resultPrompt({ ...event, expectPrev: '2.7%' }, deep, articles, AT), /^\[시장 예상\] 2\.8%\n\[직전 값\] 2\.7%$/m);
  // 확인거리 결과엔 한마디가 없다
  const w = cleanWatchResult({ decided: true, headline: raw.headline, expected: '2.8%', call: raw.call, refs: ['N1'] }, { source, articles, model: 'm', at: AT })!;
  assert.equal(w.call, undefined);
  assert.equal(w.expected, undefined);
});

test("알림: 한마디가 있으면 제목에, 본문은 뜻 첫 문장(③ 나). Free 종은 '시장 예상은 …'(④ 나). 2026-12-19부터 알림은 평어", () => {
  assert.equal(resultPushTitle('미국 소비자물가', '예상보다 높게 나왔어요'), '미국 소비자물가, 예상보다 높게 나왔다');
  assert.equal(resultPushTitle('미국 소비자물가'), '미국 소비자물가, 결과 나왔다');
  // 한마디를 평어로 못 바꾸면 한마디 없이
  assert.equal(resultPushTitle('미국 소비자물가', '예상대로 해요'), '미국 소비자물가, 결과 나왔다');
  // 한마디가 붙으면 이름은 14자까지(잠금 화면 한 줄에서 한마디가 잘리지 않게)
  assert.equal(resultPushTitle('경상수지·GDP 발표와 수출 실적 점검', '예상보다 많이 늘었어요'), '경상수지·GDP 발표와…, 예상보다 많이 늘었다');
  assert.equal(resultPushBody({ headline: '미국 11월 소비자물가가 2.9% 올랐어요', meaning: '금리 내리는 건 늦어질 수 있어요. 미리 본 첫 시나리오 쪽이에요.', call: '예상보다 높게 나왔어요' }), '금리 내리는 건 늦어질 수 있다');
  // 형광펜 구절이 있으면 그 문장(달라지는 것)
  assert.equal(
    resultPushBody({ headline: '미국 11월 비농업 일자리가 6,000명 줄었어요', meaning: '신규 고용은 예상과 달리 줄었고 실업률도 낮아졌어요. 금리를 더 올릴 부담이 줄어들 가능성이 커졌어요.', mark: '금리를 더 올릴 부담이 줄어들', call: '예상과 달리 줄었어요' }),
    '금리를 더 올릴 부담이 줄어들 가능성이 커졌다',
  );
  // 한마디가 없으면 예전처럼 결과 한 줄
  assert.equal(resultPushBody({ headline: '미국 11월 소비자물가가 2.9% 올랐어요', meaning: '금리 내리는 건 늦어질 수 있어요.' }), '미국 11월 소비자물가가 2.9% 올랐다');
});

test('이번 주 리포트: 소식에 나온 시장 예상만 일정에 남기고, Free 미리 보기에도 보낸다', () => {
  const candidates: OutlookCandidate[] = [{ ref: 'C1', date: '2026-12-10', text: '미국 11월 소비자물가 발표', source: 'calendar', mentions: 0, ids: [1] }];
  const source = '[지난주 소식]\n[1] 美 11월 CPI 시장 예상치 2.8%…연준 금리 경로 가늠';
  const ev = (expect: string) => ({ ref: 'C1', title: '미국 소비자물가, 금리 인하 시점을 가를 숫자', teaser: '수요일 밤 미국 11월 소비자물가가 나와요. 지난달 물가가 다시 오르며 연준의 금리 경로가 이 숫자에 걸렸어요.', mark: '', paths: [], expect, watch: { label: '', value: '' }, tags: [], ids: [1] });
  const raw = (expect: string) => ({ headline: '수요일 밤 미국 물가가 이번 주의 분기점이에요', events: [ev(expect)], recap: [], economy: { headline: '', notes: [] } });
  assert.equal(cleanOutlook(raw('2.8%'), candidates, [1], [], [], source)!.events[0]!.expect, '2.8%');
  assert.equal(cleanOutlook(raw('3.1%'), candidates, [1], [], [], source)!.events[0]!.expect, undefined); // 소식에 없는 숫자
  // 숫자가 자료의 다른 줄(시장 숫자)에만 있으면 버린다: 그 일정의 근거 소식 줄에 있어야(12-09 검토)
  const withMarket = `[지난주 시장]\n- usdkrw 원·달러: 1,470.5 → 1,452.3\n${source}`;
  assert.equal(cleanOutlook(raw('1,452.3'), candidates, [1], [], [], withMarket)!.events[0]!.expect, undefined);
  // 낱말도 근거 소식 줄에 있어야('동결'은 소식에 없다)
  assert.equal(cleanOutlook(raw('2.8%로 동결'), candidates, [1], [], [], source)!.events[0]!.expect, undefined);
  assert.equal(cleanOutlook(raw(''), candidates, [1], [], [], source)!.events[0]!.expect, undefined);
  const o = { v: 1, start: '2026-12-07', headline: '한 줄', recap: [], items: {}, model: 'm', events: cleanOutlook(raw('2.8%'), candidates, [1], [], [], source)!.events } as unknown as Outlook;
  assert.equal(aheadPreview(o).events[0]!.expect, '2.8%');
  // 직전 값(2026-12-24): 숫자가 근거 소식 줄에 있을 때만, 예상이 없으면 버린다
  const prevSource = '[지난주 소식]\n[1] 美 11월 CPI 시장 예상치 2.8%, 10월 2.7%…연준 금리 경로 가늠';
  const withPrev = (expect: string, expectPrev: string) => ({ ...raw(expect), events: [{ ...ev(expect), expectPrev }] });
  const got = cleanOutlook(withPrev('2.8%', '2.7%'), candidates, [1], [], [], prevSource)!.events[0]!;
  assert.equal(got.expectPrev, '2.7%');
  assert.equal(cleanOutlook(withPrev('2.8%', '2.5%'), candidates, [1], [], [], prevSource)!.events[0]!.expectPrev, undefined); // 소식에 없는 숫자
  assert.equal(cleanOutlook(withPrev('', '2.7%'), candidates, [1], [], [], prevSource)!.events[0]!.expectPrev, undefined); // 예상 없이 직전 값만
  const o2 = { ...o, events: [got] } as Outlook;
  assert.equal(aheadPreview(o2).events[0]!.expectPrev, '2.7%');
});

test('결과 뒤 보여 줄 시장 예상: 결과 AI가 견준 값 먼저, 없으면 일정 값', () => {
  assert.equal(shownExpect({ expect: '2.8%' }, { expected: '2.9%' }), '2.9%');
  assert.equal(shownExpect({ expect: '2.8%' }, {}), '2.8%');
  assert.equal(shownExpect({ expect: '2.8%' }), '2.8%');
  assert.equal(shownExpect({}, undefined), undefined);
});

test('숫자 칸에서 뺄 시장 예상 칸: 이 일정의 예상만, 다른 일정 예상·전망은 남긴다', () => {
  // 운영 딥리서치 칸 이름(2026-12-09)
  for (const l of ['시장 예상', '시장 예상 금리', '시장예상', '예상 인상폭', '컨센서스', '전망치']) assert.equal(isExpectFigure(l), true, l);
  for (const l of ['11월 CPI 예상', '실업률 전망', '지난달 고용', '9월 점도표', '성장률 전망치']) assert.equal(isExpectFigure(l), false, l);
});

test('딥리서치: 시장 예상을 뽑고, 만들면 일정의 시장 예상도 그 값으로(못 찾으면 그대로)', () => {
  const SOURCE = '12월 10일 미국 11월 소비자물가 발표를 앞두고 시장 예상치는 2.8%다. 지난달은 3.0%였다. 연준은 12월 회의에서 금리를 동결했다. 시장은 1월 동결 가능성을 높게 본다.';
  const arts: DeepArticle[] = [{ ref: 'A1', outlet: '연합뉴스', title: '美 CPI 앞두고', url: 'https://example.com/1', date: '2026-12-09', text: SOURCE }];
  const good = {
    summary: ['12월 10일 미국 11월 소비자물가가 나오고 시장 예상치는 2.8%예요.', '지난달 3.0%에서 얼마나 내려올지가 쟁점이에요.'],
    figures: [{ label: '시장 예상', value: '2.8%', note: '' }, { label: '지난달', value: '3.0%', note: '' }],
    issues: [],
    history: '',
    scenarios: [],
    checks: [],
    expect: '2.8%',
    refs: ['A1'],
  };
  const d = cleanDeep(good, { source: SOURCE, articles: arts, model: 'm', asOf: 'x' })!;
  assert.equal(d.expect, '2.8%');
  assert.equal(cleanDeep({ ...good, expect: '2.6%' }, { source: SOURCE, articles: arts, model: 'm', asOf: 'x' })!.expect, undefined);
  const e = { date: '2026-12-10', title: '미국 소비자물가', teaser: '맛보기', detail: '', expect: '2.7%', tags: [], ids: [], source: 'calendar' as const };
  assert.equal(eventWithDeep(e, { scenarios: [], expect: '2.8%' }).expect, '2.8%');
  assert.equal(eventWithDeep(e, { scenarios: [] }).expect, '2.7%');
  // 직전 값은 예상과 한 쌍(2026-12-24): 기사에 있으면 남기고, 딥리서치 예상이 바뀌면 일정의 옛 직전 값은 버린다
  assert.equal(cleanDeep({ ...good, expectPrev: '3.0%' }, { source: SOURCE, articles: arts, model: 'm', asOf: 'x' })!.expectPrev, '3.0%');
  assert.equal(cleanDeep({ ...good, expectPrev: '3.3%' }, { source: SOURCE, articles: arts, model: 'm', asOf: 'x' })!.expectPrev, undefined);
  const ep = { ...e, expectPrev: '2.9%' };
  assert.equal(eventWithDeep(ep, { scenarios: [], expect: '2.8%', expectPrev: '3.0%' }).expectPrev, '3.0%');
  assert.equal(eventWithDeep(ep, { scenarios: [], expect: '2.8%' }).expectPrev, undefined);
  assert.equal(eventWithDeep(ep, { scenarios: [], expect: '2.7%' }).expectPrev, '2.9%');
  assert.equal(eventWithDeep(ep, { scenarios: [] }).expectPrev, '2.9%');
});

test("앵커 원고: 시장 예상이 있으면 '시장 예상보다 높게 나왔습니다'처럼(⑤ 가)", () => {
  const s = briefingScriptSystem();
  assert.match(s, /시장 예상보다 높게 나왔습니다/);
  assert.match(s, /시장 예상이 없으면 견주지 않는다/);
});

test('지표 둘을 묶은 일정(2026-12-25 GDP·PCE에 시장 예상 0.0%): 이름에 ·가 있으면 묶음, 한·미처럼 한 글자 나라 이름은 한 일정', () => {
  assert.equal(combinedEvent('미국 GDP·PCE, 성장과 물가에 출렁일 증시'), true);
  assert.equal(combinedEvent('삼성전자·SK하이닉스 실적, 반도체 쌍끌이'), true);
  assert.equal(combinedEvent('한·미 정상회담, 관세 담판'), false);
  assert.equal(combinedEvent('미·중 무역협상, 반도체 규제 분수령'), false);
  assert.equal(combinedEvent('미국 소비자물가, 2.8%·3.0% 갈림길'), false);
  assert.equal(combinedEvent('미국 고용보고서, 5,000선 탈환이냐'), false);
  // 막기 전에 저장된 예상·직전 값도 화면에 보이지 않는다
  const old = { title: '미국 GDP·PCE, 성장과 물가에 출렁일 증시', expect: '0.0%', expectPrev: '0.1%' };
  assert.equal(shownExpect(old, { expected: '0.0%' }), undefined);
  assert.equal(shownPrev(old), undefined);
  assert.equal(shownExpect({ ...old, title: '미국 소비자물가, 예상 밑돌까' }), '0.0%');
  // 딥리서치가 예상을 찾아도 묶은 일정엔 넣지 않는다
  const e = { date: '2026-12-23', title: '미국 GDP·PCE, 성장과 물가에 출렁일 증시', teaser: '맛보기', detail: '', tags: [], ids: [], source: 'calendar' as const, expect: '0.0%' };
  assert.equal(eventWithDeep(e, { scenarios: [], expect: '0.0%' }).expect, undefined);
});
