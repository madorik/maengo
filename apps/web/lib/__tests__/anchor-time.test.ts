import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paraAt, paraStarts } from '../player/anchor-time';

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
