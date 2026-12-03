import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminHref, adminPresets, parseAdminRange, parseAdminTab, spanDays, trendRange } from '../admin-range';

const today = '2026-10-11';

test('기간이 없으면 오늘 하루', () => {
  assert.deepEqual(parseAdminRange({}, today), { from: today, to: today });
});

test('to만 주면 그날 하루', () => {
  assert.deepEqual(parseAdminRange({ to: '2026-10-01' }, today), { from: '2026-10-01', to: '2026-10-01' });
});

test('잘못된 날짜는 버린다', () => {
  assert.deepEqual(parseAdminRange({ from: '2026-02-30', to: 'x' }, today), { from: today, to: today });
  assert.deepEqual(parseAdminRange({ from: ['2026-10-01'] }, today), { from: today, to: today });
});

test('앞뒤가 바뀌면 바꾼다', () => {
  assert.deepEqual(parseAdminRange({ from: '2026-10-05', to: '2026-10-01' }, today), { from: '2026-10-01', to: '2026-10-05' });
});

test('오늘 뒤는 오늘로', () => {
  assert.deepEqual(parseAdminRange({ from: '2026-10-05', to: '2026-12-01' }, today), { from: '2026-10-05', to: today });
  assert.deepEqual(parseAdminRange({ from: '2026-11-01', to: '2026-12-01' }, today), { from: today, to: today });
});

test('너무 긴 기간은 to에서 366일', () => {
  const r = parseAdminRange({ from: '2020-01-01', to: '2026-10-01' }, today);
  assert.equal(r.to, '2026-10-01');
  assert.equal(spanDays(r), 366);
});

test('빠른 기간: 오늘·어제·7일·30일·90일', () => {
  const p = Object.fromEntries(adminPresets(today).map((x) => [x.label, x]));
  assert.deepEqual(Object.keys(p), ['오늘', '어제', '7일', '30일', '90일']);
  assert.deepEqual(p['오늘'], { label: '오늘', from: today, to: today });
  assert.deepEqual(p['어제'], { label: '어제', from: '2026-10-10', to: '2026-10-10' });
  assert.equal(spanDays(p['7일']), 7);
  assert.equal(spanDays(p['90일']), 90);
});

test('탭은 모르는 값이면 한눈에, 예전 주소는 새 탭으로', () => {
  assert.equal(parseAdminTab({}), 'overview');
  assert.equal(parseAdminTab({ tab: 'members' }), 'members');
  assert.equal(parseAdminTab({ tab: 'features' }), 'features');
  assert.equal(parseAdminTab({ tab: 'sales' }), 'sales');
  assert.equal(parseAdminTab({ tab: 'ops' }), 'ops');
  assert.equal(parseAdminTab({ tab: 'summary' }), 'overview');
  assert.equal(parseAdminTab({ tab: 'growth' }), 'members');
  assert.equal(parseAdminTab({ tab: 'revenue' }), 'sales');
  assert.equal(parseAdminTab({ tab: 'x' }), 'overview');
  assert.equal(parseAdminTab({ tab: ['ops'] }), 'overview');
});

test('탭 주소는 기간을 담고, 한눈에 탭은 tab을 뺀다', () => {
  const range = { from: '2026-10-01', to: '2026-10-11' };
  assert.equal(adminHref('overview', range), '/admin?from=2026-10-01&to=2026-10-11');
  assert.equal(adminHref('members', range), '/admin?tab=members&from=2026-10-01&to=2026-10-11');
  assert.equal(adminHref('ops', range), '/admin?tab=ops&from=2026-10-01&to=2026-10-11');
});

test('추이는 짧은 기간이면 끝날까지 30일, 긴 기간이면 그대로', () => {
  assert.deepEqual(trendRange({ from: today, to: today }), { from: '2026-09-12', to: today });
  assert.deepEqual(trendRange({ from: '2026-10-05', to: '2026-10-07' }), { from: '2026-09-08', to: '2026-10-07' });
  assert.deepEqual(trendRange({ from: '2026-08-01', to: today }), { from: '2026-08-01', to: today });
});
