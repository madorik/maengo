import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navAround } from '../article-nav';

const list = [
  { token: 'a', title: '첫 글' },
  { token: 'b', title: '둘째 글' },
  { token: 'c', title: '셋째 글' },
];
const raw = (at: number) => JSON.stringify({ at, list });

test('보관함 목록 차례로 앞뒤 글', () => {
  const now = 1_000_000;
  assert.deepEqual(navAround(raw(now), 'b', now), { prev: list[0], next: list[2] });
  assert.deepEqual(navAround(raw(now), 'a', now), { prev: undefined, next: list[1] });
  assert.deepEqual(navAround(raw(now), 'c', now), { prev: list[1], next: undefined });
});

test('목록에 없는 글·오래된 목록·깨진 값은 앞뒤 없음', () => {
  const now = 1_000_000;
  assert.deepEqual(navAround(raw(now), 'z', now), {});
  assert.deepEqual(navAround(raw(now - 7 * 3600_000), 'b', now), {});
  assert.deepEqual(navAround('{깨짐', 'b', now), {});
  assert.deepEqual(navAround('', 'b', now), {});
  assert.deepEqual(navAround(raw(now), undefined, now), {});
});
