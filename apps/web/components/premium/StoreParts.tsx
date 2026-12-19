"use client";

import { type CouponBenefit, discountPct, krwLabel, PRICE_UP, priceUpNote } from "@maengo/core/plans";
import type { Plan } from "@maengo/core/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconCheck, IconMic } from "@/components/icons";
import { Sheet } from "@/components/ui/Sheet";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { useInApp, useStore } from "./useStore";
import { AppOnlyNotice } from "./AppOnlyNotice";
import { announcePurchase } from "./PurchaseDone";
import { couponFreeNotice, monthChargeDay, TRIAL_AGREE_TEXT, TrialConsent, trialChargeDay, trialNotice } from "./TrialConsent";
import { useCountdown } from "./useCountdown";

/** 핫부스터(2026-12-01, lib/server/booster.ts ActiveBooster): 이 때까지 결제하면 할인 가격(2026-12-08부터 첫 달만 ₩1,900, 정가 대비 67%) */
export type BoostOffer = { expiresAt: string; priceKrw: number } | null;

/**
 * 할인 코드로 붙은 쿠폰(2026-12-03, lib/server/coupon.ts UsableCoupon): 첫 달만 firstPriceKrw, 다음 달부터 priceKrw.
 * 안드로이드는 Play 혜택(playOfferTag)으로 바로 결제, 아이폰은 App Store 오퍼 코드 화면(appleUrl, 서버가 코드를 붙여 준다. 남은 코드가 없으면 null)
 */
export type CouponOffer = { title: string; benefit: CouponBenefit; expiresAt: string; firstPriceKrw: number; priceKrw: number; playOfferTag: string; appleUrl: string | null } | null;

/** 원화 표기: 앱은 스토어 가격 꼴(₩3,800), 웹은 '3,800원' */
const won = (krw: number, store: boolean) => (store ? `₩${krw.toLocaleString("ko-KR")}` : krwLabel(krw));

/** 이 기기에서 쿠폰으로 살 수 있는지: 웹은 보여 주기만(결제는 앱), 안드로이드는 스토어에 쿠폰 혜택이 있을 때, 아이폰은 오퍼 코드 주소가 있을 때 */
function couponUsable(s: ReturnType<typeof useStore>, coupon: CouponOffer, canBuy: (tag: string) => boolean): boolean {
  if (!coupon) return false;
  if (s.inApp === false) return true;
  if (!s.store?.premium) return false;
  return coupon.appleUrl ? true : canBuy(coupon.playOfferTag);
}

/** 안드로이드 스토어 상품에 쿠폰 혜택이 있는지(스토어를 불러온 뒤) */
function useCouponOption(s: ReturnType<typeof useStore>) {
  const [billing, setBilling] = useState<typeof import("@/lib/native/billing") | null>(null);
  useEffect(() => {
    if (s.inApp) void import("@/lib/native/billing").then(setBilling);
  }, [s.inApp]);
  return (tag: string) => !!(billing && s.store?.premium && billing.canBuyWithCoupon(s.store.premium, tag));
}

// /premium 페이지의 앱 안 결제 조각. 웹 브라우저에서는 앱에서 살 수 있다는 것만 알린다(웹 결제는 없다).

/** 못 불러온 까닭(code)을 작게 붙인다. 문의·심사 반려 때 기기 화면만 보고 원인을 짚게(2026-11-04) */
function LoadFailed({ retry, code, dark = false }: { retry: () => void; code?: string | null; dark?: boolean }) {
  return (
    <p role="alert" className={`text-[14px] font-bold ${dark ? "text-[#FF9AA2]" : "text-cherry"}`}>
      스토어를 불러오지 못했어요.
      <button type="button" onClick={retry} className="ml-2 underline">
        다시 불러오기
      </button>
      {code && <span className={`mt-1 block text-[12px] font-semibold ${dark ? "text-white/60" : "text-sub"}`}>{code}</span>}
    </p>
  );
}

function ErrorText({ text, dark = false }: { text: string | null; dark?: boolean }) {
  if (!text) return null;
  return (
    <p role="alert" className={`mt-2 text-[14px] font-bold ${dark ? "text-[#FF9AA2]" : "text-cherry"}`}>
      {text}
    </p>
  );
}

/** 구독 상태(서버 subscriptionView). 체험 중이면 첫 결제일을 보인다 */
export interface SubscriptionInfo {
  status: "trial" | "active" | "past_due" | "canceled";
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
  /** 구독한 스토어(웹에서 스토어의 구독 관리 주소를 고른다) */
  store?: string;
}

/** 구독 날짜 표기(한국 날짜, '10월 25일 (토)'). 체험 줄(TrialLine)과 결제 안내 띠(BillingBanner)가 같이 쓴다 */
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });

/**
 * 자동 결제 금액으로 보여 줄 스토어 가격(그 나라 통화, 결제 창과 같은 값). 앱에서 스토어를 불러온 뒤에만 있고, 웹이나 불러오기 전·실패면 null.
 * plans 표 가격은 스토어 가격과 다를 수 있어 결제 금액으로 쓰지 않는다(그때는 날짜만)
 */
export function useStorePrice(uid: string): string | null {
  const s = useStore(uid);
  return (s.inApp && s.store?.premium?.price) || null;
}

/**
 * 체험 끝에 결제될 금액으로 보여 줄 스토어 가격. 가격 인상(core/plans PRICE_UP) 전에 시작한 체험은 예전 가격으로 결제되는데(스토어가 기존 구독자 가격을 지킨다)
 * 스토어 상품 가격은 새 가격이라, 인상 뒤 8일 안에 끝나는 체험은 null(금액 없이 날짜만)
 */
export function trialChargePrice(store: string | null, periodEnd: string, now: number = Date.now()): string | null {
  const at = Date.parse(PRICE_UP.at);
  return now >= at && Date.parse(periodEnd) < at + 8 * 86_400_000 ? null : store;
}

/** 체험 중이면 '무료 체험 중' + 첫 결제일(해지했으면 끝나는 날). 설정 > 플랜과 /premium이 같이 쓴다. 금액은 스토어 가격을 알 때만 */
export function TrialLine({ uid, sub, className = "", dark = false }: { uid: string; sub: SubscriptionInfo | null; className?: string; dark?: boolean }) {
  const store = useStorePrice(uid);
  if (sub?.status !== "trial") return null;
  const price = trialChargePrice(store, sub.periodEnd);
  const day = dayLabel(sub.periodEnd);
  return (
    <p className={`text-[14px] font-bold ${dark ? "text-white/70" : "text-sub"} ${className}`}>
      무료 체험 중 · {sub.cancelAtPeriodEnd ? `${day}에 끝나요` : price ? `${day}부터 월 ${price} 결제` : `${day}부터 자동 결제`}
    </p>
  );
}

/**
 * /premium 머리(남색)의 월 가격. 앱에서는 결제 버튼과 같은 스토어 가격(그 나라 통화), 웹(스토어 없음)이나 스토어를 불러오기 전에는 DB 가격.
 * 정가 취소선·할인율·하루 값은 원화일 때만(정가는 DB plans 표의 원화 값이라 다른 통화와는 견줄 수 없다).
 * 2026-12-01 결제 페이지 개편: 할인율은 칩 말고 망고 글자로, 그 아래 '하루 약 127원꼴이에요'(사용자). 하루 값 = 월 가격 ÷ 30 반올림
 */
export function PremiumPrice({
  uid,
  priceKrw,
  listPriceKrw,
  boost = null,
  coupon = null,
}: {
  uid: string;
  priceKrw: number;
  listPriceKrw: number | null;
  boost?: BoostOffer;
  /** 쿠폰이 있으면(핫부스터가 없을 때) 첫 달 가격과 다음 달 가격 */
  coupon?: CouponOffer;
}) {
  const s = useStore(uid);
  const left = useCountdown(boost?.expiresAt);
  // 핫부스터가 떠 있으면 할인가와 남은 시간(앱은 스토어의 핫부스터 상품 가격, 스토어에 그 상품이 없으면 평소 가격).
  // 2026-12-08부터 첫 달만 할인: 스토어가 첫 달 가격(first)을 주면 그 가격을 크게, 아래에 다음 달부터 매달 가격. 웹은 첫 달 ₩1,900·다음 달부터 Premium 가격
  const boostItem = s.inApp ? s.store?.boost : undefined;
  const boostProduct = boostItem?.pkg.product;
  // 가격 인상 안내 줄(2027-01-01 ₩4,900, core/plans PRICE_UP): 원화로 결제하는 사람에게만(다른 통화 스토어 가격과는 견줄 수 없다)
  const premiumCurrency = (s.inApp ? s.store?.premium?.pkg.product.currencyCode : undefined) ?? "KRW";
  const note = premiumCurrency === "KRW" ? <PriceUpNote /> : null;
  const canCoupon = useCouponOption(s);
  if (boost && left !== null && listPriceKrw && !(s.inApp && s.store && !s.store.boost)) {
    const first = boostProduct ? (boostItem?.first ?? null) : { price: krwLabel(boost.priceKrw), krw: boost.priceKrw };
    const bPrice = first?.price ?? boostProduct?.priceString ?? krwLabel(boost.priceKrw);
    const bKrw = first ? first.krw : boostProduct ? (boostProduct.currencyCode === "KRW" ? boostProduct.price : null) : boost.priceKrw;
    const bPct = bKrw != null ? discountPct({ priceKrw: bKrw, listPriceKrw }) : 0;
    const renew = boostProduct?.priceString ?? krwLabel(priceKrw);
    return (
      <>
        <p className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-[34px] font-extrabold leading-none tracking-[-0.04em]">{bPrice}</span>
          <span className="text-[15px] font-bold text-white/62">{first ? "/ 첫 달" : "/ 월"}</span>
          {bPct > 0 && (
            <>
              <del className="ml-1 text-[15px] font-semibold text-white/45">{boostProduct ? `₩${listPriceKrw.toLocaleString("ko-KR")}` : krwLabel(listPriceKrw)}</del>
              <span className="text-[14px] font-extrabold text-mango">{bPct}% 할인</span>
            </>
          )}
        </p>
        <p className="mt-2 text-[14px] font-semibold text-white/72">{first ? `다음 달부터 월 ${renew}` : "지금 결제하면 계속 이 가격으로 결제돼요"}</p>
        {left && (
          <p className="mt-1 text-[14px] font-extrabold text-mango">
            남은 시간 <span className="tabular-nums">{left}</span>
          </p>
        )}
        {note}
      </>
    );
  }
  // 쿠폰(핫부스터가 떠 있지 않을 때): 첫 달 가격, 지금 가격 취소선, 다음 달부터 가격과 쿠폰 기한
  if (coupon && couponUsable(s, coupon, canCoupon)) {
    const store = !!s.inApp;
    return (
      <>
        {/* 한 달 무료(2026-12-19)는 0원 대신 '첫 달 무료' */}
        <p className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {coupon.firstPriceKrw === 0 ? (
            <span className="text-[34px] font-extrabold leading-none tracking-[-0.04em]">첫 달 무료</span>
          ) : (
            <>
              <span className="text-[34px] font-extrabold leading-none tracking-[-0.04em]">{won(coupon.firstPriceKrw, store)}</span>
              <span className="text-[15px] font-bold text-white/62">/ 첫 달</span>
            </>
          )}
          <del className="ml-1 text-[15px] font-semibold text-white/45">{won(coupon.priceKrw, store)}</del>
          {coupon.firstPriceKrw > 0 && (
            <span className="text-[14px] font-extrabold text-mango">{discountPct({ priceKrw: coupon.firstPriceKrw, listPriceKrw: coupon.priceKrw })}% 할인</span>
          )}
        </p>
        <p className="mt-2 text-[14px] font-semibold text-white/72">할인 코드 적용 · 다음 달부터 월 {won(coupon.priceKrw, store)}</p>
        <p className="mt-0.5 text-[13px] font-semibold text-white/55">{dayLabel(coupon.expiresAt)}까지 결제하면 이 가격이에요</p>
        {note}
      </>
    );
  }
  const product = s.inApp ? s.store?.premium?.pkg.product : undefined;
  const price = product?.priceString ?? krwLabel(priceKrw);
  const krw = product ? (product.currencyCode === "KRW" ? product.price : null) : priceKrw;
  const pct = krw != null ? discountPct({ priceKrw: krw, listPriceKrw }) : 0;
  const perDay = krw != null && krw > 0 ? Math.round(krw / 30) : null;
  return (
    <>
      <p className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[34px] font-extrabold leading-none tracking-[-0.04em]">{price}</span>
        <span className="text-[15px] font-bold text-white/62">/ 월</span>
        {pct > 0 && (
          <>
            {/* 스토어 가격(₩3,800)과 같은 꼴로 */}
            <del className="ml-1 text-[15px] font-semibold text-white/45">{product ? `₩${listPriceKrw!.toLocaleString("ko-KR")}` : krwLabel(listPriceKrw!)}</del>
            <span className="text-[14px] font-extrabold text-mango">{pct}% 할인</span>
          </>
        )}
      </p>
      {perDay != null && <p className="mt-2 text-[14px] font-semibold text-white/72">하루 약 {perDay.toLocaleString("ko-KR")}원꼴이에요</p>}
      {note}
    </>
  );
}

/**
 * 가격 인상 안내(2026-12-19 사용자 '음성 생성 비용이 올라가서 4900원 한다고 가격표에 명시해주자'): 남색 머리 가격 아래 한 줄, 상자 없이 마이크 아이콘.
 * 12월에는 '1월 1일부터 월 4,900원', 1월 한 달은 '4,900원이 됐어요'. 그 뒤엔 그리지 않는다(core/plans priceUpNote)
 */
function PriceUpNote() {
  const text = priceUpNote();
  if (!text) return null;
  return (
    <p className="mt-3 flex items-start gap-1.5 break-keep text-[13.5px] font-semibold leading-[1.5] text-white/72">
      <IconMic aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mango" />
      <span>{text}</span>
    </p>
  );
}

/** 체험 안내 팝업 내용: 안내 줄과 첫 결제일 */
function consentFor(trialDays: number, price: string): { lines: string[]; chargeLabel: string } {
  const day = trialChargeDay(trialDays);
  return { lines: trialNotice(trialDays, price, day.label), chargeLabel: day.label };
}

/**
 * Premium 시작(구독). 쓰고 있으면 그렇다고만(구독 관리는 설정 > 플랜).
 * 무료 체험은 처음 구독하는 회원만(firstSub, 서버가 구독 기록으로 판단): 결제 창 전에 안내 팝업(TrialConsent)을 띄우고,
 * 확인 체크박스에 체크해야 결제한다(동의 기록은 남기지 않는다, 2026-10-18 사용자 결정).
 * 전에 구독한 적 있으면 체험 없이 바로 결제(안드로이드는 체험 없는 기본 요금제로, iOS는 애플이 체험을 한 번만 준다)
 */
export function PremiumBuy({
  uid,
  plan,
  firstSub,
  sub,
  autoTrial = false,
  boost = null,
  coupon = null,
  dark = false,
  repeat = false,
}: {
  uid: string;
  plan: Plan;
  firstSub: boolean;
  sub: SubscriptionInfo | null;
  /** 핫부스터가 떠 있으면 할인가 결제를 먼저(체험 없이 바로, 계속 그 가격) */
  boost?: BoostOffer;
  /** 쿠폰이 있으면(핫부스터가 없을 때) 쿠폰 결제를 먼저(첫 달만 할인, 체험 없이) */
  coupon?: CouponOffer;
  /** 가입 선물 팝업의 '무료로 시작해보기'로 왔다(?trial=1): 스토어를 불러오면 체험 안내 팝업을 바로 띄운다(한 번만) */
  autoTrial?: boolean;
  /** 남색 바탕 위(/premium 머리) */
  dark?: boolean;
  /** 페이지 맨 아래에 한 번 더: 살 수 있을 때(앱 안·Free·상품을 불러옴)만 버튼과 약관 링크를 그리고, 그 밖(웹 안내·쓰는 중·불러오는 중·실패)은 머리 하나로 충분하다 */
  repeat?: boolean;
}) {
  const s = useStore(uid);
  const left = useCountdown(boost?.expiresAt);
  const canCoupon = useCouponOption(s);
  const router = useRouter();
  /** 아이폰: App Store 쿠폰 화면으로 갔다(돌아오면 결제가 반영됐는지 본다) */
  const [couponAway, setCouponAway] = useState(false);
  const [couponNote, setCouponNote] = useState<string | null>(null);
  useEffect(() => {
    if (!couponAway) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setCouponAway(false);
      setCouponNote("결제를 확인하고 있어요");
      void import("@/lib/native/billing")
        .then((b) => b.waitCouponPurchase(uid))
        .then((ok) => {
          setCouponNote(ok ? null : "결제가 확인되면 Premium으로 바뀌어요. 조금 뒤 다시 열어 주세요.");
          if (ok) {
            track("purchase_complete", { product: "coupon_ios" });
            announcePurchase({ kind: "premium", trialDays: null, chargeLabel: null, price: coupon ? won(coupon.firstPriceKrw, true) : "" });
            router.refresh();
          }
        });
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [couponAway, uid, coupon, router]);
  const [consent, setConsent] = useState<{ lines: string[]; chargeLabel: string } | null>(null);
  const [couponConsent, setCouponConsent] = useState<string[] | null>(null);
  const [checked, setChecked] = useState(false);
  const [autoDone, setAutoDone] = useState(!autoTrial);
  // 새로 고침·뒤로 가기로 다시 뜨지 않게 주소에서 ?trial을 지운다
  useEffect(() => {
    if (autoTrial) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [autoTrial]);
  // 체험을 줄 수 있을 때만(앱 안·Free·처음 구독·스토어가 체험을 줌). 아니면 요금제 화면만 보인다
  const autoPremium = !autoDone && s.inApp && plan === "free" && firstSub ? s.store?.premium : undefined;
  const shown = consent ?? (autoPremium?.trialDays ? consentFor(autoPremium.trialDays, autoPremium.price) : null);
  if (repeat && !(s.inApp && plan === "free" && s.store?.premium)) return null;
  if (s.inApp === null) return <div aria-hidden="true" className="h-14" />;
  // 남색 머리 안에서는 흰 글자를 물려받지 않게 글자색을 정한다
  if (!s.inApp) return <AppOnlyNotice className={dark ? "text-ink" : ""} />;
  // 구독 관리는 설정 > 플랜에만 둔다(ManageSubscription)
  if (plan !== "free") {
    return (
      <div className="text-center">
        <p className={`text-[16px] font-black ${dark ? "text-white" : ""}`}>{sub?.status === "trial" ? "Premium 무료 체험 중이에요" : "Premium을 쓰고 있어요"}</p>
        <TrialLine uid={uid} sub={sub} className="mt-1" dark={dark} />
      </div>
    );
  }
  if (s.loadFailed) return <LoadFailed retry={s.retry} code={s.loadFailed} dark={dark} />;
  if (!s.store) return <div aria-hidden="true" className={`h-14 animate-pulse rounded-2xl ${dark ? "bg-white/10" : "bg-snow"}`} />;
  const premium = s.store.premium;
  if (!premium) return <LoadFailed retry={s.retry} code="no_premium_product" dark={dark} />;
  // 스토어가 체험을 줄 수 있고(0원 첫 기간, iOS는 자격 확인) 우리 회원이 처음 구독할 때만
  const trialDays = firstSub ? premium.trialDays : null;
  // 핫부스터(2026-12-01): 떠 있고 스토어에 그 상품이 있으면 할인가 결제가 주 버튼, 체험·정가 시작은 아래 글자 버튼
  const boostItem = boost && left !== null ? (s.store.boost ?? null) : null;
  // 쿠폰(2026-12-03): 핫부스터가 없고 이 기기에서 쿠폰으로 살 수 있을 때 주 버튼. 핫부스터(계속 할인)가 더 좋아서 둘 다면 핫부스터
  const couponOn = !boostItem && coupon && couponUsable(s, coupon, canCoupon) ? coupon : null;

  const buyCoupon = async () => {
    if (!couponOn) return;
    track("purchase_start", { product: "coupon_android" });
    const ok = await s.run(
      "coupon",
      async (b) => {
        await b.buyWithCoupon(uid, premium, couponOn.playOfferTag);
        track("purchase_complete", { product: "coupon_android" });
      },
      "결제하지 못했어요. 다시 시도해 주세요.",
    );
    if (ok) announcePurchase({ kind: "premium", trialDays: null, chargeLabel: null, price: couponOn.firstPriceKrw === 0 ? "첫 달 무료" : won(couponOn.firstPriceKrw, true) });
  };

  const buyBoost = async () => {
    if (!boostItem) return;
    track("purchase_start", { product: boostItem.productId });
    const ok = await s.run(
      boostItem.productId,
      async (b) => {
        await b.buy(uid, boostItem);
        track("purchase_complete", { product: boostItem.productId });
      },
      "결제하지 못했어요. 다시 시도해 주세요.",
    );
    if (ok) announcePurchase({ kind: "premium", trialDays: null, chargeLabel: null, price: boostItem.first?.price ?? boostItem.price });
  };

  const purchase = async (trial: { chargeLabel: string } | null) => {
    track("purchase_start", { product: premium.productId });
    const ok = await s.run(
      premium.productId,
      async (b) => {
        await b.buy(uid, premium, { noTrial: !firstSub });
        track("purchase_complete", { product: premium.productId });
      },
      "결제하지 못했어요. 다시 시도해 주세요.",
    );
    if (ok) announcePurchase({ kind: "premium", trialDays: trial ? trialDays : null, chargeLabel: trial?.chargeLabel ?? null, price: premium.price });
  };

  const start = () => {
    if (!trialDays) return void purchase(null);
    setChecked(false);
    setConsent(consentFor(trialDays, premium.price));
  };

  const closeConsent = () => {
    setConsent(null);
    setAutoDone(true);
  };

  // 확인에 체크한 뒤에만 결제 창을 띄운다
  const startTrial = async () => {
    if (!shown || !checked) return;
    const chargeLabel = shown.chargeLabel;
    closeConsent();
    await purchase({ chargeLabel });
  };

  // 한 달 무료(2026-12-19)는 체험처럼 결제 전 안내 창에 체크받는다(무료 기간 뒤 자동 결제). 아이폰은 체크한 뒤 App Store 코드 화면으로
  const couponFree = !!couponOn && couponOn.firstPriceKrw === 0;
  const couponLabel = couponOn ? (couponFree ? "한 달 무료로 시작" : `첫 달 ${won(couponOn.firstPriceKrw, true)}으로 시작`) : "";
  const goApple = () => {
    if (!couponOn?.appleUrl) return;
    track("purchase_start", { product: "coupon_ios" });
    setCouponNote(null);
    setCouponAway(true);
    // 앱 밖(App Store 앱)으로: 웹뷰가 바깥 주소로 가면 앱이 시스템에 넘긴다(lib/native/shell.ts data-system-open과 같은 길)
    window.location.assign(couponOn.appleUrl);
  };
  const startCouponFree = async () => {
    if (!couponConsent || !checked) return;
    setCouponConsent(null);
    if (couponOn?.appleUrl) goApple();
    else await buyCoupon();
  };
  const secondary = !!boostItem || !!couponOn;

  return (
    <div>
      {couponOn && (
        <>
          {couponOn.appleUrl && !couponFree ? (
            <a
              href={couponOn.appleUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-system-open
              onClick={() => {
                track("purchase_start", { product: "coupon_ios" });
                setCouponNote(null);
                setCouponAway(true);
              }}
              className="btn min-h-14 w-full text-[17px] no-underline"
            >
              {couponNote === "결제를 확인하고 있어요" ? couponNote : couponLabel}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!couponFree) return void buyCoupon();
                setChecked(false);
                setCouponConsent(couponFreeNotice(won(couponOn.priceKrw, true), monthChargeDay().label));
              }}
              disabled={s.busy !== null}
              className="btn min-h-14 w-full text-[17px]"
            >
              {s.busy === "coupon" ? "결제 중" : couponNote === "결제를 확인하고 있어요" ? couponNote : couponLabel}
            </button>
          )}
          <p className={`mt-2 text-center text-[13px] font-bold ${dark ? "text-mango" : "text-mango-deep"}`}>
            {couponOn.appleUrl
              ? "App Store에서 코드가 채워진 화면이 열려요"
              : couponFree
                ? `한 달 무료, 그 뒤 월 ${won(couponOn.priceKrw, true)}`
                : `체험 없이 바로, 다음 달부터 월 ${won(couponOn.priceKrw, true)}`}
          </p>
          {couponNote && couponNote !== "결제를 확인하고 있어요" && (
            <p role="status" className={`mt-1 text-center text-[13px] font-bold ${dark ? "text-white/72" : "text-sub"}`}>
              {couponNote}
            </p>
          )}
        </>
      )}
      {boostItem && (
        <>
          <button type="button" onClick={buyBoost} disabled={s.busy !== null} className="btn min-h-14 w-full text-[17px]">
            {s.busy === boostItem.productId ? "결제 중" : boostItem.first ? `첫 달 ${boostItem.first.price}으로 지금 시작` : `월 ${boostItem.price}으로 지금 시작`}
          </button>
          <p className={`mt-2 text-center text-[13px] font-bold ${dark ? "text-mango" : "text-mango-deep"}`}>
            {left ? (
              <>
                남은 시간 <span className="tabular-nums">{left}</span> ·{" "}
              </>
            ) : null}
            {boostItem.first ? `체험 없이 바로 결제, 다음 달부터 월 ${boostItem.price}` : "체험 없이 바로, 계속 이 가격으로 결제돼요"}
          </p>
        </>
      )}
      <button
        type="button"
        onClick={start}
        disabled={s.busy !== null}
        className={secondary ? `mt-2 min-h-11 w-full text-[14px] font-bold underline underline-offset-4 ${dark ? "text-white/72" : "text-sub"}` : "btn min-h-14 w-full text-[17px]"}
      >
        {s.busy === premium.productId ? "결제 중" : trialDays ? `${trialDays}일 무료로 시작${secondary ? `(뒤에 월 ${premium.price})` : ""}` : `Premium 시작 · 월 ${premium.price}`}
      </button>
      {/* 2026-12-01 자동 결제·해지·환불 안내 문장은 뺐다(사용자 '불필요한 정보'). 체험은 결제 전 안내 팝업(TrialConsent)이 같은 내용을 체크받고 보여 준다.
          약관·개인정보 링크는 앱 심사(구독 화면에 링크)를 위해 맨 아래 버튼 밑에만 남긴다 */}
      {!dark && (
        <p className="mt-3 text-center text-[13px] font-semibold text-sub">
          <Link href="/terms" className="underline">
            이용약관
          </Link>{" "}
          ·{" "}
          <Link href="/privacy" className="underline">
            개인정보처리방침
          </Link>
        </p>
      )}
      <ErrorText text={s.error} dark={dark} />
      {couponFree && (
        <TrialConsent
          open={couponConsent !== null}
          trialDays={30}
          title="한 달 무료 안내"
          startLabel="한 달 무료로 시작"
          lines={couponConsent ?? []}
          agreeText={TRIAL_AGREE_TEXT}
          checked={checked}
          onCheck={setChecked}
          onStart={startCouponFree}
          onCancel={() => setCouponConsent(null)}
        />
      )}
      {trialDays && (
        <TrialConsent
          open={shown !== null}
          trialDays={trialDays}
          lines={shown?.lines ?? []}
          agreeText={TRIAL_AGREE_TEXT}
          checked={checked}
          onCheck={setChecked}
          onStart={startTrial}
          onCancel={closeConsent}
        />
      )}
    </div>
  );
}

/** 구매 복원(애플 심사 필수, 앱에서만) */
export function RestorePurchases({ uid }: { uid: string }) {
  const inApp = useInApp();
  if (!inApp) return null;
  return <RestoreButton uid={uid} />;
}

/**
 * 같은 맹고 계정의 구매만 복원한다(2026-10-18 사용자 결정: 구매는 계정 사이에 저절로 옮기지 않는다).
 * 스토어 계정의 구매가 다른 맹고 계정에 붙어 있으면 복원 대신 문의하기(회원 번호를 채운 메일)로 받는다
 */
function RestoreButton({ uid }: { uid: string }) {
  const s = useStore(uid);
  const [inUse, setInUse] = useState(false);
  const restore = () => {
    setInUse(false);
    void s.run(
      "restore",
      async (b) => {
        try {
          await b.restore(uid);
        } catch (e) {
          if (b.isReceiptInUse(e)) setInUse(true);
          throw e;
        }
      },
      "구매를 복원하지 못했어요.",
    );
  };
  return (
    <div className="mt-10 text-center">
      <button type="button" onClick={restore} disabled={s.busy !== null} className="min-h-10 text-[13px] font-bold text-sub underline">
        {s.busy === "restore" ? "복원 중" : "구매 복원"}
      </button>
      {inUse ? (
        <p role="alert" className="mt-2 text-[14px] font-bold text-cherry">
          다른 맹고 계정에서 산 구매라 이 계정으로 복원할 수 없어요.
          <Link href="/contact?c=billing&q=restore" className="ml-2 underline">
            문의하기
          </Link>
        </p>
      ) : (
        <ErrorText text={s.error} />
      )}
    </div>
  );
}

/** 웹에서 여는 스토어의 구독 관리 페이지(앱은 RevenueCat이 알려 주는 주소, lib/native/billing.ts openManage) */
const STORE_MANAGE_URL: Record<string, string> = {
  app_store: "https://apps.apple.com/account/subscriptions",
  play: "https://play.google.com/store/account/subscriptions",
};

/**
 * 앱 안에서 스토어의 구독 관리 화면을 연다(useStore().run: 사용자가 닫은 건 오류로 보이지 않고, 열고 나면 화면을 새로 그린다).
 * 설정 > 플랜의 구독 관리 버튼(ManageButton)과 결제 안내 띠의 글자 링크(ManageLink)가 이 하나를 같이 쓴다
 */
function useOpenManage(uid: string) {
  const s = useStore(uid);
  const open = () => void s.run("manage", (b) => b.openManage(uid), "구독 관리를 열지 못했어요.");
  return { open, busy: s.busy !== null, error: s.error };
}

/**
 * 글자 링크로 스토어의 구독 관리(해지·결제 수단)를 연다. 결제 안내 띠(체험 끝남·결제 실패, BillingBanner)가 쓴다.
 * 앱은 스토어 구독 관리 화면, 웹은 구독한 스토어의 구독 관리 페이지(스토어를 모르면 그리지 않는다). 오류 글은 링크 아래 줄(p)이라 p 안에 두지 않는다
 */
export function ManageLink({ uid, store, label, className = "" }: { uid: string; store?: string; label: string; className?: string }) {
  const inApp = useInApp();
  if (inApp === null) return null;
  if (!inApp) {
    const url = store ? STORE_MANAGE_URL[store] : undefined;
    if (!url) return null;
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
        {label}
      </a>
    );
  }
  return <InAppManageLink uid={uid} label={label} className={className} />;
}

function InAppManageLink({ uid, label, className }: { uid: string; label: string; className: string }) {
  const m = useOpenManage(uid);
  return (
    <>
      <button type="button" onClick={m.open} disabled={m.busy} className={className}>
        {label}
      </button>
      <ErrorText text={m.error} />
    </>
  );
}

/** 설정 > 플랜 이름 오른쪽: Premium이면 스토어의 구독 관리를 연다(앱에서만) */
export function ManageSubscription({ uid }: { uid: string }) {
  const inApp = useInApp();
  if (!inApp) return null;
  return <ManageButton uid={uid} />;
}

function ManageButton({ uid }: { uid: string }) {
  const m = useOpenManage(uid);
  // 해지하려 할 때 지금 받고 있는 혜택을 먼저 보여 준다(2026-12-01 사용자 '구독 종료하려고 하면 기존에 받고 있던 혜택들이 보여지면 돼').
  // 핫부스터 가격으로 쓰는 사람에겐 그 가격을 맨 위에(해지하면 다시 받을 수 없다). 2026-12-08 첫 달만 할인으로 바꾸기 전에 산 사람만(뒤에 산 사람은 둘째 달부터 기본 가격)
  const [keep, setKeep] = useState(false);
  const [boosted, setBoosted] = useState(false);
  const ask = () => {
    setKeep(true);
    void import("@/lib/native/billing")
      .then((b) => b.onLegacyBoost(uid))
      .then(setBoosted)
      .catch(() => {});
  };
  return (
    <div className="shrink-0 text-right">
      <button type="button" onClick={ask} disabled={m.busy} className="btn btn-ghost min-h-11 px-4 text-[14px]">
        구독 관리
      </button>
      <ErrorText text={m.error} />
      <KeepSheet
        open={keep}
        boosted={boosted}
        onKeep={() => setKeep(false)}
        onManage={() => {
          setKeep(false);
          m.open();
        }}
      />
    </div>
  );
}

/** Premium으로 받고 있는 것(결제 페이지 비교표의 Premium 줄과 같은 내용) */
const KEEP_BENEFITS: [string, string][] = [
  ["앵커 브리핑", "오늘 핵심을 경제 뉴스 앵커 원고로, 자연스러운 목소리로"],
  ["결과가 나오면 바로 알림", "이번 주 일정과 '다음에 확인할 것'의 결과 기사가 나오는 그때"],
  ["이번 주 리포트 전부", "일정마다 결과에 따른 시나리오, 딥리서치 전체와 음성"],
  ["출퇴근 브리핑 두 번 모두 듣기", "문장이 자연스럽게 이어지는 AI 목소리로, 소식 듣기도 제한 없이"],
];

/** 최근 2주 받은 혜택 한 줄(api/premium/usage). 하나도 없으면 줄을 두지 않는다 */
function usedLine(u: { listened: number; anchors: number; alerts: number } | null): string | null {
  if (!u) return null;
  const parts = [u.listened > 0 && `소식 ${u.listened}개를 듣고`, u.anchors > 0 && `앵커 브리핑을 ${u.anchors}번 들었고`, u.alerts > 0 && `결과 알림을 ${u.alerts}건 받았어요`].filter(Boolean) as string[];
  if (!parts.length) return null;
  const line = parts.join(", ");
  return `최근 2주 동안 ${/받았어요$/.test(line) ? line : line.replace(/듣고$/, "들었어요").replace(/들었고$/, "들었어요")}`;
}

function KeepSheet({ open, boosted, onKeep, onManage }: { open: boolean; boosted: boolean; onKeep: () => void; onManage: () => void }) {
  // 효용을 숫자로(2026-12-05 분석 뒤 '남은 것도 해'): 시트를 열 때 최근 2주 받은 혜택을 한 줄로
  const [used, setUsed] = useState<{ listened: number; anchors: number; alerts: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch(withBase("/api/premium/usage"))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setUsed(j))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);
  const line = usedLine(used);
  return (
    <Sheet title="지금 받고 있는 혜택" open={open} onClose={onKeep}>
      <div className="pb-2 text-left">
        {line && <p className="mb-4 break-keep text-[17px] font-extrabold leading-[1.5] tracking-[-0.03em] text-pretty">{line}</p>}
        {boosted && (
          <section aria-label="할인 가격" className="rounded-[18px] bg-snow px-4 pb-3.5 pt-3">
            <p className="text-[16px] font-extrabold leading-[1.45] tracking-[-0.03em]">할인 가격으로 쓰고 있어요</p>
            <p className="mt-1 text-[14px] font-medium leading-[1.55] text-ink/78">해지하면 이 가격으로 다시 시작할 수 없어요.</p>
          </section>
        )}
        <ul className={boosted ? "mt-4" : ""}>
          {KEEP_BENEFITS.map(([title, body]) => (
            <li key={title} className="flex gap-3 border-t border-line py-3.5 first:border-t-0">
              <span aria-hidden="true" className="mt-0.5 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340]">
                <IconCheck className="size-[13px] [stroke-width:3]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[16px] font-extrabold tracking-[-0.03em]">{title}</span>
                <span className="mt-0.5 block text-[14px] font-medium leading-[1.55] text-sub">{body}</span>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onKeep} className="btn mt-5 min-h-14 w-full text-[17px]">
          Premium 계속 쓰기
        </button>
        <button type="button" onClick={onManage} className="mt-2 min-h-11 w-full text-[14px] font-bold text-sub underline underline-offset-4">
          스토어 구독 관리 열기
        </button>
      </div>
    </Sheet>
  );
}

