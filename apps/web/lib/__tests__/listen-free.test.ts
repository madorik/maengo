import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefingFreeFor, freeBriefingKey, type BriefingGroup } from '../listen-free';

const groups: BriefingGroup[] = [
  { key: '2026-12-05|am', ids: [1, 2, 3] },
  { key: '2026-12-05|pm', ids: [4, 5] },
];

test('하루 한 번: 먼저 들은 브리핑이 무료 브리핑', () => {
  assert.equal(freeBriefingKey(groups, []), null);
  assert.equal(freeBriefingKey(groups, [{ id: 9, at: '2026-12-05T00:00:00Z' }]), null); // 브리핑 밖 소식
  assert.equal(freeBriefingKey(groups, [{ id: 5, at: '2026-12-05T09:00:00Z' }, { id: 2, at: '2026-12-04T23:30:00Z' }]), '2026-12-05|am');
  assert.equal(freeBriefingKey(groups, [{ id: 4, at: '2026-12-05T08:10:00Z' }]), '2026-12-05|pm');
});

test('고르기 전엔 어느 브리핑이든, 고른 뒤엔 그 브리핑만', () => {
  assert.equal(briefingFreeFor(groups, null, 4), true);
  assert.equal(briefingFreeFor(groups, '2026-12-05|am', 2), true);
  assert.equal(briefingFreeFor(groups, '2026-12-05|am', 4), false);
  assert.equal(briefingFreeFor(groups, null, 9), false);
});
