import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenAskDue, nextOfferRecord, OFFER_AGAIN_MS, OFFER_MAX, offerKind, parseOfferRecord, recentlyAsked } from '../push-offer';

const now = Date.parse('2026-12-02T00:00:00Z');

test('처음이면 묻고, 물은 지 3일이 안 됐으면 안 묻는다', () => {
  assert.equal(offerKind(null, now), 'first');
  const rec = nextOfferRecord(null, now);
  assert.deepEqual(rec, { n: 1, at: now });
  assert.equal(offerKind(rec, now + OFFER_AGAIN_MS - 1), null);
  assert.equal(offerKind(rec, now + OFFER_AGAIN_MS), 'again');
});

test('가입 첫날 한 번도 안 물었으면 들은 직후로 미룬다(2026-12-25), 방금 물었으면 들은 직후에도 안 묻는다', () => {
  const signup = Date.parse('2026-12-25T09:00:00Z');
  assert.equal(offerKind(null, signup + 3600_000, signup), null);
  assert.equal(offerKind(null, signup + 24 * 3600_000, signup), 'first');
  assert.equal(offerKind(null, signup + 3600_000), 'first');
  assert.equal(recentlyAsked({ n: 1, at: signup }, signup + 10 * 60_000), true);
  assert.equal(recentlyAsked({ n: 1, at: signup }, signup + 31 * 60_000), false);
  assert.equal(recentlyAsked(null, signup), false);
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

test('가입 3일 안이면 날이 바뀌면 다시 묻는다(2026-12-12), 그 뒤엔 3일 간격', () => {
  // 한국 시각 12-02 21:00에 가입하고 바로 물었다
  const signup = Date.parse('2026-12-02T12:00:00Z');
  const rec = nextOfferRecord(null, signup);
  // 같은 날(한국 23:59)에는 다시 묻지 않는다
  assert.equal(offerKind(rec, Date.parse('2026-12-02T14:59:00Z'), signup), null);
  // 다음 날(한국 12-03 07:30)에는 다시 묻는다
  assert.equal(offerKind(rec, Date.parse('2026-12-02T22:30:00Z'), signup), 'again');
  // 가입 시각을 모르면 예전처럼 3일 뒤
  assert.equal(offerKind(rec, Date.parse('2026-12-02T22:30:00Z')), null);
  // 가입 3일이 지나면 예전처럼 3일 간격
  const later = nextOfferRecord(rec, signup + 3 * 24 * 3600_000 + 60_000);
  assert.equal(offerKind(later, signup + 4 * 24 * 3600_000 + 60_000, signup), null);
  // 다섯 번 물었으면 가입 3일 안이어도 그만
  assert.equal(offerKind({ n: OFFER_MAX, at: signup }, Date.parse('2026-12-03T22:30:00Z'), signup), null);
});

test('들은 직후 묻기: 처음은 바로, 그 뒤 7일에 한 번 네 번까지, 예전 기록 1은 한 번 물은 것으로(2026-12-26)', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  const day = 24 * 60 * 60 * 1000;
  assert.equal(listenAskDue(null, now), true);
  assert.equal(listenAskDue('1', now), true);
  assert.equal(listenAskDue(JSON.stringify({ n: 1, at: now - 6 * day }), now), false);
  assert.equal(listenAskDue(JSON.stringify({ n: 3, at: now - 7 * day }), now), true);
  assert.equal(listenAskDue(JSON.stringify({ n: 4, at: now - 30 * day }), now), false);
});
