import type { Plan } from './types';

// 플랜과 맹고에 관한 공용 정의. 플랜별 숫자는 DB plans 표에 있고(PlanLimits), 여기에는 플랜과 상관없는 값과 상품 ID만 둔다.
// DB 함수(wallet_sync 등)는 숫자를 갖고 있지 않고 여기 값을 인자로 받는다.

/**
 * 플랜별 값(plans 표 한 줄). 값은 DB plans 표가 정하고(supabase/migrations/20261014120000_plans.sql)
 * 웹·파이프라인이 1분 캐시로 읽는다. 배포 없이 표만 고치면 바뀐다.
 * 맹고 = 하루에 받는 소식 수(dailyItems). 더 받기는 지갑(가입 선물·추가 구매한 맹고)에서 1맹고씩 쓴다.
 */
export interface PlanLimits {
  id: Plan;
  name: string;
  /** 보여 주는 월 가격(원, 할인가). 스토어 상품 가격과 같게 둔다 */
  priceKrw: number;
  /** 취소선으로 보여 주는 정가(원). null이면 할인 없음 */
  listPriceKrw: number | null;
  /** 하루 맹고(하루에 받는 소식 수) */
  dailyItems: number;
  audio: boolean;
  /** audio가 없는 플랜이 하루에 '이 글 듣기'로 들을 수 있는 소식 수(KST, 처음 듣는 소식만 센다). audio 플랜은 상관없다 */
  dailyListens: number;
  /** 목록에서 고르는 관심사 수 */
  topicLimit: number;
  /** 기타(목록에 없는 걸 직접 적는) 관심사 수. 0이면 못 넣는다 */
  customLimit: number;
  /** 내 관심 링크(블로그·사이트 RSS) 수. 0이면 못 넣는다 */
  linkLimit: number;
  canBuyMaengo: boolean;
  /** 보관함에서 볼 수 있는 날 수(오늘 포함). null이면 전부 */
  archiveDays: number | null;
}

export interface PlanRow {
  id: Plan;
  name: string;
  price_krw: number;
  list_price_krw: number | null;
  daily_items: number;
  audio: boolean;
  daily_listens: number;
  topic_limit: number;
  custom_limit: number;
  link_limit: number;
  can_buy_maengo: boolean;
  archive_days: number | null;
}

export const PLAN_COLUMNS = 'id,name,price_krw,list_price_krw,daily_items,audio,daily_listens,topic_limit,custom_limit,link_limit,can_buy_maengo,archive_days';

export function planFromRow(r: PlanRow): PlanLimits {
  return {
    id: r.id,
    name: r.name,
    priceKrw: r.price_krw,
    listPriceKrw: r.list_price_krw,
    dailyItems: r.daily_items,
    audio: r.audio,
    dailyListens: r.daily_listens,
    topicLimit: r.topic_limit,
    customLimit: r.custom_limit,
    linkLimit: r.link_limit,
    canBuyMaengo: r.can_buy_maengo,
    archiveDays: r.archive_days,
  };
}

/** 정가 대비 할인율(%). 실제보다 크게 보이지 않게 내림한다(5,900 → 3,800은 35.6% → 35). 할인이 없으면 0 */
export function discountPct(p: Pick<PlanLimits, 'priceKrw' | 'listPriceKrw'>): number {
  if (!p.listPriceKrw || p.listPriceKrw <= p.priceKrw) return 0;
  return Math.floor(((p.listPriceKrw - p.priceKrw) / p.listPriceKrw) * 100);
}

/** 받은 소식 보관 기간 표기: 없으면(null) '무제한', 30일 단위면 'n개월'(90 → 3개월), 아니면 'n일' */
export const archiveLabel = (days: number | null) => (days == null ? '무제한' : days >= 30 && days % 30 === 0 ? `${days / 30}개월` : `${days}일`);

/** 원 가격 표기 '3,800원'. 앱 결제 화면은 스토어가 준 가격(₩3,800 등 그 나라 통화)을 쓰고, 스토어가 없는 웹·서버 화면이 이것을 쓴다 */
export const krwLabel = (krw: number) => `${krw.toLocaleString('ko-KR')}원`;

/** 가입하면 한 번 지갑에 넣어 주는 맹고(플랜과 상관없음). 2026-10-17 100 → 10(가입 이벤트 팝업으로 알린다) */
export const SIGNUP_BONUS = 10;

/**
 * 온보딩에서 고르는 분야 수(관심 분야 + 뉴스 헤드라인, 2026-10-28 사용자 결정). 처음엔 3개까지만 고르고 나머지는 설정에서 플랜 한도까지 더한다.
 * Free 하루 소식(5개, 2026-11-06)보다 적어서 고른 분야마다 하나 이상 온다
 */
export const ONBOARDING_TOPIC_LIMIT = 3;

/** 'YYYY-MM-DD'에서 n일 전(날짜 계산만, 시간대 무관) */
export function daysBefore(date: string, n: number): string {
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) - n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * 인앱 상품. App Store Connect·Play Console·RevenueCat에 같은 ID로 만든다(apps/mobile/BILLING.md).
 * Premium은 자동 갱신 구독. 맹고 추가 구매는 수량마다 소모성 상품 하나다(스토어 결제에 수량 지정이 없어서).
 * 결제가 끝나면 서버가 RevenueCat에서 거래를 읽어 그 수량만큼 지갑에 넣는다.
 */
export const PREMIUM_PRODUCT = 'maengo_premium_monthly';
/** RevenueCat 권한(entitlement) ID. Premium 구독 상품을 여기에 붙인다 */
export const PREMIUM_ENTITLEMENT = 'premium';

// ---- 핫부스터(2026-12-01 사용자: '원가에 50% 할인 핫부스터 기능 넣자') ----
// 구독한 적 없는 Free가 Premium에 마음이 갈 때(브리핑을 3번 들었을 때·결제 페이지에 두 번 왔을 때·리포트에 두 번 들어왔을 때)
// '2시간 동안 67% 할인'을 타이머와 함께 아래에서 올라오는 팝업으로 보여 준다(2026-12-01 사용자, 처음엔 3시간·50%). 체험 없이 바로 결제하고, 구독하는 동안 계속 할인 가격으로 매달 결제한다.
// 2시간 안에 결제하지 않고 계속 쓰면 BOOST_AGAIN_DAYS(3일) 뒤 다시 쓸 때(듣기·리포트·결제 페이지) 한 번 더 띄운다(2026-12-03 사용자 '결제 안 하고 계속 쓸 때도 가끔씩', 같은 날 7일→3일).
// 리포트는 처음 들어오자마자 뜨면 어리둥절하니 두 번째부터(2026-12-03 사용자).
// 모두가 아니라 써 보려는 사람에게만 뜨므로 '오픈 기념'이라 하지 않고, 뜬 까닭(BoostReason)에 맞춘 문장을 쓴다(2026-12-01 사용자, components/premium/BoosterPopup.tsx).
// 스토어에는 같은 구독 그룹(iOS)·따로 구독(Play)으로 할인 가격 상품을 하나 더 둔다(무료 체험 없음, apps/mobile/BILLING.md '핫부스터').
/** 핫부스터 구독 상품(무료 체험 없음, 계속 BOOST_PRICE_KRW) */
export const BOOST_PRODUCT = 'maengo_premium_monthly_boost';
/** 핫부스터 가격 ₩1,900: 정가(plans.list_price_krw ₩5,900) 대비 67% 할인(2026-12-01 사용자 '67% 할인이고', 처음엔 ₩2,900·50%였다) */
export const BOOST_PRICE_KRW = 1900;
/** 처음 보여 준 때부터 이 시간 안에 결제해야 한다(2026-12-01 사용자 '2시간 동안 67% 할인', 처음엔 3시간) */
export const BOOST_HOURS = 2;
/** 핫부스터를 띄운 까닭(표 boosters.reason): 브리핑을 여러 번 들음·결제 페이지에 두 번 옴·리포트에 두 번 들어옴 */
export type BoostReason = 'listen' | 'premium_visit' | 'report';
/** 핫부스터를 띄우는 때: 브리핑을 들은 횟수(KST 날짜·오전/오후마다 한 번), 결제 페이지에 온 횟수, 리포트에 들어온 횟수(KST 날짜·오전/오후마다 한 번) */
export const BOOST_LISTEN_TIMES = 3;
export const BOOST_PREMIUM_VISITS = 2;
/** 리포트는 두 번째부터(2026-12-03 사용자 '처음 들어온 순간 뜨면 어리둥절'). 탭을 오가며 바로 두 번 세지 않게 오전/오후마다 한 번으로 센다 */
export const BOOST_REPORT_VISITS = 2;
/** 2시간이 지나도록 결제하지 않았으면 이만큼 지난 뒤 다시 쓸 때 한 번 더 띄운다(2026-12-03 사용자 '가끔씩', 같은 날 '7일 뒤 말고 3일 뒤로') */
export const BOOST_AGAIN_DAYS = 3;

// ---- 쿠폰(2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자 … 스레드에 맹고 게시하고 50%할인 쿠폰 받기') ----
// 쿠폰 = 스토어 할인으로 Premium을 살 수 있는 자격(표 coupons, apps/web/lib/server/coupon.ts, apps/mobile/BILLING.md '쿠폰').
// 결제 페이지에서 할인 코드를 넣으면 바로 적용되고 그 가격으로 결제한다(같은 날 사용자 '이벤트 페이지를 만드는건 아니야, 프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 돼').
// 코드는 관리자 화면(쿠폰 탭)에서 만든다. 관리자가 회원에게 직접 줄 수도 있다
/** 쿠폰 혜택(표 promos.benefit) */
export type CouponBenefit = 'first_month_half';
/**
 * first_month_half: Premium 첫 달만 지금 가격(plans.price_krw)의 50%, 다음 달부터 지금 가격(사용자 '현재 원가의 할인율 적용해서 첫결제만').
 * 스토어: Play는 maengo_premium_monthly 기본 요금제 monthly의 혜택(개발자가 대상을 정함, 태그로 찾는다), App Store는 같은 구독의 오퍼 코드(일회용 코드)
 */
export const COUPON_BENEFITS: Record<CouponBenefit, { label: string; pct: number; playOfferId: string; playOfferTag: string }> = {
  first_month_half: { label: '첫 달 50% 할인', pct: 50, playOfferId: 'coupon-half-1m', playOfferTag: 'coupon50' },
};
/** 쿠폰으로 내는 첫 달 가격(원, 100원 단위). 스토어 가격도 이 값으로 만들었다(₩3,800 → ₩1,900) */
export function couponFirstPriceKrw(benefit: CouponBenefit, priceKrw: number): number {
  return Math.round((priceKrw * (100 - COUPON_BENEFITS[benefit].pct)) / 10000) * 100;
}

/** KST 날짜·오전/오후 묶음 열쇠('2026-12-03am'). 듣기·리포트 횟수를 셀 때 같은 출퇴근길은 한 번으로 */
export function halfDayKey(t: number): string {
  const k = new Date(t + 9 * 3600_000);
  return `${k.toISOString().slice(0, 10)}${k.getUTCHours() < 12 ? 'am' : 'pm'}`;
}

/** 지난번 핫부스터(2시간)가 끝나고 BOOST_AGAIN_DAYS가 지났는지. 아직 보여 주지 않았으면(expiresAt 없음) 다시 띄울 일이 없다 */
export function boostAgainDue(expiresAt: string | null, now: number): boolean {
  if (!expiresAt) return false;
  const end = Date.parse(expiresAt);
  return Number.isFinite(end) && now >= end + BOOST_AGAIN_DAYS * 86_400_000;
}

/** Premium 구독 상품인지(정가 상품·핫부스터 상품, 플레이 'id:기본요금제' 꼴도) */
export function isPremiumProduct(id: string): boolean {
  const base = id.split(':')[0];
  return base === PREMIUM_PRODUCT || base === BOOST_PRODUCT;
}

/** 브리핑을 들은 횟수: 끝까지 들은 소식 시각(ISO)을 KST 날짜·오전/오후로 묶어 센다(같은 브리핑에서 여러 소식을 들어도 한 번) */
export function listenTimes(listenedAt: readonly string[]): number {
  const keys = new Set<string>();
  for (const iso of listenedAt) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) continue;
    keys.add(halfDayKey(t));
  }
  return keys.size;
}
export const MAENGO_PACKS: Record<string, number> = {
  maengo_pack_10: 10,
  maengo_pack_30: 30,
  maengo_pack_50: 50,
  maengo_pack_100: 100,
};

/** 스토어 상품 ID → 맹고 수. 플레이 구독처럼 'id:기본요금제' 꼴로 와도 앞부분으로 찾는다 */
export function packAmount(productId: string): number | null {
  return MAENGO_PACKS[productId.split(':')[0]!] ?? null;
}
