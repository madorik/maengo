import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenStep, paraAt, paraStarts } from '../player/anchor-time';

test('앵커 문단 시각: 글자 수 비례(문단 사이 쉼 포함), 지금 문단', () => {
  const s = paraStarts(['가'.repeat(92), '나'.repeat(42), '다'.repeat(42)], 120_000);
  assert.deepEqual(s, [0, 60_000, 90_000]);
  assert.equal(paraAt(s, 0), 0);
  assert.equal(paraAt(s, 59_999), 0);
  assert.equal(paraAt(s, 60_000), 1);
  assert.equal(paraAt(s, 119_000), 2);
  // 길이를 모르면 모두 0(첫 문단)
  assert.deepEqual(paraStarts(['a', 'b'], 0), [0, 0]);
  assert.equal(paraAt([0, 0], 5000), 0);
});

test('listenStep: 25% 단위로 내리고, 끝 직전도 75, 길이를 모르면 0', () => {
  assert.equal(listenStep(0, 180), 0);
  assert.equal(listenStep(10, 180), 0);
  assert.equal(listenStep(45, 180), 25);
  assert.equal(listenStep(90, 180), 50);
  assert.equal(listenStep(179.9, 180), 75);
  assert.equal(listenStep(200, 180), 75);
  assert.equal(listenStep(12, 25), 25);
  assert.equal(listenStep(30, Number.NaN), 0);
  assert.equal(listenStep(30, Infinity), 0);
  assert.equal(listenStep(30, 0), 0);
});
