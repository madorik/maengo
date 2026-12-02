import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanQuiz, quizAnswer, quizOpen, quizPrompt } from '../quiz';

test('맞히기 질문 다듬기', () => {
  assert.equal(cleanQuiz({ question: ' 미국 일자리, 예상보다  많이 늘까요? ' }), '미국 일자리, 예상보다 많이 늘까요?');
  assert.equal(cleanQuiz({ question: '늘까요?' }), null);
  assert.equal(cleanQuiz({ question: '미국 일자리가 예상보다 많이 늘어요' }), null);
  assert.equal(cleanQuiz({ question: '삼성전자, 지금 매수해도 될까요?' }), null);
  assert.equal(cleanQuiz(null), null);
});

test('결과로 본 답: 첫째 갈래면 O, 다른 갈래면 X, 아니면 점수 없음', () => {
  assert.equal(quizAnswer({ scenario: 0 }), 'o');
  assert.equal(quizAnswer({ scenario: 1 }), 'x');
  assert.equal(quizAnswer({ scenario: 2 }), 'x');
  assert.equal(quizAnswer({ scenario: null }), null);
});

test('고르기는 일정 날 전까지, 결과 전까지', () => {
  assert.equal(quizOpen('2026-12-04', '2026-12-03', undefined), true);
  assert.equal(quizOpen('2026-12-04', '2026-12-04', undefined), false);
  assert.equal(quizOpen('2026-12-04', '2026-12-02', { headline: '나옴' }), false);
});

test('질문 자료에 두 갈래 조건이 들어간다', () => {
  const p = quizPrompt({ date: '2026-12-04', title: '미국 고용보고서', watch: { label: '시장 예상', value: '5만 명' } }, { scenarios: [{ when: '예상보다 많이 늘면', then: 'a' }, { when: '예상보다 적게 늘면', then: 'b' }] });
  assert.match(p, /예상보다 많이 늘면/);
  assert.match(p, /예상보다 적게 늘면/);
  assert.match(p, /시장 예상 5만 명/);
});
