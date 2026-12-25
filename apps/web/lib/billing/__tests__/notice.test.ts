import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billingNoticeOf, trialUsedLine } from '../notice';

const now = new Date('2026-10-18T03:00:00Z');
const trial = (periodEnd: string, cancelAtPeriodEnd = false) => ({ status: 'trial' as const, periodEnd, cancelAtPeriodEnd, store: 'app_store' });

test('무료 체험은 끝나기 이틀 안에만 알린다(2026-12-25부터 해지 예약한 체험도, canceled로 가른다)', () => {
  assert.deepEqual(billingNoticeOf(trial('2026-10-19T03:00:00Z'), now), { kind: 'trial_ending', endsAt: '2026-10-19T03:00:00Z', canceled: false, store: 'app_store' });
  assert.equal(billingNoticeOf(trial('2026-10-20T03:00:00Z'), now)?.kind, 'trial_ending');
  assert.equal(billingNoticeOf(trial('2026-10-20T03:00:01Z'), now), null);
  assert.equal(billingNoticeOf(trial('2026-10-18T02:59:00Z'), now), null);
  assert.deepEqual(billingNoticeOf(trial('2026-10-19T03:00:00Z', true), now), { kind: 'trial_ending', endsAt: '2026-10-19T03:00:00Z', canceled: true, store: 'app_store' });
});

test('체험 동안 받은 것 한 줄: 받은 알림은 받았다, 앵커는 들었다, 없으면 null', () => {
  assert.equal(trialUsedLine({ alerts: 3, urgent: 1, anchors: 4 }), '체험 동안 결과 알림 3개, 1분 긴급 브리핑 1번을 받고, 앵커 브리핑을 4번 들었어요');
  assert.equal(trialUsedLine({ alerts: 2, urgent: 0, anchors: 0 }), '체험 동안 결과 알림 2개를 받았어요');
  assert.equal(trialUsedLine({ alerts: 0, urgent: 0, anchors: 1 }), '체험 동안 앵커 브리핑을 1번 들었어요');
  assert.equal(trialUsedLine({ alerts: 0, urgent: 0, anchors: 0 }), null);
  assert.equal(trialUsedLine(null), null);
});

test('갱신 결제가 실패했으면 결제 수단 확인, 그 밖엔 없음', () => {
  assert.deepEqual(billingNoticeOf({ status: 'past_due', periodEnd: '2026-10-25T00:00:00Z', cancelAtPeriodEnd: false, store: 'play' }, now), { kind: 'past_due', store: 'play' });
  assert.equal(billingNoticeOf({ status: 'active', periodEnd: '2026-10-19T00:00:00Z', cancelAtPeriodEnd: false }, now), null);
  assert.equal(billingNoticeOf({ status: 'canceled', periodEnd: '2026-10-19T00:00:00Z', cancelAtPeriodEnd: true }, now), null);
  assert.equal(billingNoticeOf(null, now), null);
});
