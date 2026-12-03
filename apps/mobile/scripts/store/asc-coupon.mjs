// App Store Connect 쿠폰 할인 만들기(2026-12-03 사용자 'SNS에 공유하고 50% 할인 쿠폰 받기', BILLING.md '쿠폰').
// 애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 해서(프로모션 혜택은 지금·예전 구독자만), 오퍼 코드를 쓴다.
// 정가 구독 maengo_premium_monthly(그룹 '맹고 Premium')에 오퍼 코드 '쿠폰 첫 달 50%': 첫 달만 ₩1,900(한국), 둘째 달부터 ₩3,800.
// 새 고객 + 구독이 끝난 고객, 7일 무료 체험(유입 혜택)을 대신한다. 일회용 코드 묶음을 만들어 서버가 쿠폰마다 하나씩 붙인다.
//   node asc-coupon.mjs              오퍼 코드·한국 가격·일회용 코드 500개(없을 때만). 여러 번 돌려도 된다
//   node asc-coupon.mjs --more 500   일회용 코드 묶음을 하나 더(코드가 모자랄 때)
//   node asc-coupon.mjs --values     살아 있는 묶음의 코드 값을 한 줄에 하나씩 표준 출력으로(저장소 안에 파일로 남기지 않는다)
// 심사 제출·다른 상품·가격은 건드리지 않는다.
import { APP_ID, asc, ascToken } from "./stores.mjs";

const PRODUCT = "maengo_premium_monthly";
const OFFER = {
  name: "쿠폰 첫 달 50%",
  customerEligibilities: ["NEW", "EXPIRED"],
  offerEligibility: "REPLACE_INTRO_OFFERS",
  offerMode: "PAY_AS_YOU_GO",
  duration: "ONE_MONTH",
  numberOfPeriods: 1,
};
const KRW = 1900;
const CODES = 500;

const rel = (type, id) => ({ data: { type, id } });
const log = (...a) => console.error(...a); // 표준 출력은 --values 코드 값만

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

async function premium() {
  const group = (await all(`/v1/apps/${APP_ID}/subscriptionGroups?limit=50`)).find((g) => g.attributes.referenceName === "맹고 Premium");
  if (!group) throw new Error("구독 그룹 '맹고 Premium'이 없다");
  const sub = (await all(`/v1/subscriptionGroups/${group.id}/subscriptions`)).find((s) => s.attributes.productId === PRODUCT);
  if (!sub) throw new Error(`${PRODUCT}가 없다`);
  return sub;
}

async function offerCode(sub) {
  let code = (await all(`/v1/subscriptions/${sub.id}/offerCodes?limit=200`)).find((o) => o.attributes.name === OFFER.name);
  if (code) return code;
  const pts = await all(`/v1/subscriptions/${sub.id}/pricePoints?filter[territory]=KOR&limit=200`);
  const kor = pts.find((x) => Number(x.attributes.customerPrice) === KRW);
  if (!kor) throw new Error(`KOR ₩${KRW} 가격 없음`);
  code = (
    await asc("POST", "/v1/subscriptionOfferCodes", {
      data: {
        type: "subscriptionOfferCodes",
        attributes: OFFER,
        relationships: { subscription: rel("subscriptions", sub.id), prices: { data: [{ type: "subscriptionOfferCodePrices", id: "${kor}" }] } },
      },
      included: [
        { type: "subscriptionOfferCodePrices", id: "${kor}", relationships: { territory: rel("territories", "KOR"), subscriptionPricePoint: rel("subscriptionPricePoints", kor.id) } },
      ],
    })
  ).data;
  log(`오퍼 코드 만듦: ${code.id} (KOR ₩${kor.attributes.customerPrice}, 수익 ₩${kor.attributes.proceeds})`);
  return code;
}

/** 가장 먼 만료일: 오늘부터 6개월에서 하루씩 줄여 가며(애플이 거절하면 오류 문구를 보여 준다) */
async function batch(code, n) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + 6);
  let lastErr;
  for (let i = 0; i < 4; i++) {
    const expirationDate = d.toISOString().slice(0, 10);
    try {
      const r = (
        await asc("POST", "/v1/subscriptionOfferCodeOneTimeUseCodes", {
          data: { type: "subscriptionOfferCodeOneTimeUseCodes", attributes: { numberOfCodes: n, expirationDate }, relationships: { offerCode: rel("subscriptionOfferCodes", code.id) } },
        })
      ).data;
      log(`일회용 코드 ${n}개 만듦: ${r.id}, 만료 ${expirationDate}`);
      return r;
    } catch (e) {
      lastErr = e;
      if (!/expir/i.test(e.message)) throw e;
      log(`만료 ${expirationDate} 거절: ${e.message.slice(0, 300)}`);
      d.setUTCDate(d.getUTCDate() - 1);
    }
  }
  throw lastErr;
}

async function values(code) {
  const batches = (await all(`/v1/subscriptionOfferCodes/${code.id}/oneTimeUseCodes?limit=200`)).filter((b) => b.attributes.active !== false);
  let total = 0;
  for (const b of batches) {
    const res = await fetch(`https://api.appstoreconnect.apple.com/v1/subscriptionOfferCodeOneTimeUseCodes/${b.id}/values`, { headers: { authorization: `Bearer ${ascToken()}` } });
    const text = await res.text();
    if (!res.ok) throw new Error(`values ${b.id} → ${res.status}: ${text.slice(0, 300)}`);
    // CSV(머리 줄이 있을 수 있음): 코드 칸만 한 줄에 하나씩(코드는 대문자·숫자 18자리)
    const rows = text.split(/\r?\n/).map((l) => l.split(",")[0].trim().replace(/^"|"$/g, "")).filter((c) => /^[A-Z0-9]{10,}$/.test(c));
    for (const c of rows) process.stdout.write(`${c}\t${b.attributes.expirationDate}\n`);
    total += rows.length;
    log(`묶음 ${b.id}: ${rows.length}개, 만료 ${b.attributes.expirationDate}`);
  }
  log(`코드 합계 ${total}개`);
}

const sub = await premium();
const code = await offerCode(sub);
if (process.argv.includes("--values")) {
  await values(code);
} else {
  const more = process.argv.indexOf("--more");
  const batches = await all(`/v1/subscriptionOfferCodes/${code.id}/oneTimeUseCodes?limit=200`);
  if (more > 0) await batch(code, Number(process.argv[more + 1]) || CODES);
  else if (!batches.length) await batch(code, CODES);
  const now = await asc("GET", `/v1/subscriptionOfferCodes/${code.id}`);
  log(" ", now.data.attributes.name, JSON.stringify({ ...now.data.attributes, name: undefined }));
  for (const b of await all(`/v1/subscriptionOfferCodes/${code.id}/oneTimeUseCodes?limit=200`)) log("  묶음", b.id, JSON.stringify(b.attributes));
}
