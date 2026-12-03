// Play 쿠폰 할인 만들기(2026-12-03 사용자 'SNS에 공유하고 50% 할인 쿠폰 받기', BILLING.md '쿠폰'). node play-coupon.mjs
// 정가 구독 maengo_premium_monthly의 기본 요금제 monthly(₩3,800)에 혜택 coupon-half-1m: 첫 달만 50%(한국 ₩1,900), 둘째 달부터 기본 요금제 가격.
// 대상은 개발자가 정한다(targeting 없음 = developer determined): 앱이 쿠폰이 있는 사람에게만 이 혜택(태그 coupon50)으로 결제한다.
// 할인은 모든 지역에 relativeDiscount 0.5로 건다(지역 가격의 반). free-trial-7d 혜택·핫부스터 상품은 건드리지 않는다.
// 이미 있으면 만들기는 건너뛰고 활성화만 맞춘다(여러 번 돌려도 된다).
import { play, PKG } from "./stores.mjs";

const PRODUCT = "maengo_premium_monthly";
const BASE = "monthly";
const OFFER = "coupon-half-1m";
const TAG = "coupon50";
// RevenueCat SDK가 일반 결제(purchasePackage의 defaultOption)에서 이 혜택을 저절로 고르지 않게(개발자가 정하는 혜택은 모두에게 내려온다).
// 이 태그가 없으면 체험을 못 받는 예전 구독자의 정가 결제가 첫 달 50%로 바뀔 수 있다(RevenueCat 문서 'rc-ignore-offer')
const TAGS = [TAG, "rc-ignore-offer"];
const DISCOUNT = 0.5;

const sub = await play("GET", `/subscriptions/${PRODUCT}`);
const base = sub.basePlans.find((b) => b.basePlanId === BASE);
if (!base) throw new Error(`기본 요금제 ${BASE}가 없다`);
const regionCodes = base.regionalConfigs.map((r) => r.regionCode);

const offers = (await play("GET", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers`))?.subscriptionOffers ?? [];
let offer = offers.find((o) => o.offerId === OFFER);
if (!offer) {
  // 나라 목록 버전(만들기에 꼭 필요). 환산 API가 알려 주는 지금 버전을 쓴다
  const conv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: "3800" } });
  const rv = `regionsVersion.version=${conv.regionVersion.version}`;
  offer = await play("POST", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers?offerId=${OFFER}&${rv}`, {
    packageName: PKG,
    productId: PRODUCT,
    basePlanId: BASE,
    offerId: OFFER,
    offerTags: TAGS.map((tag) => ({ tag })),
    phases: [
      {
        recurrenceCount: 1,
        duration: "P1M",
        regionalConfigs: regionCodes.map((regionCode) => ({ regionCode, relativeDiscount: DISCOUNT })),
        ...(base.otherRegionsConfig && { otherRegionsConfig: { relativeDiscount: DISCOUNT } }),
      },
    ],
    regionalConfigs: regionCodes.map((regionCode) => ({ regionCode, newSubscriberAvailability: true })),
    ...(base.otherRegionsConfig && { otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true } }),
  });
  console.log("쿠폰 혜택 만듦:", OFFER);
}
const have = (offer.offerTags ?? []).map((t) => t.tag);
if (TAGS.some((t) => !have.includes(t))) {
  const conv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: "3800" } });
  offer = await play("PATCH", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${OFFER}?updateMask=offerTags&regionsVersion.version=${conv.regionVersion.version}`, {
    ...offer,
    offerTags: TAGS.map((tag) => ({ tag })),
  });
  console.log("쿠폰 혜택 태그:", TAGS.join(","));
}
if (offer.state !== "ACTIVE") {
  await play("POST", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${OFFER}:activate`, {});
  console.log("쿠폰 혜택 활성화:", OFFER);
}

const now = await play("GET", `/subscriptions/${PRODUCT}/basePlans/${BASE}/offers/${OFFER}`);
const kr = now.phases?.[0]?.regionalConfigs?.find((r) => r.regionCode === "KR");
const krBase = base.regionalConfigs.find((r) => r.regionCode === "KR")?.price?.units;
console.log(" ", OFFER, now.state, "태그", (now.offerTags ?? []).map((t) => t.tag).join(","), "대상", now.targeting ? JSON.stringify(now.targeting) : "개발자 결정");
console.log("  한국: 기본 ₩" + krBase, "→ 첫 달", kr?.relativeDiscount != null ? `₩${Math.round(Number(krBase) * (1 - kr.relativeDiscount))} (relativeDiscount ${kr.relativeDiscount})` : JSON.stringify(kr));
