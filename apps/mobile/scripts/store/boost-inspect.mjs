// 핫부스터 상품의 지금 상태를 읽기만 한다(2026-12-08 첫 달만 할인 바꾸기 전후 확인). node boost-inspect.mjs
import { asc, APP_ID, play } from "./stores.mjs";
const ID = "maengo_premium_monthly_boost";

const subs = (await asc("GET", `/v1/apps/${APP_ID}/subscriptionGroups?limit=50&include=subscriptions`)).included ?? [];
const sub = subs.find((s) => s.type === "subscriptions" && s.attributes.productId === ID);
console.log("[iOS]", sub?.attributes.productId, sub?.attributes.state);
if (sub) {
  const prices = await asc("GET", `/v1/subscriptions/${sub.id}/prices?filter[territory]=KOR&include=subscriptionPricePoint,territory&limit=10`);
  for (const p of prices.data) {
    const pt = prices.included.find((i) => i.type === "subscriptionPricePoints" && i.id === p.relationships.subscriptionPricePoint.data.id);
    console.log("  KOR 가격", pt?.attributes.customerPrice, "시작", p.attributes.startDate ?? "지금", "preserve", p.attributes.preserved);
  }
  const intro = await asc("GET", `/v1/subscriptions/${sub.id}/introductoryOffers?limit=200&include=territory,subscriptionPricePoint`);
  const kor = intro.data.filter((o) => o.relationships.territory?.data?.id === "KOR");
  console.log("  유입 혜택 수", intro.data.length, "KOR", kor.map((o) => `${o.attributes.offerMode} ${o.attributes.duration} x${o.attributes.numberOfPeriods}`).join(", ") || "없음");
}

const ps = (await play("GET", "/subscriptions"))?.subscriptions ?? [];
const p = ps.find((s) => s.productId === ID);
for (const b of p?.basePlans ?? []) {
  const kr = b.regionalConfigs.find((r) => r.regionCode === "KR");
  console.log("[Play]", ID, b.basePlanId, b.state, "KR", kr?.price?.units, kr?.price?.currencyCode);
  const offers = (await play("GET", `/subscriptions/${ID}/basePlans/${b.basePlanId}/offers`))?.subscriptionOffers ?? [];
  for (const o of offers) console.log("  혜택", o.offerId, o.state, JSON.stringify(o.phases.map((ph) => ({ d: ph.duration, n: ph.recurrenceCount, kr: ph.regionalConfigs.find((r) => r.regionCode === "KR") }))));
}
