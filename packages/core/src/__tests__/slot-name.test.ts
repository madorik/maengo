import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotName } from '../sections';

test('브리핑 이름: 평일은 출근길·퇴근길, 주말(토·일)은 오전·오후', () => {
  assert.equal(slotName('am', '2026-12-04'), '출근길'); // 금
  assert.equal(slotName('pm', '2026-12-04'), '퇴근길');
  assert.equal(slotName('am', '2026-12-05'), '오전'); // 토
  assert.equal(slotName('pm', '2026-12-06'), '오후'); // 일
  assert.equal(slotName('am', '2026-12-07'), '출근길'); // 월
});
