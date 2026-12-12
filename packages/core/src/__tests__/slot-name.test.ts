import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotName } from '../sections';
import { isPushDay, nextPushDay } from '../util/kst';

test('브리핑 이름: 평일은 출근길·퇴근길, 주말(토·일)은 오전·오후', () => {
  assert.equal(slotName('am', '2026-12-04'), '출근길'); // 금
  assert.equal(slotName('pm', '2026-12-04'), '퇴근길');
  assert.equal(slotName('am', '2026-12-05'), '오전'); // 토
  assert.equal(slotName('pm', '2026-12-06'), '오후'); // 일
  assert.equal(slotName('am', '2026-12-07'), '출근길'); // 월
});

test('브리핑 알림은 평일에만, 금·토에 묻는 다음 알림 날은 월요일(2026-12-13)', () => {
  assert.equal(isPushDay('2026-12-11'), true); // 금
  assert.equal(isPushDay('2026-12-12'), false); // 토
  assert.equal(isPushDay('2026-12-13'), false); // 일
  assert.equal(isPushDay('2026-12-14'), true); // 월
  assert.deepEqual(nextPushDay('2026-12-10'), { date: '2026-12-11', label: '내일' }); // 목 → 금
  assert.deepEqual(nextPushDay('2026-12-11'), { date: '2026-12-14', label: '월요일' }); // 금 → 월
  assert.deepEqual(nextPushDay('2026-12-12'), { date: '2026-12-14', label: '월요일' }); // 토 → 월
  assert.deepEqual(nextPushDay('2026-12-13'), { date: '2026-12-14', label: '내일' }); // 일 → 월
});
