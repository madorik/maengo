// 2027-01-01 가격 인상 거두기(2026-12-25 사용자 '1월 1일부터 가격 올린다는거 하지마, 지금 가격 유지시키자. 비용 세이브됐잖아').
// price-2027.mjs --ios --apply가 2026-12-19에 App Store에 걸어 둔 것을 되돌린다:
//   - 두 상품(maengo_premium_monthly·maengo_premium_monthly_boost)의 2027-01-01 시작 기본 가격(₩4,900, 다른 나라는 애플 환산)을 지운다 → 지금 가격(₩3,800)이 이어진다
//   - 핫부스터 첫 달 혜택: 2027-01-01부터 걸어 둔 ₩2,900 혜택을 지우고, 2027-01-01(또는 2026-12-31)에 끝나게 해 둔 ₩1,900 혜택의 끝 날짜를 없앤다
// Play는 앞날 예약이 없어 스토어에 걸린 것이 없다(1월 1일에 바꾸려던 LaunchAgent com.mgjeong.maengo-price-2027을 꺼서 ~/.maengo/disabled로 옮겼다).
//
// node price-2027-cancel.mjs          → 지울 것·고칠 것을 보여 주기만 한다
// node price-2027-cancel.mjs --apply  → 되돌린다(여러 번 돌려도 같다)
import { asc, APP_ID } from "./stores.mjs";

const PRODUCTS = ["maengo_premium_monthly", "maengo_premium_monthly_boost"];
const BOOST = "maengo_premium_monthly_boost";
const START = "2027-01-01";
const OLD_FIRST_KRW = 1900;
const NEW_FIRST_KRW = 2900;
const apply = process.argv.includes("--apply");
// --only=KOR처럼 나라 하나만(먼저 한국에서 해 보고 나머지를 돌릴 때)
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const mine = (t) => !only || t === only;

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

const priceOf = (included) => new Map(included.filter((i) => i.type === "subscriptionPricePoints").map((i) => [i.id, Number(i.attributes.customerPrice)]));

console.log(`${new Date().toISOString()} ${apply ? "되돌린다" : "보여 주기만(되돌리려면 --apply)"}`);
const groups = await all(`/v1/apps/${APP_ID}/subscriptionGroups?limit=50&include=subscriptions`);
for (const id of PRODUCTS) {
  const sub = groups.included.find((s) => s.type === "subscriptions" && s.attributes.productId === id);
  if (!sub) throw new Error(`iOS ${id} 없음`);
  const cur = await all(`/v1/subscriptions/${sub.id}/prices?limit=200&include=territory,subscriptionPricePoint`);
  const pp = priceOf(cur.included);
  const booked = cur.data.filter((p) => p.attributes.startDate === START && mine(p.relationships.territory.data.id));
  const kor = booked.find((p) => p.relationships.territory.data.id === "KOR");
  console.log(`[iOS] ${id}: ${START} 시작 가격 ${booked.length}곳(KOR ${kor ? `₩${pp.get(kor.relationships.subscriptionPricePoint.data.id)}` : "없음"})`);
  if (apply) {
    let n = 0;
    for (const p of booked) {
      await asc("DELETE", `/v1/subscriptionPrices/${p.id}`);
      n++;
    }
    console.log(`[iOS] ${id}: ${START} 시작 가격 ${n}곳 지움`);
  }

  if (id !== BOOST) continue;
  const intro = await all(`/v1/subscriptions/${sub.id}/introductoryOffers?limit=200&include=territory,subscriptionPricePoint`);
  const ip = priceOf(intro.included);
  const offers = intro.data.map((o) => ({
    id: o.id,
    t: o.relationships?.territory?.data?.id,
    start: o.attributes.startDate,
    end: o.attributes.endDate,
    point: o.relationships?.subscriptionPricePoint?.data?.id,
    krw: ip.get(o.relationships?.subscriptionPricePoint?.data?.id),
  })).filter((o) => mine(o.t));
  // 2027-01-01부터 걸어 둔 새 혜택(한국 ₩2,900, 다른 나라는 환산값)과 그날 끝나게 해 둔 지금 혜택
  const newOnes = offers.filter((o) => o.start === START);
  const ending = offers.filter((o) => o.start !== START && (o.end === START || o.end === "2026-12-31"));
  const korNew = newOnes.find((o) => o.t === "KOR");
  const korOld = ending.find((o) => o.t === "KOR");
  console.log(`[iOS] ${id} 첫 달 혜택: ${START}부터 새 혜택 ${newOnes.length}개(KOR ₩${korNew?.krw ?? "-"}), 끝 날짜 걸린 지금 혜택 ${ending.length}개(KOR ₩${korOld?.krw ?? "-"} ~${korOld?.end ?? "-"})`);
  if (korNew && korNew.krw !== NEW_FIRST_KRW) throw new Error(`KOR 새 혜택이 ₩${korNew.krw}라 멈춤(₩${NEW_FIRST_KRW}이어야 함)`);
  if (korOld && korOld.krw !== OLD_FIRST_KRW) throw new Error(`KOR 지금 혜택이 ₩${korOld.krw}라 멈춤(₩${OLD_FIRST_KRW}이어야 함)`);
  if (!apply) continue;
  // 새 혜택을 먼저 지워야 지금 혜택의 끝을 풀어도 겹치지 않는다
  let del = 0;
  for (const o of newOnes) {
    await asc("DELETE", `/v1/subscriptionIntroductoryOffers/${o.id}`);
    del++;
  }
  let open = 0;
  let made = 0;
  for (const o of ending) {
    try {
      await asc("PATCH", `/v1/subscriptionIntroductoryOffers/${o.id}`, { data: { type: "subscriptionIntroductoryOffers", id: o.id, attributes: { endDate: null } } });
      open++;
    } catch (e) {
      // 끝 날짜를 못 없애면 그 날짜부터 같은 가격 혜택을 끝 없이 하나 더 건다(첫 달 할인이 끊기지 않게)
      console.log(`[iOS] ${o.t} 끝 날짜 없애기 실패 → ${o.end}부터 같은 가격 혜택: ${String(e.message).slice(0, 160)}`);
      await asc("POST", "/v1/subscriptionIntroductoryOffers", {
        data: {
          type: "subscriptionIntroductoryOffers",
          attributes: { duration: "ONE_MONTH", offerMode: "PAY_AS_YOU_GO", numberOfPeriods: 1, startDate: o.end },
          relationships: { subscription: { data: { type: "subscriptions", id: sub.id } }, territory: { data: { type: "territories", id: o.t } }, subscriptionPricePoint: { data: { type: "subscriptionPricePoints", id: o.point } } },
        },
      });
      made++;
    }
  }
  console.log(`[iOS] ${id} 첫 달 혜택: 새 혜택 ${del}개 지움, 지금 혜택 ${open}개 끝 날짜 없앰, 끝 날짜부터 같은 가격 혜택 ${made}개`);
}
