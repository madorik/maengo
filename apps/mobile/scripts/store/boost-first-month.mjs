// 핫부스터를 첫 달만 할인으로 바꾼다(2026-12-08 사용자 '지금 핫부스터 1900원 첫달만 하게 하자', BILLING.md '핫부스터').
// node boost-first-month.mjs           → 무엇을 바꿀지 보여 주기만 한다
// node boost-first-month.mjs --apply   → 바꾼다(웹이 스토어의 첫 달 가격을 읽는 판으로 배포된 뒤에)
//
// iOS(구독 그룹 '맹고 Premium 할인'의 maengo_premium_monthly_boost):
//   1) 기본 가격 ₩1,900 → ₩3,800(정가 Premium과 같음, 다른 나라는 애플 환산). 이미 구독 중인 사람은 지금 가격 그대로(preserveCurrentPrice)
//   2) 유입 혜택 '사용한 만큼 지불' 1개월 1번 ₩1,900(다른 나라는 지금 ₩1,900 환산 가격 그대로). 이 그룹을 처음 구독하는 사람만 받는다
// Play(maengo_premium_monthly_boost, 기본 요금제 monthly):
//   1) 기본 요금제 ₩1,900 → ₩3,800(구글 환산). Play는 이미 구독 중인 사람을 예전 가격 묶음에 그대로 둔다(옮기지 않음 — 2명, 그 가격으로 계속이라고 보고 샀다)
//   2) 혜택 first-month: 1개월 1번 ₩1,900(지금 기본 요금제의 나라별 가격 그대로), 이 구독을 산 적 없는 사람만
// 순서: 기본 가격을 먼저 올리고 첫 달 할인을 붙인다(첫 달 가격이 기본 가격보다 싸야 한다). 둘 사이 몇 초는 ₩3,800만 보인다.
import { asc, APP_ID, play, PKG } from "./stores.mjs";

const ID = "maengo_premium_monthly_boost";
const BASE_PLAN = "monthly";
const OFFER_ID = "first-month";
const NEW_KRW = 3800;
const FIRST_KRW = 1900;
const apply = process.argv.includes("--apply");
/** iOS 가격·유입 혜택 시작 날. 승인된 구독의 가격은 내일부터만 바꿀 수 있다(2026-12-08 "must be on or after 2026-12-09"). --start YYYY-MM-DD로 바꿀 수 있다 */
const START = process.argv.includes("--start") ? process.argv[process.argv.indexOf("--start") + 1] : new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const rel = (type, id) => ({ data: { type, id } });

async function all(path) {
  const out = [];
  const inc = [];
  let next = path;
  while (next) {
    const r = await asc("GET", next.replace("https://api.appstoreconnect.apple.com", ""));
    out.push(...r.data);
    inc.push(...(r.included ?? []));
    next = r.links?.next;
  }
  return { data: out, included: inc };
}

/** 한국 가격 점과 애플 환산 점(나라 → 가격 점 id) */
async function pointsFor(subId, krw) {
  const pts = (await all(`/v1/subscriptions/${subId}/pricePoints?filter[territory]=KOR&limit=200`)).data;
  const kor = pts.find((x) => Number(x.attributes.customerPrice) === krw);
  if (!kor) throw new Error(`KOR ₩${krw} 가격 점 없음`);
  const eq = (await all(`/v1/subscriptionPricePoints/${kor.id}/equalizations?limit=200&include=territory`)).data;
  return new Map([["KOR", kor.id], ...eq.map((p) => [p.relationships.territory.data.id, p.id])]);
}

async function ios() {
  const groups = await all(`/v1/apps/${APP_ID}/subscriptionGroups?limit=50&include=subscriptions`);
  const sub = groups.included.find((s) => s.type === "subscriptions" && s.attributes.productId === ID);
  if (!sub) throw new Error("iOS 핫부스터 구독 없음");
  // 지금 가격(나라 → 가격 점). 앞으로 시작할 가격이 이미 있으면 멈춘다(두 번 돌리지 않게)
  const cur = await all(`/v1/subscriptions/${sub.id}/prices?limit=200&include=territory,subscriptionPricePoint`);
  const today = new Date().toISOString().slice(0, 10);
  const future = cur.data.filter((p) => p.attributes.startDate && p.attributes.startDate > today);
  // 나라를 같이 받아야 relationships.territory.data가 온다(없으면 이미 있는 나라를 못 건너뛴다, 2026-12-08 "There is an future intro offer with same country")
  const intro = (await all(`/v1/subscriptions/${sub.id}/introductoryOffers?limit=200&include=territory`)).data;
  const now = new Map();
  for (const p of cur.data) {
    if (p.attributes.startDate && p.attributes.startDate > today) continue;
    const t = p.relationships.territory.data.id;
    const prev = now.get(t);
    if (!prev || (p.attributes.startDate ?? "") > (prev.start ?? "")) now.set(t, { point: p.relationships.subscriptionPricePoint.data.id, start: p.attributes.startDate });
  }
  const newPts = await pointsFor(sub.id, NEW_KRW);
  const korNow = cur.included.find((i) => i.type === "subscriptionPricePoints" && i.id === now.get("KOR")?.point)?.attributes.customerPrice;
  console.log(`[iOS] ${ID} ${sub.attributes.state}: 나라 ${now.size}곳, KOR 지금 ₩${korNow}, 바꿀 가격 점 ${newPts.size}곳(${START}부터), 유입 혜택 ${intro.length}개, 앞으로 시작할 가격 ${future.length}개`);
  if ((Number(korNow) === NEW_KRW || future.length >= now.size) && intro.length >= now.size) return console.log("[iOS] 이미 바뀜(또는 예약됨), 건너뜀");
  if (!apply) return;

  // 1) 기본 가격 ₩3,800(지금 구독자는 지금 가격 그대로)
  let n = 0;
  const booked = new Set(future.map((p) => p.relationships.territory.data.id));
  for (const [t, point] of newPts) {
    if (!now.has(t) || booked.has(t)) continue;
    await asc("POST", "/v1/subscriptionPrices", {
      data: {
        type: "subscriptionPrices",
        // 승인된 구독은 첫 가격을 다시 만들 수 없어 시작 날(내일)을 준다(2026-12-08 "Initial price cannot be created again after subscription is approved")
        attributes: { startDate: START, preserveCurrentPrice: true },
        relationships: { subscription: rel("subscriptions", sub.id), subscriptionPricePoint: rel("subscriptionPricePoints", point), territory: rel("territories", t) },
      },
    });
    n++;
  }
  console.log(`[iOS] 기본 가격 ₩${NEW_KRW}(${START}부터): ${n}곳`);

  // 2) 유입 혜택: 1개월 1번, 지금 가격 점(₩1,900 환산) 그대로
  let m = 0;
  for (const [t, { point }] of now) {
    if (intro.some((o) => o.relationships?.territory?.data?.id === t)) continue;
    await asc("POST", "/v1/subscriptionIntroductoryOffers", {
      data: {
        type: "subscriptionIntroductoryOffers",
        attributes: { duration: "ONE_MONTH", offerMode: "PAY_AS_YOU_GO", numberOfPeriods: 1, startDate: START },
        relationships: { subscription: rel("subscriptions", sub.id), territory: rel("territories", t), subscriptionPricePoint: rel("subscriptionPricePoints", point) },
      },
    });
    m++;
  }
  console.log(`[iOS] 첫 달 ₩${FIRST_KRW} 유입 혜택(${START}부터): ${m}곳`);
}

async function android() {
  const sub = ((await play("GET", "/subscriptions"))?.subscriptions ?? []).find((s) => s.productId === ID);
  const base = sub?.basePlans.find((b) => b.basePlanId === BASE_PLAN);
  if (!base) throw new Error("Play 핫부스터 기본 요금제 없음");
  const krNow = base.regionalConfigs.find((r) => r.regionCode === "KR")?.price?.units;
  const offers = (await play("GET", `/subscriptions/${ID}/basePlans/${BASE_PLAN}/offers`))?.subscriptionOffers ?? [];
  const offer = offers.find((o) => o.offerId === OFFER_ID);
  const conv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: String(NEW_KRW) } });
  const rv = `regionsVersion.version=${conv.regionVersion.version}`;
  const newPrice = new Map(Object.values(conv.convertedRegionPrices).map((x) => [x.regionCode, x.price]));
  newPrice.set("KR", { currencyCode: "KRW", units: String(NEW_KRW) });
  console.log(`[Play] ${ID}/${BASE_PLAN} ${base.state}: 나라 ${base.regionalConfigs.length}곳, KR 지금 ₩${krNow}, 혜택 ${offer ? `${offer.offerId} ${offer.state}` : "없음"}`);
  if (Number(krNow) === NEW_KRW && offer?.state === "ACTIVE") return console.log("[Play] 이미 바뀜, 건너뜀");
  if (!apply) return;

  // 첫 달 가격: ₩1,900의 구글 환산 가격(기본 요금제를 먼저 올린 뒤 다시 돌려도 ₩1,900으로 맞게, 2026-12-08)
  const fconv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: String(FIRST_KRW) } });
  const fmap = new Map(Object.values(fconv.convertedRegionPrices).map((x) => [x.regionCode, x.price]));
  fmap.set("KR", { currencyCode: "KRW", units: String(FIRST_KRW) });
  const firstPrice = base.regionalConfigs.filter((r) => fmap.has(r.regionCode)).map((r) => ({ regionCode: r.regionCode, price: fmap.get(r.regionCode) }));
  const firstOther = base.otherRegionsConfig && fconv.convertedOtherRegionsPrice;

  // 1) 기본 요금제 ₩3,800(지금 구독자는 예전 가격 묶음에 남는다)
  if (Number(krNow) !== NEW_KRW) {
    const basePlans = sub.basePlans.map((b) =>
      b.basePlanId !== BASE_PLAN
        ? b
        : {
            ...b,
            regionalConfigs: b.regionalConfigs.map((r) => ({ ...r, price: newPrice.get(r.regionCode) ?? r.price })),
            ...(b.otherRegionsConfig && conv.convertedOtherRegionsPrice && { otherRegionsConfig: { ...b.otherRegionsConfig, usdPrice: conv.convertedOtherRegionsPrice.usdPrice, eurPrice: conv.convertedOtherRegionsPrice.eurPrice } }),
          },
    );
    await play("PATCH", `/subscriptions/${ID}?updateMask=basePlans&${rv}`, { ...sub, basePlans });
    console.log(`[Play] 기본 요금제 ₩${NEW_KRW}`);
  }

  // 2) 혜택 first-month: 1개월 1번 ₩1,900, 이 구독을 산 적 없는 사람만
  let o = offer;
  if (!o) {
    o = await play("POST", `/subscriptions/${ID}/basePlans/${BASE_PLAN}/offers?offerId=${OFFER_ID}&${rv}`, {
      packageName: PKG,
      productId: ID,
      basePlanId: BASE_PLAN,
      offerId: OFFER_ID,
      targeting: { acquisitionRule: { scope: { thisSubscription: {} } } },
      phases: [
        {
          recurrenceCount: 1,
          duration: "P1M",
          regionalConfigs: firstPrice.map((x) => ({ regionCode: x.regionCode, price: x.price })),
          // 단계의 다른 나라 가격은 otherRegionsPrices 안에(2026-12-08 바로 넣었다가 INVALID_ARGUMENT)
          ...(firstOther && { otherRegionsConfig: { otherRegionsPrices: { usdPrice: firstOther.usdPrice, eurPrice: firstOther.eurPrice } } }),
        },
      ],
      regionalConfigs: firstPrice.map((x) => ({ regionCode: x.regionCode, newSubscriberAvailability: true })),
      ...(firstOther && { otherRegionsConfig: { otherRegionsNewSubscriberAvailability: true } }),
    });
    console.log(`[Play] 혜택 ${OFFER_ID} 만듦`);
  }
  if (o.state !== "ACTIVE") {
    await play("POST", `/subscriptions/${ID}/basePlans/${BASE_PLAN}/offers/${OFFER_ID}:activate`, {});
    console.log(`[Play] 혜택 ${OFFER_ID} 활성화`);
  }
}

console.log(apply ? "바꾼다" : "보여 주기만(바꾸려면 --apply)");
await ios();
await android();
