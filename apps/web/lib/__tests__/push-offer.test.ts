import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOfferRecord, OFFER_AGAIN_MS, OFFER_MAX, offerKind, parseOfferRecord } from '../push-offer';

const now = Date.parse('2026-12-02T00:00:00Z');

test('처음이면 묻고, 물은 지 3일이 안 됐으면 안 묻는다', () => {
  assert.equal(offerKind(null, now), 'first');
  const rec = nextOfferRecord(null, now);
  assert.deepEqual(rec, { n: 1, at: now });
  assert.equal(offerKind(rec, now + OFFER_AGAIN_MS - 1), null);
  assert.equal(offerKind(rec, now + OFFER_AGAIN_MS), 'again');
});

test('모두 다섯 번 물었으면 그만', () => {
  let rec = null as ReturnType<typeof nextOfferRecord> | null;
  let t = now;
  for (let i = 0; i < OFFER_MAX; i++) {
    assert.ok(offerKind(rec, t), `${i + 1}번째`);
    rec = nextOfferRecord(rec, t);
    t += OFFER_AGAIN_MS;
  }
  assert.equal(rec?.n, OFFER_MAX);
  assert.equal(offerKind(rec, t + 100 * OFFER_AGAIN_MS), null);
});

test('기록 읽기: 없음·새 기록·예전 기록 1(바로 다시 묻는다)·깨진 값', () => {
  assert.equal(parseOfferRecord(null), null);
  assert.deepEqual(parseOfferRecord(JSON.stringify({ n: 2, at: now })), { n: 2, at: now });
  assert.deepEqual(parseOfferRecord('1'), { n: 1, at: 0 });
  assert.equal(offerKind(parseOfferRecord('1'), now), 'again');
  assert.deepEqual(parseOfferRecord('{"n":"x"}'), { n: 1, at: 0 });
  assert.deepEqual(parseOfferRecord('not json'), { n: 1, at: 0 });
});
