import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventBasis, expectBacked, fixExpectClaim } from '../expect-claim';

const NEWS = '한국의 12월 수출이 반도체 호조에 전년 대비 103.5% 늘었다. 수출액은 1,256억 달러로 사상 처음 1,200억 달러를 넘었다.';
const LAST = [{ value: '100.2% 증가', basis: '전년 대비', period: '11월' }];

test('일정·결과 자료에는 예상이 없으면 없다고, 직전 값과 함께 적는다', () => {
  assert.equal(eventBasis({ title: '한국 12월 수출, 100.2% 웃돌면 반도체 기대', last: LAST }, {}), '시장 예상 없음, 직전 11월 100.2% 증가(전년 대비)');
  assert.equal(eventBasis({ title: '미국 11월 소비자물가', expect: '전년 대비 2.8% 상승', expectPrev: '2.7%' }), '시장 예상 전년 대비 2.8% 상승, 직전 2.7%');
  assert.equal(eventBasis({ title: '미국 FOMC', expect: '0.25%p 인상', expectPrev: '3.50~3.75%' }, { expected: '0.25%p 인상' }), '시장 예상 0.25%p 인상, 직전 3.50~3.75%');
  assert.equal(eventBasis({ title: '정부 회의' }, {}), '시장 예상 없음');
  // 의사록 옆의 값은 지난번 값이 아니라 지금 금리
  assert.equal(eventBasis({ title: '미국 FOMC 의사록', last: [{ name: '지금 금리', value: '3.75~4.00%' }] }, {}), '시장 예상 없음, 지금 금리 3.75~4.00%');
});

test('1월 1일 거짓 예상: 11월 값을 시장 예상이라고 한 줄을 직전으로 바꾼다', () => {
  const source = `${NEWS}\n1월 1일(금) 한국 12월 수출: 결과 전년 대비 103.5% 증가 (${eventBasis({ last: LAST }, {})})`;
  assert.equal(fixExpectClaim('시장 예상 100.2% 웃돈 103.5% 증가', source)?.text, '직전 100.2% 웃돈 103.5% 증가');
  assert.equal(fixExpectClaim('시장 예상 100.2% 상회', source)?.text, '직전 100.2% 상회');
  // 자료에 직전으로도 없으면 그 줄을 뺀다
  assert.equal(fixExpectClaim('시장 예상 100.2% 상회', NEWS)?.text, '');
  // 일정 제목의 기준 숫자는 예상이 아니다
  assert.equal(fixExpectClaim('시장 예상 100.2% 상회', `${NEWS} 한국 12월 수출, 100.2% 웃돌면 반도체 기대`)?.text, '');
  // 나온 값을 예상이라고 해도 잡는다
  assert.equal(fixExpectClaim('시장 예상 103.5% 부합', `${NEWS} 수출은 103.5% 증가해 시장 예상을 웃돌았다.`)?.text, '');
});

test('자료가 예상·전망으로 말한 숫자는 그대로 둔다', () => {
  for (const [text, source] of [
    ['시장 예상 2.8%를 웃돈 2.9% 상승', '미국 11월 소비자물가가 2.9% 올라 시장 전망치(2.8%)를 웃돌았다.'],
    ['예상치 5만 명의 두 배 넘는 증가', '비농업 일자리는 12만 명 늘었다. 이코노미스트들은 5만 명 증가를 예상했다.'],
    ['시장 예상 0.2% 밑돈 0.1% 상승', '로이터가 집계한 전문가 예상치는 전월 대비 0.2% 상승이었다.'],
    ['시장 예상 3.25%로 동결', '12월 10일 미국 FOMC (시장 예상 3.25%로 동결, 직전 3.25%)'],
    ['시장 예상 1,200억 달러 상회', '수출은 1,200억 달러로 추정됐으나 실제는 더 많았다.'],
  ] as const)
    assert.equal(fixExpectClaim(text, source), null, text);
  // 예상이라고 하지 않은 숫자는 보지 않는다
  for (const text of ['예상 밖 2.9% 상승', '시장 예상 웃돈 103.5% 증가', '예상보다 높은 2.9%', '내년 성장률 전망 2.1%', '예상 밖 12월 인하']) assert.equal(fixExpectClaim(text, NEWS), null, text);
  assert.equal(expectBacked('103.5', '시장 예상을 웃돈 103.5% 증가'), false);
  assert.equal(expectBacked('2.7', '시장 예상 2.8%, 직전 2.7%'), false);
});
