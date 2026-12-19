import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTourLog } from '../tour-log';

test('안내 기록: 맞는 몸만 받는다', () => {
  assert.deepEqual(parseTourLog({ kind: 'step', step: 1, steps: 6 }), { kind: 'step', step: 1, steps: 6 });
  assert.deepEqual(parseTourLog({ kind: 'listen' }), { kind: 'listen' });
  assert.deepEqual(parseTourLog({ kind: 'push', value: 'later' }), { kind: 'push', value: 'later' });
  assert.deepEqual(parseTourLog({ kind: 'end', value: 'skip', step: 1 }), { kind: 'end', value: 'skip', step: 1 });
  // 마지막 카드를 모르면 끝남만
  assert.deepEqual(parseTourLog({ kind: 'end', value: 'done' }), { kind: 'end', value: 'done' });
  assert.deepEqual(parseTourLog({ kind: 'end', value: 'done', step: 0 }), { kind: 'end', value: 'done' });
});

test('안내 기록: 틀린 몸은 남기지 않는다', () => {
  assert.equal(parseTourLog(null), null);
  assert.equal(parseTourLog('step'), null);
  assert.equal(parseTourLog({ kind: 'step', step: 7, steps: 6 }), null);
  assert.equal(parseTourLog({ kind: 'step', step: 1.5, steps: 6 }), null);
  assert.equal(parseTourLog({ kind: 'step', step: 1, steps: 13 }), null);
  assert.equal(parseTourLog({ kind: 'step', step: '1', steps: 6 }), null);
  assert.equal(parseTourLog({ kind: 'push', value: 'yes' }), null);
  assert.equal(parseTourLog({ kind: 'end', value: 'close' }), null);
  assert.equal(parseTourLog({ kind: 'view' }), null);
});
