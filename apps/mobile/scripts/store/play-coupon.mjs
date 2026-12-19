// Play 쿠폰 할인 만들기(2026-12-03 사용자 'SNS에 공유하고 50% 할인 쿠폰 받기', 2026-12-19 '한달 무료 쿠폰이라던가 50% 쿠폰', BILLING.md '쿠폰'). node play-coupon.mjs
// 정가 구독 maengo_premium_monthly의 기본 요금제 monthly에 혜택 둘(core/plans COUPON_BENEFITS의 playOfferId·playOfferTag):
//   coupon-half-1m  첫 달만 50%(모든 지역에 relativeDiscount 0.5 = 지역 가격의 반, 한국 ₩3,800 → ₩1,900, 1월 ₩4,900 → ₩2,450), 태그 coupon50
//   coupon-free-1m  첫 달 무료(한 달 무료 기간), 태그 coupon100
// 대상은 개발자가 정한다(targeting 없음 = developer determined): 앱이 쿠폰이 있는 사람에게만 그 태그의 혜택으로 결제한다(lib/native/billing.ts buyWithCoupon).
// 태그 rc-ignore-offer: RevenueCat SDK가 일반 결제(purchasePackage의 defaultOption)에서 이 혜택을 저절로 고르지 않게(개발자가 정하는 혜택은 모두에게 내려온다.
// 이 태그가 없으면 체험을 못 받는 예전 구독자의 정가 결제가 쿠폰 가격으로 바뀔 수 있다, RevenueCat 문서 'rc-ignore-offer').
// free-trial-7d 혜택·핫부스터 상품은 건드리지 않는다. 이미 있으면 만들기는 건너뛰고 태그·활성화만 맞춘다(여러 번 돌려도 된다).
import { play, PKG } from "./stores.mjs";

const PRODUCT = "maengo_premium_monthly";
const BASE = "monthly";
const OFFERS = [
  { id: "coupon-half-1m", tag: "coupon50", phase: (r) => ({ ...r, relativeDiscount: 0.5 }), other: { relativeDiscount: 0.5 } },
  { id: "coupon-free-1m", tag: "coupon100", phase: (r) => ({ ...r, free: {} }), other: { free: {} } },
];

const sub = await play("GET", `/subscriptions/${PRODUCT}`);
const base = sub.basePlans.find((b) => b.basePlanId === BASE);
if (!base) throw new Error(`기본 요금제 ${BASE}가 없다`);
const regionCodes = base.regionalConfigs.map((r) => r.regionCode);
const krBase = base.regionalConfigs.find((r) => r.regionCode === "KR")?.price?.units;
// 나라 목록 버전(만들기·고치기에 꼭 필요). 환산 API가 알려 주는 지금 버전을 쓴다
const conv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: String(krBase ?? 3800) } });
const rv = `regionsVersion.version=${conv.regionVersion.version}`;

for (const o of OFFERS) {
  const tags = [o.tag, "rc-ignore-offer"];
  const offers = (await play("GET", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers`))?.subscriptionOffers ?? [];
  let offer = offers.find((x) => x.offerId === o.id);
  if (!offer) {
    offer = await play("POST", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers?offerId=${o.id}&${rv}`, {
      packageName: PKG,
      productId: PRODUCT,
      basePlanId: BASE,
      offerId: o.id,
      offerTags: tags.map((tag) => ({ tag })),
      phases: [
        {
          recurrenceCount: 1,
          duration: "P1M",
          regionalConfigs: regionCodes.map((regionCode) => o.phase({ regionCode })),
          ...(base.otherRegionsConfig && { otherRegionsConfig: o.other }),
        },
      ],
      regionalConfigs: regionCodes.map((regionCode) => ({ regionCode, newSubscriberAvailability: true })),
      ...(base.otherRegionsConfig && { otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true } }),
    });
    console.log("쿠폰 혜택 만듦:", o.id);
  }
  const have = (offer.offerTags ?? []).map((t) => t.tag);
  if (tags.some((t) => !have.includes(t))) {
    offer = await play("PATCH", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${o.id}?updateMask=offerTags&${rv}`, { ...offer, offerTags: tags.map((tag) => ({ tag })) });
    console.log("쿠폰 혜택 태그:", o.id, tags.join(","));
  }
  if (offer.state !== "ACTIVE") {
    await play("POST", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${o.id}:activate`, {});
    console.log("쿠폰 혜택 활성화:", o.id);
  }
  const now = await play("GET", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${o.id}`);
  const kr = now.phases?.[0]?.regionalConfigs?.find((r) => r.regionCode === "KR");
  const first = kr?.free ? "무료" : kr?.relativeDiscount != null ? `₩${Math.round(Number(krBase) * (1 - kr.relativeDiscount))} (relativeDiscount ${kr.relativeDiscount})` : JSON.stringify(kr);
  console.log(" ", o.id, now.state, "태그", (now.offerTags ?? []).map((t) => t.tag).join(","), "대상", now.targeting && Object.keys(now.targeting).length ? JSON.stringify(now.targeting) : "개발자 결정", `한국 기본 ₩${krBase} → 첫 달 ${first}`);
}
