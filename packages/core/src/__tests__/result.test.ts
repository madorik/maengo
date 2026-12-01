import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanResult, resultPrompt, resultPushBody, resultScore, resultTargets, resultTimeLabel, type ResultArticle } from '../result';

const articles: ResultArticle[] = [
  { ref: 'N1', outlet: '연합뉴스', title: '국회, 818조 원 예산안 본회의 통과', url: 'https://example.com/1', at: '2026-12-02T14:40:00Z', text: '국회는 2일 밤 본회의를 열어 818조2천억원 규모의 2027년도 예산안을 통과시켰다. 미래대응기금은 150조원으로 줄었다.' },
  { ref: 'N2', outlet: '뉴시스', title: '예산안 처리 앞두고 막판 협상', url: 'https://example.com/2', at: '2026-12-02T05:00:00Z', text: '여야가 막판 협상 중이다.' },
];
const SOURCE = `[일정] 12월 2일(수) · 예산안 처리 시한\nS1 막판 합의로 처리되면 — 집행 불확실성이 줄어요.\nS2 합의 없이 시한을 넘기면 — 불확실성이 커져요.\n${articles.map((a) => `${a.title}\n${a.text}`).join('\n')}`;

test('결과 찾을 일정: 딥리서치가 있고 결과가 없는 일정, 그날 또는 다음 날 18시 전', () => {
  const events = [{ date: '2026-12-02' }, { date: '2026-12-01' }, { date: '2026-12-04' }];
  const have = { deep: { 0: {}, 1: {}, 2: {} }, results: {} };
  assert.deepEqual(resultTargets(events, have, '2026-12-02', 9, '2026-12-01'), [0, 1]);
  assert.deepEqual(resultTargets(events, have, '2026-12-02', 18, '2026-12-01'), [0]); // 어제 일정은 18시까지
  assert.deepEqual(resultTargets(events, { deep: { 0: {} }, results: { 0: {} } }, '2026-12-02', 9, '2026-12-01'), []); // 이미 결과
  assert.deepEqual(resultTargets(events, { deep: { 2: {} } }, '2026-12-02', 9, '2026-12-01'), []); // 딥리서치 없는 일정은 안 본다
});

test('결과를 알리는 제목을 먼저, 예정·앞두고는 뒤로', () => {
  assert.ok(resultScore('국회, 818조 원 예산안 본회의 통과') > resultScore('예산안 처리 앞두고 막판 협상'));
  assert.equal(resultScore('미국 11월 고용 12만 명 증가'), 2);
});

test('결과 다듬기: 결과가 아니면 null, 숫자는 기사에 있는 것만, 시나리오 번호는 차례로', () => {
  const at = '2026-12-02T14:50:00Z';
  const base = { source: SOURCE, articles, scenarios: 2, model: 'm', at };
  assert.equal(cleanResult({ decided: false, headline: '', scenario: '', meaning: '', refs: [] }, base), null);
  const r = cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 본회의에서 통과시켰어요', scenario: 'S1', meaning: '미리 본 합의 처리 시나리오대로 집행 불확실성이 줄어드는 쪽에 무게가 실려요. 기금은 150조 원으로 줄었어요.', refs: ['N1', 'N9'] }, base)!;
  assert.equal(r.scenario, 0);
  assert.equal(r.sources.length, 1);
  assert.equal(r.sources[0]!.date, '2026-12-02');
  // 기사에 없는 숫자(820조)는 결과 줄째 버린다
  assert.equal(cleanResult({ decided: true, headline: '국회가 830조 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: ['N1'] }, base), null);
  // 근거 기사가 없으면 버린다
  assert.equal(cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: [] }, base), null);
  // 뜻 문장에 단정이 있으면 뜻만 비운다
  const r2 = cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S3', meaning: '이제 코스피는 반드시 오를 거예요. 확실해요 정말로 그래요 믿어도 돼요.', refs: ['N1'] }, base)!;
  assert.equal(r2.meaning, '');
  assert.equal(r2.scenario, null); // 없는 시나리오 번호
});

test('알림 본문과 시각', () => {
  assert.equal(resultPushBody({ title: '예산안 처리 시한, 162조 원 기금 신설 갈등의 결론' }, { headline: '국회가 예산안을 통과시켰어요' }), '예산안 처리 시한 · 국회가 예산안을 통과시켰어요');
  assert.equal(resultTimeLabel('2026-12-02T14:40:00Z'), '12월 2일 오후 11시 40분');
  assert.equal(resultTimeLabel('2026-12-02T03:00:00Z'), '12월 2일 낮 12시');
  const p = resultPrompt({ date: '2026-12-02', title: '예산안 처리 시한' }, { scenarios: [{ when: '합의되면', then: '줄어요.' }], checks: [{ what: '기금 규모', now: '162.3조 원', why: 'x' }] }, articles, '2026-12-02T14:50:00Z');
  assert.match(p, /S1 합의되면 — 줄어요\./);
  assert.match(p, /기금 규모 \(지금 162\.3조 원\)/);
  assert.match(p, /N1 연합뉴스 · 12월 2일 오후 11시 40분 · 국회, 818조 원/);
});
