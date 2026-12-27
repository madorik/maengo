import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENT_HOURS, eventOutlets, sameEvent, type EventItem } from '../feed/events';

// 단위 원 위의 벡터: 각도가 가까우면 같은 사건
const at = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
const item = (id: number, deg: number | null, ageHours: number, outlets: string[]): EventItem => ({ id, ageHours, centroid: deg === null ? null : at(deg), outlets: new Set(outlets) });

test('갈라진 묶음의 언론사를 사건 단위로 합친다(12-26 반도체 수출통제법: 기사 19건이 묶음 10개)', () => {
  const got = eventOutlets([item(1, 0, 3, ['a', 'b']), item(2, 5, 4, ['b', 'c', 'd']), item(3, 8, 6, ['e']), item(4, 90, 3, ['f'])]);
  assert.equal(got.get(1), 5);
  assert.equal(got.get(2), 5);
  assert.equal(got.get(3), 5);
  assert.equal(got.get(4), 1);
});

test('시간이 멀면 다른 사건(어제 코스피 마감과 오늘 코스피 마감), 벡터가 없으면 합치지 않는다', () => {
  assert.equal(sameEvent(item(1, 0, 1, []), item(2, 0, 1 + EVENT_HOURS + 1, [])), false);
  assert.equal(sameEvent(item(1, 0, 1, []), item(2, 0, 2, [])), true);
  assert.equal(sameEvent(item(1, 0, 1, []), item(2, null, 1, [])), false);
});
