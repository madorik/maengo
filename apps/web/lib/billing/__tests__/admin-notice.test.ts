import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paymentNotice, priceLabel } from '../admin-notice';

const user = '1a2b3c4d-0000-4000-8000-000000000000';
// 2026-12-09 10:00 KST
const trialEnd = Date.parse('2026-12-09T01:00:00Z');

test('무료 체험 시작: 끝나는 날(한국 날짜)', () => {
  const n = paymentNotice(
    { type: 'INITIAL_PURCHASE', period_type: 'TRIAL', product_id: 'maengo_premium_monthly', store: 'APP_STORE', environment: 'PRODUCTION', price_in_purchased_currency: 0, currency: 'KRW', expiration_at_ms: trialEnd },
    user,
  );
  assert.deepEqual(n, { title: 'Premium 무료 체험 시작', body: '회원 1a2b3c4d · iOS · 12월 9일 체험 끝, 해지 안 하면 첫 결제' });
});

test('첫 결제·핫부스터·첫 할인', () => {
  const base = { type: 'INITIAL_PURCHASE', period_type: 'NORMAL', store: 'PLAY_STORE', environment: 'PRODUCTION', currency: 'KRW' };
  assert.deepEqual(paymentNotice({ ...base, product_id: 'maengo_premium_monthly:monthly', price_in_purchased_currency: 3800 }, user), {
    title: 'Premium 결제 ₩3,800',
    body: '회원 1a2b3c4d · Android · 첫 구독',
  });
  assert.equal(paymentNotice({ ...base, product_id: 'maengo_premium_monthly_boost', price_in_purchased_currency: 1900 }, user)?.body, '회원 1a2b3c4d · Android · 핫부스터 할인가');
  assert.equal(paymentNotice({ ...base, period_type: 'INTRO', product_id: 'maengo_premium_monthly', price_in_purchased_currency: 1000 }, user)?.body, '회원 1a2b3c4d · Android · 첫 할인');
});

test('갱신과 체험 뒤 첫 결제', () => {
  const base = { type: 'RENEWAL', period_type: 'NORMAL', product_id: 'maengo_premium_monthly', store: 'APP_STORE', environment: 'PRODUCTION', price_in_purchased_currency: 3800, currency: 'KRW' };
  assert.deepEqual(paymentNotice({ ...base, is_trial_conversion: true }, user), { title: '체험 뒤 첫 결제 ₩3,800', body: '회원 1a2b3c4d · iOS · Premium' });
  assert.deepEqual(paymentNotice({ ...base, is_trial_conversion: false }, user), { title: 'Premium 갱신 결제 ₩3,800', body: '회원 1a2b3c4d · iOS' });
});

test('맹고 묶음, 샌드박스는 (테스트), 회원을 모르면 회원 모름', () => {
  const n = paymentNotice({ type: 'NON_RENEWING_PURCHASE', product_id: 'maengo_pack_30', store: 'APP_STORE', environment: 'SANDBOX', price_in_purchased_currency: 2200, currency: 'KRW' }, null);
  assert.deepEqual(n, { title: '(테스트) 맹고 묶음 결제 ₩2,200', body: '회원 모름 · iOS · 30맹고' });
});

test('결제가 아닌 이벤트는 알리지 않는다', () => {
  for (const type of ['CANCELLATION', 'EXPIRATION', 'UNCANCELLATION', 'BILLING_ISSUE', 'PRODUCT_CHANGE', 'TRANSFER', 'TEST', undefined]) {
    assert.equal(paymentNotice({ type, product_id: 'maengo_premium_monthly' }, user), null, String(type));
  }
});

test('금액 표시: 원화는 소수점 없이, 없거나 0이면 null', () => {
  assert.equal(priceLabel(3800, 'KRW'), '₩3,800');
  assert.equal(priceLabel(3800, null), '₩3,800');
  assert.equal(priceLabel(2.99, 'USD'), 'US$2.99');
  assert.equal(priceLabel(0, 'KRW'), null);
  assert.equal(priceLabel(null, 'KRW'), null);
  assert.equal(priceLabel(5, 'XX!'), '5 XX!');
});
