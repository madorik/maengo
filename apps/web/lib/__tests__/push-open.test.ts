import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPushFrom, pushOpenKind, pushOpenSlot, pushOpenTarget } from '../push-open';

test('알림 경로 → 어느 알림인지', () => {
  assert.equal(pushOpenTarget('/today?from=push'), 'briefing');
  assert.equal(pushOpenTarget('/today?from=push&slot=am&d=2026-12-04&issue=0'), 'briefing');
  assert.equal(pushOpenTarget('/today/?from=push'), 'briefing');
  assert.equal(pushOpenTarget('/today'), 'briefing');
  assert.equal(pushOpenTarget('/report?d=2026-12-07&from=push'), 'report');
  assert.equal(pushOpenTarget('/report/2026-12-07'), 'report');
  // 결과 알림은 /today로 가도 브리핑이 아니다
  assert.equal(pushOpenTarget('/today?follow=12&from=result'), 'other');
  assert.equal(pushOpenTarget('/today?from=result'), 'other');
  assert.equal(pushOpenTarget('/settings#plan'), 'other');
  assert.equal(pushOpenTarget('/reports'), 'other');
});

test('이상한 경로는 세지 않는다', () => {
  assert.equal(pushOpenTarget(''), null);
  assert.equal(pushOpenTarget('today?from=push'), null);
  assert.equal(pushOpenTarget('//evil.example/today'), null);
  assert.equal(pushOpenTarget('https://evil.example/today'), null);
  assert.equal(pushOpenTarget(`/today?${'x'.repeat(600)}`), null);
  assert.equal(pushOpenTarget(42 as unknown as string), null);
});

test('브리핑은 그날 마지막으로 보낸 slot, 없으면 그 밖', () => {
  assert.equal(pushOpenKind('briefing', 'am'), 'am');
  assert.equal(pushOpenKind('briefing', 'pm'), 'pm');
  assert.equal(pushOpenKind('briefing', null), 'other');
  assert.equal(pushOpenKind('briefing', 'noon'), 'other');
  assert.equal(pushOpenKind('report', 'pm'), 'report');
  assert.equal(pushOpenKind('other', 'am'), 'other');
});

test('알림으로 들어온 from만 센다', () => {
  assert.equal(isPushFrom('push'), true);
  assert.equal(isPushFrom('result'), true);
  assert.equal(isPushFrom('inbox'), false);
  assert.equal(isPushFrom('widget'), false);
  assert.equal(isPushFrom(null), false);
});

test('알림 주소의 브리핑 때(2026-12-04)', () => {
  assert.equal(pushOpenSlot('/today?from=push&slot=am&d=2026-12-04&issue=0'), 'am');
  assert.equal(pushOpenSlot('/today?from=push&slot=pm'), 'pm');
  assert.equal(pushOpenSlot('/today?from=push'), null);
  assert.equal(pushOpenSlot('/today?slot=night'), null);
});
