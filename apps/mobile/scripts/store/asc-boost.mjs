// App Store Connect 핫부스터 구독 만들기(BILLING.md '핫부스터', 2026-12-01). node asc-boost.mjs [--shot <심사용 화면 png>] [--submit]
// 정가 Premium과 '따로' 구독 그룹(맹고 Premium 할인)에 maengo_premium_monthly_boost(1개월, ₩1,900, 무료 체험 없음)를 만든다.
// 2026-12-08부터 기본 ₩3,800 + 첫 달 ₩1,900 유입 혜택(boost-first-month.mjs). 이 스크립트는 가격이 없는 나라에만 넣어서 다시 돌려도 되돌리지 않는다.
// 같은 그룹에 두면 아이폰 설정 > 구독에서 정가 구독자도 ₩1,900으로 갈아탈 수 있어서 따로 둔다(사용자 2026-12-01 '따로 그룹').
// 이미 있는 것은 건너뛴다(여러 번 돌려도 된다). --shot은 심사용 화면, --submit은 심사 제출(운영에 핫부스터 화면이 배포된 뒤에 낸다).
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { asc, APP_ID } from "./stores.mjs";

const GROUP = { referenceName: "맹고 Premium 할인", name: "맹고 Premium" };
const BOOST = {
  productId: "maengo_premium_monthly_boost",
  name: "맹고 Premium 할인 가격",
  description: "결과 알림, 이번 주 리포트 전부, 지난 소식 듣기",
  krw: 1900,
  reviewNote: [
    "Discounted Premium monthly subscription: KRW 1,900/month, no free trial. It unlocks the same Premium features as maengo_premium_monthly (result alerts for this week's economic schedule, the full weekly report with deep-research audio, unlimited past briefings).",
    "It is a one-time, 2-hour offer for free users who have never subscribed. It is in its own subscription group so that existing subscribers are not offered this price.",
    "How to see it: sign in with Apple (a new account is a free user), then tap the 리포트 (Report) tab at the bottom. A popup slides up from the bottom with a 2-hour countdown. Tap '월 1,900원으로 지금 시작' to open the Premium page, then tap the purchase button '월 ₩1,900으로 지금 시작'.",
    "The popup also appears after opening the Premium page twice or after listening to briefings on three occasions.",
  ].join("\n"),
};

const rel = (type, id) => ({ data: { type, id } });
const post = (path, type, attributes, relationships) => asc("POST", path, { data: { type, attributes, relationships } });

async function all(path) {
  const out = [];
  let next = path;
  while (next) {
    const r = await asc("GET", next.replace("https://api.appstoreconnect.apple.com", ""));
    out.push(...r.data);
    next = r.links?.next;
  }
  return out;
}

async function boost() {
  let group = (await all(`/v1/apps/${APP_ID}/subscriptionGroups?limit=50`)).find((g) => g.attributes.referenceName === GROUP.referenceName);
  if (!group) {
    group = (await post("/v1/subscriptionGroups", "subscriptionGroups", { referenceName: GROUP.referenceName }, { app: rel("apps", APP_ID) })).data;
    console.log("구독 그룹 만듦", group.id);
  }
  if (!(await all(`/v1/subscriptionGroups/${group.id}/subscriptionGroupLocalizations`)).some((l) => l.attributes.locale === "ko")) {
    await post("/v1/subscriptionGroupLocalizations", "subscriptionGroupLocalizations", { name: GROUP.name, locale: "ko" }, { subscriptionGroup: rel("subscriptionGroups", group.id) });
    console.log("구독 그룹 한국어 이름");
  }

  let sub = (await all(`/v1/subscriptionGroups/${group.id}/subscriptions`)).find((s) => s.attributes.productId === BOOST.productId);
  if (!sub) {
    sub = (
      await post(
        "/v1/subscriptions",
        "subscriptions",
        { name: BOOST.name, productId: BOOST.productId, subscriptionPeriod: "ONE_MONTH", familySharable: false, groupLevel: 1, reviewNote: BOOST.reviewNote },
        { group: rel("subscriptionGroups", group.id) },
      )
    ).data;
    console.log("구독 만듦", sub.id);
  }
  const s = `/v1/subscriptions/${sub.id}`;

  if (!(await all(`${s}/subscriptionLocalizations`)).some((l) => l.attributes.locale === "ko")) {
    await post("/v1/subscriptionLocalizations", "subscriptionLocalizations", { name: BOOST.name, locale: "ko", description: BOOST.description }, { subscription: rel("subscriptions", sub.id) });
    console.log("구독 한국어 이름·설명");
  }

  // 판매 나라는 정가 Premium과 같게(모든 나라, 새 나라도)
  const avail = await asc("GET", `${s}/subscriptionAvailability`).catch(() => null);
  if (!avail?.data) {
    const territories = (await all("/v1/territories?limit=200")).map((t) => t.id);
    await asc("POST", "/v1/subscriptionAvailabilities", {
      data: {
        type: "subscriptionAvailabilities",
        attributes: { availableInNewTerritories: true },
        relationships: { subscription: rel("subscriptions", sub.id), availableTerritories: { data: territories.map((id) => ({ type: "territories", id })) } },
      },
    });
    console.log("판매 나라:", territories.length);
  }

  // 가격: 한국 ₩1,900, 다른 나라는 애플 환산 가격. 무료 체험(유입 혜택)은 넣지 않는다
  const have = new Set((await all(`${s}/prices?limit=200&include=territory`)).map((p) => p.relationships?.territory?.data?.id).filter(Boolean));
  const pts = await all(`${s}/pricePoints?filter[territory]=KOR&limit=200`);
  const kor = pts.find((x) => Number(x.attributes.customerPrice) === BOOST.krw);
  if (!kor) throw new Error(`KOR ₩${BOOST.krw} 가격 없음`);
  const eq = await all(`/v1/subscriptionPricePoints/${kor.id}/equalizations?limit=200&include=territory`);
  const points = [{ id: kor.id, territory: "KOR" }, ...eq.map((p) => ({ id: p.id, territory: p.relationships.territory.data.id }))];
  let added = 0;
  for (const p of points) {
    if (have.has(p.territory)) continue;
    await asc("POST", "/v1/subscriptionPrices", {
      data: {
        type: "subscriptionPrices",
        attributes: { preserveCurrentPrice: false },
        relationships: { subscription: rel("subscriptions", sub.id), subscriptionPricePoint: rel("subscriptionPricePoints", p.id), territory: rel("territories", p.territory) },
      },
    });
    added++;
  }
  console.log(`가격: KOR ₩${kor.attributes.customerPrice}(수익 ₩${kor.attributes.proceeds}), 새로 넣은 나라 ${added}, 전체 ${points.length}`);
  return sub;
}

async function reviewShot(sub, png) {
  // 애플이 받는 크기는 아이폰 화면 크기(예: 1206×2622). 다른 크기는 IMAGE_INCORRECT_DIMENSIONS로 실패한다 → 실패한 건 지우고 다시
  const cur = await asc("GET", `/v1/subscriptions/${sub.id}/appStoreReviewScreenshot`).catch(() => null);
  if (cur?.data && cur.data.attributes.assetDeliveryState?.state !== "FAILED") return console.log("심사용 화면 있음");
  if (cur?.data) {
    await asc("DELETE", `/v1/subscriptionAppStoreReviewScreenshots/${cur.data.id}`);
    console.log("실패한 심사용 화면 지움");
  }
  const file = readFileSync(png);
  const md5 = createHash("md5").update(file).digest("hex");
  const r = (await post("/v1/subscriptionAppStoreReviewScreenshots", "subscriptionAppStoreReviewScreenshots", { fileName: basename(png), fileSize: statSync(png).size }, { subscription: rel("subscriptions", sub.id) })).data;
  for (const op of r.attributes.uploadOperations) {
    const res = await fetch(op.url, { method: op.method, headers: Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value])), body: file.subarray(op.offset, op.offset + op.length) });
    if (!res.ok) throw new Error(`심사용 화면 올리기 실패 ${res.status}`);
  }
  await asc("PATCH", `/v1/subscriptionAppStoreReviewScreenshots/${r.id}`, { data: { type: "subscriptionAppStoreReviewScreenshots", id: r.id, attributes: { uploaded: true, sourceFileChecksum: md5 } } });
  console.log("심사용 화면 올림");
}

const args = process.argv.slice(2);
const sub = await boost();
const shot = args.indexOf("--shot");
if (shot >= 0) await reviewShot(sub, args[shot + 1]);
if (args.includes("--submit")) {
  await asc("POST", "/v1/subscriptionSubmissions", { data: { type: "subscriptionSubmissions", relationships: { subscription: rel("subscriptions", sub.id) } } });
  console.log("심사 제출");
}
const now = await asc("GET", `/v1/subscriptions/${sub.id}`);
console.log("상태:", now.data.attributes.productId, now.data.attributes.state);
