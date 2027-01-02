import assert from 'node:assert/strict';
import { test } from 'node:test';
import { couponFirstPriceKrw } from '@maengo/core/plans';
import { canRetryExtend, extendClaim, extendWait, normalizePromoCode, randomPromoCode } from '../coupon';

test('쿠폰 첫 달 가격: Play 혜택처럼 지금 가격의 정확히 반(₩3,800 → ₩1,900, ₩4,900이면 ₩2,450), 한 달 무료는 0원', () => {
  assert.equal(couponFirstPriceKrw('first_month_half', 3800), 1900);
  assert.equal(couponFirstPriceKrw('first_month_half', 4900), 2450);
  assert.equal(couponFirstPriceKrw('first_month_free', 3800), 0);
});

test('할인 코드: 대문자·띄어쓰기 없앰, 꼴이 틀리면 null', () => {
  assert.equal(normalizePromoCode(' threads 50 '), 'THREADS50');
  assert.equal(normalizePromoCode('ｔｈｒｅａｄｓ５０'), 'THREADS50');
  assert.equal(normalizePromoCode('ab'), null);
  assert.equal(normalizePromoCode('쿠폰코드'), null);
  assert.equal(normalizePromoCode('A'.repeat(33)), null);
});

test('한 장짜리 코드: 앞말-8자, 헷갈리는 글자 없음', () => {
  let i = 0;
  const seq = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.99];
  const code = randomPromoCode('sns', () => seq[i++ % seq.length]!);
  assert.match(code, /^SNS-[2-9A-HJKMNP-Z]{8}$/);
  assert.equal(normalizePromoCode(code), code);
  assert.match(randomPromoCode('', Math.random), /^[2-9A-HJKMNP-Z]{8}$/);
});

test('결제일 미루기 쿠폰: 지금 미루는 중인 것은 또 미루지 않고, 도중에 끊기면 2분 뒤 다시 한다', () => {
  const now = Date.parse('2027-01-02T09:00:00Z');
  assert.equal(canRetryExtend(null, now), true);
  assert.equal(canRetryExtend('trial', now), true);
  assert.equal(canRetryExtend('retry:RevenueCat 503: 잠시 뒤', now), true);
  assert.equal(canRetryExtend('failed:RevenueCat 400: 한 해 두 번', now), false);
  assert.equal(canRetryExtend(extendClaim(now - 5_000), now), false);
  assert.equal(canRetryExtend(extendClaim(now - 180_000), now), true);
  assert.deepEqual(['trial', 'retry:x', extendClaim(now), 'failed:x', null].map(extendWait), ['trial', 'retry', 'retry', 'failed', 'failed']);
});
