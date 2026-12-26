import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appleCouponOffer, archiveLabel, BOOST_PRICE_KRW, couponExtendDays, couponFirstPriceKrw, daysBefore, discountPct, isCouponBenefit, packAmount, planFromRow } from '../plans';

test('n일 전', () => {
  assert.equal(daysBefore('2026-10-03', 6), '2026-09-27');
  assert.equal(daysBefore('2026-03-01', 1), '2026-02-28');
});

test('맹고 묶음 상품 ID', () => {
  assert.equal(packAmount('maengo_pack_10'), 10);
  assert.equal(packAmount('maengo_pack_100:base'), 100);
  assert.equal(packAmount('maengo_pack_500'), null);
  assert.equal(packAmount('maengo_premium_monthly'), null);
});

test('plans 표 한 줄 → PlanLimits', () => {
  const l = planFromRow({ id: 'free', name: 'Free', price_krw: 0, list_price_krw: null, daily_items: 3, audio: false, daily_listens: 1, topic_limit: 5, custom_limit: 0, link_limit: 0, can_buy_maengo: false, archive_days: 7 });
  assert.deepEqual(l, { id: 'free', name: 'Free', priceKrw: 0, listPriceKrw: null, dailyItems: 3, audio: false, dailyListens: 1, topicLimit: 5, customLimit: 0, linkLimit: 0, canBuyMaengo: false, archiveDays: 7 });
});

test('할인율은 내림', () => {
  assert.equal(discountPct({ priceKrw: 3800, listPriceKrw: 5900 }), 35);
  assert.equal(discountPct({ priceKrw: 4100, listPriceKrw: 5900 }), 30);
  assert.equal(discountPct({ priceKrw: 5900, listPriceKrw: null }), 0);
  assert.equal(discountPct({ priceKrw: 5900, listPriceKrw: 5900 }), 0);
});

test('보관 기간 표기: 없으면 무제한, 30일 단위는 개월', () => {
  assert.equal(archiveLabel(null), '무제한');
  assert.equal(archiveLabel(30), '1개월');
  assert.equal(archiveLabel(90), '3개월');
  assert.equal(archiveLabel(180), '6개월');
  assert.equal(archiveLabel(45), '45일');
});

// 핫부스터(2026-12-01): 할인 상품도 Premium 구독, 들은 횟수는 KST 날짜·오전/오후마다 한 번
test('핫부스터: Premium 상품 가르기와 브리핑을 들은 횟수', async () => {
  const { BOOST_PRICE_KRW, BOOST_PRODUCT, discountPct, isPremiumProduct, listenTimes } = await import('../plans');
  assert.equal(isPremiumProduct('maengo_premium_monthly'), true);
  assert.equal(isPremiumProduct(BOOST_PRODUCT), true);
  assert.equal(isPremiumProduct(`${BOOST_PRODUCT}:monthly`), true);
  assert.equal(isPremiumProduct('maengo_pack_10'), false);
  // 정가 5,900원 대비 67%(화면 할인율은 내림, 1,900원)
  assert.equal(discountPct({ priceKrw: BOOST_PRICE_KRW, listPriceKrw: 5900 }), 67);
  // 같은 출근길 브리핑에서 소식 셋 = 한 번, 그날 퇴근길 = 두 번째, 다음 날 아침 = 세 번째(KST)
  assert.equal(listenTimes(['2026-12-01T23:20:00Z', '2026-12-01T23:25:00Z', '2026-12-01T23:30:00Z']), 1);
  assert.equal(listenTimes(['2026-12-01T23:20:00Z', '2026-12-02T08:20:00Z', '2026-12-02T23:10:00Z']), 3);
  assert.equal(listenTimes(['x']), 0);
});

test('핫부스터: 리포트·듣기는 오전/오후마다 한 번, 결제 안 하면 3일 뒤 다시', async () => {
  const { BOOST_AGAIN_DAYS, boostAgainDue, halfDayKey } = await import('../plans');
  assert.equal(halfDayKey(Date.parse('2026-12-02T23:10:00Z')), '2026-12-03am');
  assert.equal(halfDayKey(Date.parse('2026-12-03T03:00:00Z')), '2026-12-03pm');
  const end = '2026-12-01T10:00:00Z';
  assert.equal(boostAgainDue(null, Date.parse('2027-01-01T00:00:00Z')), false);
  assert.equal(boostAgainDue(end, Date.parse(end) + (BOOST_AGAIN_DAYS - 1) * 86_400_000), false);
  assert.equal(boostAgainDue(end, Date.parse(end) + BOOST_AGAIN_DAYS * 86_400_000), true);
});

// 2026-12-26 사용자 '증시 메뉴에도 넣어', '3시간으로 늘려'
test('핫부스터: 증시의 가려진 날은 같은 화면을 다시 연 걸 세지 않고, 시간은 3시간', async () => {
  const { BOOST_HOURS, BOOST_MARKET_OPENS, BOOST_OFF_REASONS, marketOpenKey } = await import('../plans');
  const pm = Date.parse('2026-12-26T06:00:00Z');
  const next = Date.parse('2026-12-26T22:30:00Z');
  assert.equal(marketOpenKey('kospi', '2026-12-22', pm), '2026-12-26pm:kospi/2026-12-22');
  assert.equal(marketOpenKey('kospi', '2026-12-22', pm + 60_000), marketOpenKey('kospi', '2026-12-22', pm));
  assert.notEqual(marketOpenKey('kospi', '2026-12-18', pm), marketOpenKey('kospi', '2026-12-22', pm));
  assert.notEqual(marketOpenKey('nasdaq', '2026-12-22', pm), marketOpenKey('kospi', '2026-12-22', pm));
  assert.notEqual(marketOpenKey('kospi', '2026-12-22', next), marketOpenKey('kospi', '2026-12-22', pm));
  assert.equal(BOOST_MARKET_OPENS, 2);
  assert.equal(BOOST_HOURS, 3);
  assert.equal(BOOST_OFF_REASONS.has('market'), false);
  assert.equal(BOOST_OFF_REASONS.has('anchor'), false);
});

// 2026-12-07: 무료 체험만 하고 결제 없이 끝난 사람도 핫부스터를 받는다. 체험 중(해지 예약 포함)·결제한 적 있으면 안 받는다
test('핫부스터: 받을 수 있는 사람(구독한 적 없음·체험만 하고 끝남)', async () => {
  const { boostAudience, offeredAfterTrial } = await import('../plans');
  const ended = '2026-12-08T03:59:48Z';
  const sub = (status: string, store = 'app_store') => ({ status, store, current_period_end: ended });
  assert.deepEqual(boostAudience(null, []), { kind: 'new' });
  assert.deepEqual(boostAudience(sub('canceled'), ['trial']), { kind: 'trial_ended', endedAt: ended });
  assert.deepEqual(boostAudience(sub('canceled', 'play'), ['trial']), { kind: 'trial_ended', endedAt: ended });
  // 체험 중이면 해지 예약을 걸었어도 아직(끝난 뒤에), 자동 갱신을 켜 둔 체험자도 마찬가지
  assert.equal(boostAudience(sub('trial'), ['trial']), null);
  // 한 번이라도 결제했으면(체험 뒤 결제·바로 결제·기간 종류를 모름) 안 받는다
  assert.equal(boostAudience(sub('canceled'), ['trial', 'normal']), null);
  assert.equal(boostAudience(sub('canceled'), [null]), null);
  assert.equal(boostAudience(sub('active'), ['normal']), null);
  // 결제 기록이 없거나 스토어 구독이 아니면(운영자가 준 Premium 등) 안 받는다
  assert.equal(boostAudience(sub('canceled'), []), null);
  assert.equal(boostAudience(sub('canceled', 'portone'), ['trial']), null);
  // 체험 전에 받았던 권유인지
  assert.equal(offeredAfterTrial('2026-11-30T00:00:00Z', ended), false);
  assert.equal(offeredAfterTrial('2026-12-08T05:00:00Z', ended), true);
  assert.equal(offeredAfterTrial('x', ended), false);
});

test('요금은 DB 값 그대로(2027-01-01 인상은 2026-12-25에 거둠), 핫부스터 첫 달 ₩1,900', () => {
  const row = { id: 'plus' as const, name: 'Premium', price_krw: 3800, list_price_krw: 5900, daily_items: 10, audio: true, daily_listens: 0, topic_limit: 10, custom_limit: 3, link_limit: 3, can_buy_maengo: true, archive_days: 90 };
  assert.equal(planFromRow(row).priceKrw, 3800);
  assert.equal(planFromRow(row).listPriceKrw, 5900);
  assert.equal(discountPct(planFromRow(row)), 35);
  assert.equal(discountPct({ priceKrw: BOOST_PRICE_KRW, listPriceKrw: 5900 }), 67);
});

test('쿠폰: 첫 달 가격(Play는 지금 가격의 반·무료), 아이폰 오퍼 코드 묶음(인상을 거둬 50%는 늘 ₩1,900)', () => {
  assert.equal(couponFirstPriceKrw('first_month_half', 3800), 1900);
  assert.equal(couponFirstPriceKrw('first_month_free', 3800), 0);
  assert.deepEqual(appleCouponOffer('first_month_half'), { key: 'first_month_half', firstPriceKrw: 1900 });
  assert.deepEqual(appleCouponOffer('first_month_free'), { key: 'first_month_free', firstPriceKrw: 0 });
  assert.equal(isCouponBenefit('first_month_free'), true);
  assert.equal(isCouponBenefit('half'), false);
});

test('쿠폰 결제일 미루기: 50%는 15일, 한 달 무료는 다음 달 같은 날까지(한국 날짜, 없는 날은 그 달 끝)', () => {
  assert.equal(couponExtendDays('first_month_half', '2027-01-20T03:00:00Z'), 15);
  assert.equal(couponExtendDays('first_month_free', '2027-01-20T03:00:00Z'), 31);
  assert.equal(couponExtendDays('first_month_free', '2027-02-20T03:00:00Z'), 28);
  // 1월 31일 → 2월 28일
  assert.equal(couponExtendDays('first_month_free', '2027-01-31T03:00:00Z'), 28);
  // 한국 1일 새벽(UTC로는 전날)도 한국 날짜로 센다: 12월 1일 오전 8시 → 1월 1일
  assert.equal(couponExtendDays('first_month_free', '2026-11-30T23:00:00Z'), 31);
  assert.equal(couponExtendDays('first_month_free', 'x'), 30);
});
