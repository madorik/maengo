// ※ 2026-12-25 인상을 거뒀다(사용자 '1월 1일부터 가격 올린다는거 하지마, 지금 가격 유지시키자'): App Store 예약은 price-2027-cancel.mjs로 지웠고 Play LaunchAgent는 껐다.
//   인자 없이 돌리면 지금 상태 보기로는 그대로 쓸 수 있다. --apply는 다시 올리기로 정했을 때만.
// 2027-01-01 가격 인상(2026-12-19 사용자 '1월부터 4900원으로 인상하자', '스토어 가격도 1월 1일에 바꿔줘', '핫부스터도 가격 올려 2900원', BILLING.md '가격 인상').
// Premium(maengo_premium_monthly)과 핫부스터(maengo_premium_monthly_boost)의 기본 가격 ₩3,800 → ₩4,900, 핫부스터 첫 달 ₩1,900 → ₩2,900(다른 나라는 스토어 환산).
// 이미 구독 중인 사람은 지금 가격 그대로(iOS preserveCurrentPrice, Play 예전 가격 묶음에 둔다 — 옮기지 않는다). 무료 체험 7일은 그대로.
//
// node price-2027.mjs                 → 두 스토어의 지금 상태와 바꿀 것을 보여 주기만 한다
// node price-2027.mjs --ios --apply   → iOS를 2027-01-01 시작으로 예약한다(애플은 앞날 시작을 받는다, 지금 돌려 둔다)
// node price-2027.mjs --play --apply  → Play를 바로 바꾼다. Play는 앞날 예약이 없어 2027-01-01 0시(한국) 전에는 멈춘다(--force로 무시).
//                                       com.mgjeong.maengo-price-2027 LaunchAgent가 1월 1일 0시 1분에 이걸 돌린다
// 여러 번 돌려도 같다(이미 바뀐 것·예약된 것은 건너뛴다).
import { asc, APP_ID, play, PKG } from "./stores.mjs";

const PRODUCTS = ["maengo_premium_monthly", "maengo_premium_monthly_boost"];
const BOOST = "maengo_premium_monthly_boost";
const OFFER_ID = "first-month";
const OLD_KRW = 3800;
const NEW_KRW = 4900;
const OLD_FIRST_KRW = 1900;
const NEW_FIRST_KRW = 2900;
const START = "2027-01-01";
const AT = Date.parse("2027-01-01T00:00:00+09:00");
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const doIos = args.includes("--ios") || !apply;
const doPlay = args.includes("--play") || !apply;
const force = args.includes("--force");
const rel = (type, id) => ({ data: { type, id } });
const stamp = () => new Date().toISOString();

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
  const today = new Date().toISOString().slice(0, 10);
  for (const id of PRODUCTS) {
    const sub = groups.included.find((s) => s.type === "subscriptions" && s.attributes.productId === id);
    if (!sub) throw new Error(`iOS ${id} 없음`);
    const cur = await all(`/v1/subscriptions/${sub.id}/prices?limit=200&include=territory,subscriptionPricePoint`);
    const pointPrice = new Map(cur.included.filter((i) => i.type === "subscriptionPricePoints").map((i) => [i.id, Number(i.attributes.customerPrice)]));
    // 나라마다 지금 가격(시작한 것 중 마지막)과 앞으로 시작할 가격
    const now = new Map();
    const future = new Map();
    for (const p of cur.data) {
      const t = p.relationships.territory.data.id;
      const start = p.attributes.startDate;
      if (start && start > today) {
        future.set(t, { start, krw: pointPrice.get(p.relationships.subscriptionPricePoint.data.id) });
        continue;
      }
      const prev = now.get(t);
      if (!prev || (start ?? "") > (prev.start ?? "")) now.set(t, { point: p.relationships.subscriptionPricePoint.data.id, start });
    }
    const korNow = pointPrice.get(now.get("KOR")?.point);
    const booked = [...future].filter(([, f]) => f.start === START).map(([t]) => t);
    console.log(`[iOS] ${id} ${sub.attributes.state}: 나라 ${now.size}곳, KOR 지금 ₩${korNow}, ${START}에 시작할 가격 ${booked.length}곳(KOR ${future.get("KOR")?.krw ?? "없음"})`);

    if (apply) {
      const newPts = await pointsFor(sub.id, NEW_KRW);
      let n = 0;
      for (const [t, point] of newPts) {
        if (!now.has(t) || booked.includes(t)) continue;
        await asc("POST", "/v1/subscriptionPrices", {
          data: {
            type: "subscriptionPrices",
            attributes: { startDate: START, preserveCurrentPrice: true },
            relationships: { subscription: rel("subscriptions", sub.id), subscriptionPricePoint: rel("subscriptionPricePoints", point), territory: rel("territories", t) },
          },
        });
        n++;
      }
      console.log(`[iOS] ${id} 기본 가격 ₩${NEW_KRW}(${START}부터, 지금 구독자는 그대로): ${n}곳 예약`);
    }

    if (id !== BOOST) continue;
    // 핫부스터 첫 달(유입 혜택): 지금 ₩1,900 혜택은 START에 끝내고, START부터 ₩2,900 혜택
    const intro = await all(`/v1/subscriptions/${sub.id}/introductoryOffers?limit=200&include=territory,subscriptionPricePoint`);
    const introPrice = new Map(intro.included.filter((i) => i.type === "subscriptionPricePoints").map((i) => [i.id, Number(i.attributes.customerPrice)]));
    const offers = intro.data.map((o) => ({
      id: o.id,
      t: o.relationships?.territory?.data?.id,
      start: o.attributes.startDate,
      end: o.attributes.endDate,
      krw: introPrice.get(o.relationships?.subscriptionPricePoint?.data?.id),
    }));
    const korOffers = offers.filter((o) => o.t === "KOR").map((o) => `₩${o.krw} ${o.start ?? "-"}~${o.end ?? "-"}`);
    console.log(`[iOS] ${id} 유입 혜택 ${offers.length}개, KOR: ${korOffers.join(", ") || "없음"}`);
    if (!apply) continue;
    const newFirst = await pointsFor(sub.id, NEW_FIRST_KRW);
    let ended = 0;
    let made = 0;
    for (const [t, point] of newFirst) {
      const mine = offers.filter((o) => o.t === t);
      if (!mine.length) continue; // 혜택이 없던 나라는 만들지 않는다
      if (mine.some((o) => o.start === START)) continue; // 이미 예약됨
      // 끝이 없는(또는 START 뒤에 끝나는) 지금 혜택을 START에 끝낸다. 애플이 겹친다고 하면 하루 앞(12-31)에 끝낸다
      for (const o of mine.filter((o) => !o.end || o.end > START)) {
        try {
          await asc("PATCH", `/v1/subscriptionIntroductoryOffers/${o.id}`, { data: { type: "subscriptionIntroductoryOffers", id: o.id, attributes: { endDate: START } } });
        } catch (e) {
          console.log(`[iOS] ${t} 혜택 끝 ${START} 실패 → 2026-12-31: ${String(e.message).slice(0, 160)}`);
          await asc("PATCH", `/v1/subscriptionIntroductoryOffers/${o.id}`, { data: { type: "subscriptionIntroductoryOffers", id: o.id, attributes: { endDate: "2026-12-31" } } });
        }
        ended++;
      }
      await asc("POST", "/v1/subscriptionIntroductoryOffers", {
        data: {
          type: "subscriptionIntroductoryOffers",
          attributes: { duration: "ONE_MONTH", offerMode: "PAY_AS_YOU_GO", numberOfPeriods: 1, startDate: START },
          relationships: { subscription: rel("subscriptions", sub.id), territory: rel("territories", t), subscriptionPricePoint: rel("subscriptionPricePoints", point) },
        },
      });
      made++;
    }
    console.log(`[iOS] ${id} 첫 달 ₩${OLD_FIRST_KRW} 혜택 끝냄 ${ended}개, ₩${NEW_FIRST_KRW} 혜택(${START}부터) ${made}곳`);
  }
}

/** 한국 ₩krw의 구글 환산 나라별 가격 */
async function converted(krw) {
  const conv = await play("POST", "/pricing:convertRegionPrices", { price: { currencyCode: "KRW", units: String(krw) } });
  const map = new Map(Object.values(conv.convertedRegionPrices).map((x) => [x.regionCode, x.price]));
  map.set("KR", { currencyCode: "KRW", units: String(krw) });
  return { map, other: conv.convertedOtherRegionsPrice, rv: `regionsVersion.version=${conv.regionVersion.version}` };
}

async function android() {
  const subs = (await play("GET", "/subscriptions"))?.subscriptions ?? [];
  const early = Date.now() < AT && !force;
  const up = apply && !early ? await converted(NEW_KRW) : null;
  for (const id of PRODUCTS) {
    const sub = subs.find((s) => s.productId === id);
    if (!sub) throw new Error(`Play ${id} 없음`);
    const kr = (b) => Number(b.regionalConfigs.find((r) => r.regionCode === "KR")?.price?.units);
    console.log(`[Play] ${id}: ${sub.basePlans.map((b) => `${b.basePlanId} ${b.state} KR ₩${kr(b)}`).join(", ")}`);
    const todo = sub.basePlans.filter((b) => kr(b) === OLD_KRW);
    if (apply && early) console.log(`[Play] ${id} 아직 2027-01-01 0시(한국) 전이라 멈춤(--force로 무시)`);
    if (up && todo.length) {
      const basePlans = sub.basePlans.map((b) =>
        kr(b) !== OLD_KRW
          ? b
          : {
              ...b,
              regionalConfigs: b.regionalConfigs.map((r) => ({ ...r, price: up.map.get(r.regionCode) ?? r.price })),
              ...(b.otherRegionsConfig && up.other && { otherRegionsConfig: { ...b.otherRegionsConfig, usdPrice: up.other.usdPrice, eurPrice: up.other.eurPrice } }),
            },
      );
      await play("PATCH", `/subscriptions/${id}?updateMask=basePlans&${up.rv}`, { ...sub, basePlans });
      console.log(`[Play] ${stamp()} ${id} 기본 요금제 ${todo.map((b) => b.basePlanId).join(", ")} ₩${NEW_KRW}(지금 구독자는 예전 가격 묶음에 그대로)`);
    }

    if (id !== BOOST) continue;
    for (const b of sub.basePlans) {
      const offers = (await play("GET", `/subscriptions/${id}/basePlans/${b.basePlanId}/offers`))?.subscriptionOffers ?? [];
      const o = offers.find((x) => x.offerId === OFFER_ID);
      if (!o) continue;
      const firstKr = Number(o.phases?.[0]?.regionalConfigs?.find((r) => r.regionCode === "KR")?.price?.units);
      console.log(`[Play] ${id}/${b.basePlanId} 혜택 ${OFFER_ID} ${o.state}: 첫 달 KR ₩${firstKr}`);
      if (!apply || early || firstKr !== OLD_FIRST_KRW) continue;
      const first = await converted(NEW_FIRST_KRW);
      const phases = o.phases.map((ph, i) =>
        i !== 0
          ? ph
          : {
              ...ph,
              regionalConfigs: ph.regionalConfigs.map((r) => ({ regionCode: r.regionCode, price: first.map.get(r.regionCode) ?? r.price })),
              ...(ph.otherRegionsConfig && first.other && { otherRegionsConfig: { otherRegionsPrices: { usdPrice: first.other.usdPrice, eurPrice: first.other.eurPrice } } }),
            },
      );
      await play("PATCH", `/subscriptions/${id}/basePlans/${b.basePlanId}/offers/${OFFER_ID}?updateMask=phases&${first.rv}`, { ...o, packageName: PKG, phases });
      console.log(`[Play] ${stamp()} ${id}/${b.basePlanId} 혜택 ${OFFER_ID} 첫 달 ₩${NEW_FIRST_KRW}`);
    }
  }
}

console.log(`${stamp()} ${apply ? "바꾼다" : "보여 주기만(바꾸려면 --ios 또는 --play와 --apply)"}`);
if (doIos) await ios();
if (doPlay) await android();
