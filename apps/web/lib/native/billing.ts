import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { INTRO_ELIGIBILITY_STATUS, Purchases, type PurchasesPackage } from "@revenuecat/purchases-capacitor";
import { BOOST_FIRST_MONTH_SINCE, BOOST_PRODUCT, MAENGO_PACKS, PREMIUM_ENTITLEMENT, PREMIUM_PRODUCT } from "@maengo/core/plans";
import { withBase } from "@/lib/base-path";

// 앱 안 결제(RevenueCat → 애플 인앱 결제·구글 플레이 결제). 웹 브라우저에서는 쓰지 않는다.
// app_user_id는 Supabase 회원 id라 서버(/api/billing/sync, 웹훅)가 같은 사람으로 맞춘다. apps/mobile/BILLING.md
// 플러그인의 네이티브 쪽은 apps/mobile에 같은 버전으로 설치돼 있어야 한다.

function apiKey(): string | undefined {
  const key = (Capacitor.getPlatform() === "ios" ? process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY : process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY)?.trim();
  // RevenueCat Test Store 키(test_…)는 로컬 개발 서버에서만 쓴다. 릴리스 앱은 이 키를 받으면 SDK가 일부러 멈춰서, 운영 빌드에 잘못 들어가도 쓰지 않는다
  if (!key || (key.startsWith("test_") && process.env.NODE_ENV === "production")) return undefined;
  return key;
}

let configuredFor: string | null = null;

async function ready(userId: string) {
  if (configuredFor === userId) return;
  const key = apiKey();
  if (!key) throw new Error("no_store_key");
  if ((await Purchases.isConfigured()).isConfigured) await Purchases.logIn({ appUserID: userId });
  else await Purchases.configure({ apiKey: key, appUserID: userId });
  configuredFor = userId;
}

/**
 * Apple 검색 광고 출처(AdServices 토큰)를 RevenueCat에 넘긴다(iOS만, 2026-11-06). RevenueCat 대시보드에서 Apple Search Ads 연동을 켜 두면
 * 광고 캠페인·키워드별로 설치 뒤 체험·결제가 나뉘어 보인다. 설치 직후 처음 열 때 넘겨야 잡혀서 결제 화면을 열 때가 아니라 앱을 열 때 부른다
 * (SDK가 기기마다 한 번만 보낸다). 앱 1.3의 플러그인(13.6.1)에 이미 있는 기능이라 새 빌드가 필요 없다
 */
export async function collectAdAttribution(userId: string): Promise<void> {
  if (Capacitor.getPlatform() !== "ios" || !apiKey()) return;
  await ready(userId);
  await Purchases.enableAdServicesAttributionTokenCollection();
}

export interface StoreItem {
  pkg: PurchasesPackage;
  productId: string;
  price: string;
  /** 맹고 묶음이면 맹고 수, Premium이면 null */
  maengo: number | null;
  /** 이 사람이 받을 수 있는 무료 체험 일수(스토어 첫 구독 7일 무료, 결정 D3). 없거나 이미 써 봤으면 null */
  trialDays: number | null;
  /** 이 사람이 받을 수 있는 첫 기간 할인 가격(핫부스터 첫 달 ₩1,900, 2026-12-08). 없거나 이미 받았으면 null — 그러면 price가 매달 가격이다 */
  first?: { price: string; krw: number | null } | null;
}

const baseId = (id: string) => id.split(":")[0]!;

const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };

/** 스토어에 걸어 둔 무료 체험(0원 첫 기간) 일수 */
function trialOf(pkg: PurchasesPackage): number | null {
  const intro = pkg.product.introPrice;
  if (!intro || intro.price !== 0) return null;
  return (UNIT_DAYS[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * Math.max(1, intro.cycles) || null;
}

/** 돈을 받는 첫 기간 할인(0원 체험이 아니고 매달 가격보다 싼 첫 가격). 핫부스터 첫 달 ₩1,900 */
function paidIntroOf(pkg: PurchasesPackage): { price: string; krw: number | null } | null {
  const p = pkg.product;
  const intro = p.introPrice;
  if (!intro || intro.price <= 0 || intro.price >= p.price) return null;
  return { price: intro.priceString, krw: p.currencyCode === "KRW" ? intro.price : null };
}

/** iOS는 체험·첫 기간 할인을 이미 받은 사람에게도 상품에 붙어 와서 따로 묻는다(구글은 받을 수 있는 것만 준다) */
async function trialEligible(productId: string): Promise<boolean> {
  if (Capacitor.getPlatform() !== "ios") return true;
  const res = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: [productId] }).catch(() => null);
  return res?.[productId]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
}

/**
 * 로컬 시험용 체험 일수: RevenueCat Test Store 상품에는 무료 체험을 붙일 수 없어서, test_ 키에 NEXT_PUBLIC_TEST_TRIAL_DAYS(.env.local)가 있으면
 * 체험이 있는 상품처럼 보이게 한다(동의 팝업 흐름 확인용. 실제 결제는 체험 없이 된다). 운영 빌드는 test_ 키를 쓰지 않아 켜지지 않는다
 */
function testTrialDays(): number | null {
  const n = Number(process.env.NEXT_PUBLIC_TEST_TRIAL_DAYS);
  return apiKey()?.startsWith("test_") && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * 지금 오퍼링에서 Premium과 맹고 묶음을 꺼낸다(가격은 스토어가 그 나라 통화로 준다).
 * boost: 핫부스터 상품(체험 없음, 2026-12-08부터 첫 달 ₩1,900 = 정가 대비 67%, 다음 달부터 기본 가격). 오퍼링에 없으면 null(화면은 정가 상품만).
 *   스토어에 첫 달 할인이 걸려 있고 이 사람이 받을 수 있으면 first에 그 가격(화면은 '첫 달 ₩1,900, 다음 달부터 월 ₩3,800'), 없으면 price가 매달 가격
 */
export async function loadStore(userId: string): Promise<{ premium: StoreItem | null; boost: StoreItem | null; packs: StoreItem[] }> {
  await ready(userId);
  const offerings = await Purchases.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  if (!pkgs.length) throw new Error("empty_offering");
  const items = pkgs.map((pkg): StoreItem => {
    const productId = baseId(pkg.product.identifier);
    return { pkg, productId, price: pkg.product.priceString, maengo: MAENGO_PACKS[productId] ?? null, trialDays: null };
  });
  const premium = items.find((i) => i.productId === PREMIUM_PRODUCT) ?? null;
  if (premium) {
    const days = trialOf(premium.pkg);
    if (days && (await trialEligible(premium.pkg.product.identifier))) premium.trialDays = days;
    else premium.trialDays = testTrialDays();
  }
  const boost = items.find((i) => i.productId === BOOST_PRODUCT) ?? null;
  if (boost) {
    const intro = paidIntroOf(boost.pkg);
    boost.first = intro && (await trialEligible(boost.pkg.product.identifier)) ? intro : null;
  }
  return {
    premium,
    boost,
    packs: items.filter((i) => i.maengo !== null).sort((a, b) => a.maengo! - b.maengo!),
  };
}

/**
 * 스토어를 못 불러온 까닭을 짧은 글로(화면의 '스토어를 불러오지 못했어요' 옆과 Sentry에 남긴다).
 * 2026-11-04 iOS 1.3.0 심사 반려(2.1(b), 구독 화면 오류)를 기기에서 바로 짚으려고 넣었다.
 * no_store_key: 앱 키 없음(운영에 test_ 키 포함), empty_offering: 오퍼링에 상품 없음,
 * CONFIGURATION_ERROR(23) 등: RevenueCat SDK 오류(애플이 상품을 하나도 안 줌 → 유료 앱 계약·상품 상태 확인)
 */
export function storeErrorCode(e: unknown): string {
  const err = e as { code?: string | number; message?: string; readableErrorCode?: string; userInfo?: { readableErrorCode?: string } } | null;
  const readable = err?.userInfo?.readableErrorCode ?? err?.readableErrorCode;
  if (readable) return `${readable}${err?.code != null ? `(${err.code})` : ""}`;
  if (err?.code != null) return `code ${err.code}`;
  return (err?.message ?? "unknown").slice(0, 60);
}

/** 사용자가 결제 창을 닫은 것(오류로 보이지 않는다) */
export const isCancelled = (e: unknown) => {
  const err = e as { userCancelled?: boolean; code?: string | number } | null;
  return !!err && (err.userCancelled === true || String(err.code) === "1");
};

/**
 * 스토어 계정의 구매가 다른 맹고 계정(RevenueCat 회원)에 붙어 있어 복원할 수 없음. RevenueCat '복원 동작'을
 * 'Keep with original App User ID'로 둬서 저절로 옮기지 않는다(BILLING.md 구매 복원). 이 경우는 문의하기로 받는다.
 * RECEIPT_ALREADY_IN_USE_ERROR(7)·RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR(13)
 */
export const isReceiptInUse = (e: unknown) => {
  const err = e as { code?: string | number; readableErrorCode?: string; userInfo?: { readableErrorCode?: string } } | null;
  if (!err) return false;
  const readable = err.userInfo?.readableErrorCode ?? err.readableErrorCode ?? "";
  return String(err.code) === "7" || String(err.code) === "13" || /RECEIPT_(ALREADY_IN_USE|IN_USE_BY_OTHER_SUBSCRIBER)/i.test(readable);
};

/** 서버가 RevenueCat에서 다시 읽어 플랜·지갑을 맞춘다. 실패해도 RevenueCat 웹훅이 곧 같은 일을 한다 */
async function syncServer(): Promise<boolean> {
  try {
    return (await fetch(withBase("/api/billing/sync"), { method: "POST" })).ok;
  } catch {
    return false;
  }
}

/**
 * 결제한다. 결제를 마쳤으면 synced는 서버 반영까지 끝났는지(false면 웹훅으로 조금 뒤에 들어온다). 결제 실패·취소는 예외.
 * noTrial: 전에 구독한 적 있는 회원이 다시 구독할 때. 안드로이드는 무료 체험 없는 기본 요금제로 결제한다
 * (iOS는 애플이 체험을 계정당 한 번만 주므로 그대로 둔다)
 */
export async function buy(userId: string, item: StoreItem, { noTrial = false }: { noTrial?: boolean } = {}): Promise<{ synced: boolean }> {
  await ready(userId);
  // 기본 선택지에 무료 체험이 있을 때만 체험 없는 기본 요금제를 고른다(체험이 없으면 그냥 결제. Test Store는 요금제 고르기를 못 한다)
  const hasTrial = !!item.pkg.product.defaultOption?.freePhase;
  const base = noTrial && hasTrial && Capacitor.getPlatform() === "android" ? item.pkg.product.subscriptionOptions?.find((o) => o.isBasePlan) : undefined;
  if (base) await Purchases.purchaseSubscriptionOption({ subscriptionOption: base });
  else await Purchases.purchasePackage({ aPackage: item.pkg });
  return { synced: await syncServer() };
}

// ---- 쿠폰(2026-12-03, lib/server/coupon.ts) ----
// 안드로이드: Premium 상품(기본 요금제 monthly)에 붙인 Play 혜택(개발자가 대상을 정함, 태그 coupon50)으로 결제한다.
//   이 혜택은 모두에게 내려오므로 태그 rc-ignore-offer로 RevenueCat 기본 선택지에서 빼 두었고, 쿠폰이 있을 때만 여기서 고른다.
// 아이폰: 애플은 처음 구독하는 사람에게 앱이 할인을 붙이지 못하게 해서 App Store 오퍼 코드로 받는다(서버가 코드가 채워진 주소를 준다, 화면이 링크로 연다).
//   App Store에서 코드를 쓰고 돌아오면 waitCouponPurchase가 결제가 반영됐는지 본다.

/** 안드로이드에서 쿠폰 혜택 선택지(태그). 없으면(아이폰·스토어에 없음) null */
function couponOption(item: StoreItem, tag: string) {
  if (Capacitor.getPlatform() !== "android") return null;
  return item.pkg.product.subscriptionOptions?.find((o) => o.tags?.includes(tag)) ?? null;
}

/** 이 상품을 쿠폰 혜택으로 살 수 있는지(안드로이드) */
export const canBuyWithCoupon = (item: StoreItem, tag: string) => !!couponOption(item, tag);

/** 쿠폰 혜택으로 결제(안드로이드). 결제 실패·취소는 예외 */
export async function buyWithCoupon(userId: string, item: StoreItem, tag: string): Promise<{ synced: boolean }> {
  await ready(userId);
  const option = couponOption(item, tag);
  if (!option) throw new Error("no_coupon_option");
  await Purchases.purchaseSubscriptionOption({ subscriptionOption: option });
  return { synced: await syncServer() };
}

/**
 * App Store에서 오퍼 코드를 쓰고 돌아왔을 때(아이폰): 서버가 RevenueCat을 다시 읽어 Premium이 됐는지 몇 번 본다.
 * SDK가 새 거래를 RevenueCat에 올리기까지 조금 걸린다. 끝까지 안 보이면 그 기기의 구매를 RevenueCat에 한 번 올리고(syncPurchases) 다시 본다.
 * syncPurchases는 앱을 열 때 저절로 부르지 않는다는 원칙(BILLING.md 구매 복원)대로 사용자가 쿠폰을 쓰러 갔다 온 이때만 부른다
 */
export async function waitCouponPurchase(userId: string): Promise<boolean> {
  const premium = async () => {
    try {
      const res = await fetch(withBase("/api/billing/sync"), { method: "POST" });
      return res.ok && ((await res.json()) as { plan?: string }).plan === "plus";
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    if (await premium()) return true;
  }
  try {
    await ready(userId);
    await Purchases.syncPurchases();
  } catch {
    return false;
  }
  return premium();
}

/**
 * 구매 복원(애플 심사 필수, 누를 때만). 같은 맹고 계정으로 다른 기기·재설치 뒤 구독을 다시 잇는다.
 * 다른 맹고 계정에서 산 구매는 옮기지 않고 isReceiptInUse 오류가 난다(문의하기로 처리). 앱을 열거나 로그인할 때 저절로 부르지 않는다
 */
export async function restore(userId: string): Promise<void> {
  await ready(userId);
  await Purchases.restorePurchases();
  if (!(await syncServer())) throw new Error("sync");
}

/** 지금 쓰는 Premium 구독 상품(해지 전 혜택 시트가 핫부스터 가격인지 본다). 없으면 null */
export async function activeProductId(userId: string): Promise<string | null> {
  await ready(userId);
  const { customerInfo } = await Purchases.getCustomerInfo();
  return customerInfo.activeSubscriptions?.[0]?.split(":")[0] ?? null;
}

/**
 * 해지해도 다시 받을 수 없는 핫부스터 가격으로 쓰고 있는지: 첫 달만 할인으로 바꾸기(BOOST_FIRST_MONTH_SINCE) 전에 산 핫부스터는
 * 스토어가 ₩1,900을 해지할 때까지 그대로 받는다. 그 뒤에 산 사람은 둘째 달부터 기본 가격이라 아니다(2026-12-08)
 */
export async function onLegacyBoost(userId: string): Promise<boolean> {
  await ready(userId);
  const { customerInfo } = await Purchases.getCustomerInfo();
  const id = customerInfo.activeSubscriptions?.[0];
  if (!id || id.split(":")[0] !== BOOST_PRODUCT) return false;
  const since = customerInfo.entitlements.active[PREMIUM_ENTITLEMENT]?.originalPurchaseDateMillis;
  return typeof since === "number" && since < Date.parse(BOOST_FIRST_MONTH_SINCE);
}

/** 스토어의 구독 관리 화면(해지·결제 수단) */
export async function openManage(userId: string): Promise<void> {
  await ready(userId);
  const { customerInfo } = await Purchases.getCustomerInfo();
  const url =
    customerInfo.managementURL ??
    (Capacitor.getPlatform() === "ios" ? "https://apps.apple.com/account/subscriptions" : "https://play.google.com/store/account/subscriptions");
  await Browser.open({ url });
}
