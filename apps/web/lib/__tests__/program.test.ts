import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefingKey, nextProgramValue, programOf } from '../player/program';

const AM = briefingKey('2026-12-09', 'am');
const PM = briefingKey('2026-12-09', 'pm');

test('브리핑 열쇠: 때가 없으면 오전', () => {
  assert.equal(briefingKey('2026-12-09', null), '2026-12-09:am');
  assert.equal(PM, '2026-12-09:pm');
});

test('고른 적 없으면 기본(앵커)', () => {
  assert.equal(programOf(null, 'anchor', AM), 'anchor');
  assert.equal(programOf('엉뚱한 값', 'anchor', AM), 'anchor');
});

test('직접 고른 쪽은 브리핑이 바뀌어도 그대로', () => {
  assert.equal(programOf('today', 'anchor', AM), 'today');
  assert.equal(programOf('today', 'anchor', PM), 'today');
  assert.equal(programOf('anchor', 'anchor', PM), 'anchor');
});

test('그 브리핑에서만 고른 쪽은 다음 브리핑에 기본으로', () => {
  const v = nextProgramValue(null, 'today', AM);
  assert.equal(v, `today@${AM}`);
  assert.equal(programOf(v, 'anchor', AM), 'today');
  assert.equal(programOf(v, 'anchor', PM), 'anchor');
});

test('직접 고른 같은 쪽은 그 브리핑에서만으로 바꾸지 않는다', () => {
  assert.equal(nextProgramValue('today', 'today', AM), 'today');
  // 직접 고른 앵커를 듣다 오늘 소식으로 넘어가면 그 브리핑에서만 오늘 소식(다음 브리핑엔 기본 앵커)
  assert.equal(nextProgramValue('anchor', 'today', AM), `today@${AM}`);
  // 그 브리핑에서만 고른 것은 직접 고르면 덮는다
  assert.equal(nextProgramValue(`today@${AM}`, 'anchor'), 'anchor');
  assert.equal(nextProgramValue(`today@${AM}`, 'today'), 'today');
});
