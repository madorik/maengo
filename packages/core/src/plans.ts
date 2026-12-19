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

/**
 * Premium 가격 인상(2026-12-19 사용자 '1월부터 4900원으로 인상하자', '음성 생성 비용이 올라가서 4900원 한다고 가격표에 명시해주자').
 * 2027-01-01 0시(한국)부터 새로 결제하는 사람은 월 ₩4,900. 까닭은 Premium AI 음성(Gemini TTS) 단가가 2027-01-01부터 두 배라서다.
 * 이미 구독 중인 사람은 지금 가격 그대로다(스토어에서 Play 예전 가격 묶음·App Store '기존 구독자 현재 가격 유지'):
 * 기존 구독자 가격을 올리려면 전자상거래법상 올리기 전 30일 안에 명시적 동의를 받아야 하고(2025-02-14 시행), 동의하지 않으면 구독이 끝난다.
 * 앱 결제 화면 가격은 스토어가 주므로 두 스토어 기본 가격(핫부스터 상품 기본 가격 포함)도 이날 ₩4,900으로 바꾼다. 웹·서버 화면은 아래 planFromRow가 이 시각부터 바꾼다
 * (DB plans.price_krw를 4,900으로 고치기 전에도)
 */
export const PRICE_UP = {
  /** 바뀌는 때(한국 시각 2027-01-01 0시) */
  at: '2027-01-01T00:00:00+09:00',
  /** 새 월 가격 */
  krw: 4900,
  /** 새 정가(취소선, 2026-12-19 사용자 '정가도 올리자' → 7,900원 고름: 4,900원은 37%, 핫부스터 첫 달 1,900원은 75% 할인으로 보인다. 받은 적 없는 정가의 취소선은 표시광고법상 할인 과장 위험이 있다고 알림) */
  listKrw: 7900,
  /** 새 핫부스터 첫 달 가격(2026-12-19 사용자 '핫부스터도 가격 올려 2900원': 정가 7,900원 대비 63% 할인으로 보인다) */
  boostKrw: 2900,
  /** 가격표 안내 줄을 이때까지 보인다(1월 한 달) */
  noteUntil: '2027-02-01T00:00:00+09:00',
} as const;

/** 가격표 안내 한 줄: 바뀌기 전에는 미리 알리고, 바뀐 뒤 한 달은 왜 올랐는지. 그 뒤엔 null */
export function priceUpNote(now: number = Date.now()): string | null {
  const won = `${PRICE_UP.krw.toLocaleString('ko-KR')}원`;
  if (now < Date.parse(PRICE_UP.at)) return `AI 음성 생성 비용이 올라 1월 1일부터 월 ${won}으로 바뀌어요. 12월 안에 시작하면 지금 가격 그대로 이어져요.`;
  if (now < Date.parse(PRICE_UP.noteUntil)) return `AI 음성 생성 비용이 올라 1월 1일부터 월 ${won}이 됐어요. 그 전에 시작한 분은 예전 가격 그대로예요.`;
  return null;
}

/** 지금 Premium 월 가격·정가: PRICE_UP.at부터는 DB 값이 그보다 낮아도 새 값 */
function premiumPrice(id: Plan, krw: number, now: number, want: number): number {
  return id === 'plus' && now >= Date.parse(PRICE_UP.at) && krw < want ? want : krw;
}

export function planFromRow(r: PlanRow, now: number = Date.now()): PlanLimits {
  return {
    id: r.id,
    name: r.name,
    priceKrw: premiumPrice(r.id, r.price_krw, now, PRICE_UP.krw),
    listPriceKrw: r.list_price_krw == null ? null : premiumPrice(r.id, r.list_price_krw, now, PRICE_UP.listKrw),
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
// '2시간 동안 67% 할인'을 타이머와 함께 아래에서 올라오는 팝업으로 보여 준다(2026-12-01 사용자, 처음엔 3시간·50%). 체험 없이 바로 결제한다.
// 할인은 첫 달만(2026-12-08 사용자 '핫부스터 1900원 첫달만 하게 하자'): 스토어 상품의 기본 가격은 Premium과 같은 ₩3,800, 첫 달 ₩1,900은 스토어의 첫 기간 할인
// (iOS 유입 혜택·Play 혜택)이다. 그 전(BOOST_FIRST_MONTH_SINCE 앞)에 산 사람은 스토어가 예전 가격 ₩1,900으로 계속 받는다.
// 2시간 안에 결제하지 않고 계속 쓰면 BOOST_AGAIN_DAYS(3일) 뒤 다시 쓸 때(듣기·리포트·결제 페이지) 한 번 더 띄운다(2026-12-03 사용자 '결제 안 하고 계속 쓸 때도 가끔씩', 같은 날 7일→3일).
// 리포트는 처음 들어오자마자 뜨면 어리둥절하니 두 번째부터(2026-12-03 사용자).
// 무료 체험만 하고 결제 없이 끝난 사람도 받는다: 앱에 다시 오면 바로 띄운다(2026-12-07, boostAudience).
// 구독한 적 없는 Free가 가입한 날 뒤 다른 날 앱을 다시 열면 오늘 화면에서 한 번 띄운다(2026-12-09 사용자 '재방문한 사람에게 부스터 띄우는건?', 까닭 revisit).
// 듣기·리포트·결제 페이지 조건에 안 걸리는, 열어서 훑어보는 사람도 받게. 그 뒤 다시 띄우는 건 위 3일 규칙 그대로(쓸 때만).
// 모두가 아니라 써 보려는 사람에게만 뜨므로 '오픈 기념'이라 하지 않고, 뜬 까닭(BoostReason)에 맞춘 문장을 쓴다(2026-12-01 사용자, components/premium/BoosterPopup.tsx).
// 스토어에는 같은 구독 그룹(iOS)·따로 구독(Play)으로 할인 가격 상품을 하나 더 둔다(무료 체험 없음, apps/mobile/BILLING.md '핫부스터').
/** 핫부스터 구독 상품(무료 체험 없음, 첫 달 BOOST_PRICE_KRW, 다음 달부터 스토어 기본 가격) */
export const BOOST_PRODUCT = 'maengo_premium_monthly_boost';
/** 핫부스터 첫 달 가격 ₩1,900: 정가(plans.list_price_krw ₩5,900) 대비 67% 할인(2026-12-01 사용자 '67% 할인이고', 처음엔 ₩2,900·50%였다. 2026-12-08부터 첫 달만) */
export const BOOST_PRICE_KRW = 1900;
/** 지금 핫부스터 첫 달 가격: PRICE_UP.at부터 ₩2,900(그 전에 산 사람은 스토어가 산 때 가격 그대로) */
export function boostPriceKrw(now: number = Date.now()): number {
  return now >= Date.parse(PRICE_UP.at) ? PRICE_UP.boostKrw : BOOST_PRICE_KRW;
}
/**
 * 스토어에서 핫부스터를 첫 달만 할인으로 바꾼 때(2026-12-08). 이보다 먼저 산 사람(2명, 안드로이드)은 스토어가 예전 가격 ₩1,900을 해지할 때까지 그대로 받는다
 * (그 가격으로 계속이라고 보고 샀다). 해지 전 혜택 시트의 '할인 가격으로 쓰고 있어요'는 이 사람들에게만 보인다.
 * Play 기본 요금제를 ₩3,800으로 올린 시각(첫 달 혜택은 41초 뒤 03:35:24Z). iOS는 애플이 다음 날부터만 받아 2026-12-09부터 바뀌어서, 12-08에 아이폰으로 산 사람도 ₩1,900 그대로지만 여기선 가르지 않는다
 */
export const BOOST_FIRST_MONTH_SINCE = '2026-12-08T03:34:43Z';
/** 처음 보여 준 때부터 이 시간 안에 결제해야 한다(2026-12-01 사용자 '2시간 동안 67% 할인', 처음엔 3시간) */
export const BOOST_HOURS = 2;
/**
 * 핫부스터를 띄운 까닭(표 boosters.reason): 브리핑을 여러 번 들음·결제 페이지에 두 번 옴·리포트에 두 번 들어옴·무료 체험만 하고 끝난 뒤 다시 옴(2026-12-07)·
 * 가입한 날 뒤 다른 날 앱을 다시 엶(2026-12-09)·1분 긴급 브리핑 미리 듣기를 끝까지 들음(2026-12-09 사용자 '3번 띄워')
 */
export type BoostReason = 'listen' | 'premium_visit' | 'report' | 'trial_ended' | 'revisit' | 'urgent';
/** 쓰는 동안 생기는 까닭(듣기·결제 페이지·리포트). 'trial_ended'·'revisit'은 앱에 다시 오기만 하면 된다 */
export type BoostSignal = Exclude<BoostReason, 'trial_ended' | 'revisit'>;
/**
 * 지금은 띄우지 않는 까닭(2026-12-19 브리핑·리포트 점검 → 사용자 '지금 해도 되는 것들 진행해').
 * 앱을 여는 순간 뜨는 권유는 결제가 없었다: 듣기 6명(다시 띄운 것까지 11번)·재방문 4명 결제 0, 리포트 7명 중 2명·결제 페이지 1명 중 1명 결제.
 * 새로 넣지 않고, 아직 타이머를 걸지 않은(안 보인) 줄도 띄우지 않는다. 이미 2시간이 흐르는 줄은 그대로 둔다
 */
export const BOOST_OFF_REASONS: ReadonlySet<BoostReason> = new Set<BoostReason>(['listen', 'revisit']);

/** 핫부스터를 받을 수 있는 사람: 구독한 적 없음, 또는 무료 체험만 하고 결제 없이 끝남(endedAt = 체험이 끝난 때) */
export type BoostAudience = { kind: 'new' } | { kind: 'trial_ended'; endedAt: string };

/**
 * 핫부스터를 받을 수 있는 Free인지(2026-12-07 사용자 '결제 취소 예약 걸어둔 사람들한테 … 혜택줄테니까'에서).
 * 해지 예약을 건 체험자는 체험 시작하자마자 걸고 떠난 사람들이라 알림이 닿지 않아서(기기 없음, 광고 수신 동의도 받지 않는다),
 * 체험이 결제 없이 끝난 뒤 앱에 다시 오면 핫부스터를 띄운다. 체험 중(해지 예약 포함)·구독 중이거나 한 번이라도 결제했으면 null
 * (자동 갱신을 켜 둔 체험자에게 '해지하면 싸진다'는 길이 생기지 않게).
 * sub: 표 subscriptions(스토어 구독 app_store·play만 본다), periodTypes: 그 사람 구독 결제 기록(purchases.kind = subscription)의 period_type(체험은 'trial', 0원)
 */
export function boostAudience(sub: { status: string; store: string; current_period_end: string } | null, periodTypes: readonly (string | null)[]): BoostAudience | null {
  if (!sub) return { kind: 'new' };
  if (sub.status !== 'canceled' || (sub.store !== 'app_store' && sub.store !== 'play')) return null;
  if (!periodTypes.length || periodTypes.some((t) => t !== 'trial')) return null;
  return { kind: 'trial_ended', endedAt: sub.current_period_end };
}

/** 이 핫부스터 줄이 체험이 끝난 뒤에 생긴 권유인지(체험 전에 받았던 권유면 체험 끝난 사람에게 새로 띄운다) */
export function offeredAfterTrial(createdAt: string, endedAt: string): boolean {
  const c = Date.parse(createdAt);
  const e = Date.parse(endedAt);
  return Number.isFinite(c) && Number.isFinite(e) && c >= e;
}
/** 핫부스터를 띄우는 때: 브리핑을 들은 횟수(KST 날짜·오전/오후마다 한 번), 결제 페이지에 온 횟수, 리포트에 들어온 횟수(KST 날짜·오전/오후마다 한 번) */
export const BOOST_LISTEN_TIMES = 3;
export const BOOST_PREMIUM_VISITS = 2;
/** 리포트는 두 번째부터(2026-12-03 사용자 '처음 들어온 순간 뜨면 어리둥절'). 탭을 오가며 바로 두 번 세지 않게 오전/오후마다 한 번으로 센다 */
export const BOOST_REPORT_VISITS = 2;
/** 2시간이 지나도록 결제하지 않았으면 이만큼 지난 뒤 다시 쓸 때 한 번 더 띄운다(2026-12-03 사용자 '가끔씩', 같은 날 '7일 뒤 말고 3일 뒤로') */
export const BOOST_AGAIN_DAYS = 3;

// ---- 쿠폰(2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자 … 스레드에 맹고 게시하고 50%할인 쿠폰 받기', 2026-12-19 살림) ----
// 쿠폰 = 관리자가 만든 할인 코드를 결제 페이지에서 넣으면 붙는 혜택(표 coupons, apps/web/lib/server/coupon.ts, apps/mobile/BILLING.md '쿠폰').
// 2026-12-19 사용자 '내가 발급한 할인율 쿠폰 적용하면 할인된 금액으로 결제되게 하고싶어', 혜택은 '한달 무료 쿠폰이라던가 50% 쿠폰,
// 다음달 결제에 사용할수도있고 첫결제에 사용할수도있고' → 첫 결제만 할인, 이미 구독 중이면 '결제일 미루기'(한 달 무료 = 한 달, 50% = 15일).
//   - 처음(또는 다시) 구독하는 사람: 스토어 할인으로 첫 결제(Play 혜택·App Store 오퍼 코드), 둘째 달부터 지금 가격
//   - 지금 스토어 구독 중인 사람: 서버가 RevenueCat으로 다음 결제일을 미룬다(안드로이드는 다음 결제 금액을 깎는 기능이 없어 두 스토어 모두 같은 방식으로)
/** 쿠폰 혜택(표 promos.benefit) */
export type CouponBenefit = 'first_month_half' | 'first_month_free';
export interface CouponBenefitInfo {
  /** 관리자·결제 페이지에 보이는 이름 */
  label: string;
  /** 첫 달 할인율(%) */
  pct: number;
  /** Play: maengo_premium_monthly 기본 요금제 monthly의 혜택(개발자가 대상을 정함, 태그로 찾는다, scripts/store/play-coupon.mjs) */
  playOfferId: string;
  playOfferTag: string;
  /** 구독 중인 사람에게 쓰면 다음 결제일을 미루는 만큼: 'month'는 한 달(그 달 날수), 숫자는 날 */
  extend: 'month' | number;
}
export const COUPON_BENEFITS: Record<CouponBenefit, CouponBenefitInfo> = {
  first_month_half: { label: '첫 달 50% 할인', pct: 50, playOfferId: 'coupon-half-1m', playOfferTag: 'coupon50', extend: 15 },
  first_month_free: { label: '한 달 무료', pct: 100, playOfferId: 'coupon-free-1m', playOfferTag: 'coupon100', extend: 'month' },
};
export const isCouponBenefit = (v: unknown): v is CouponBenefit => typeof v === 'string' && v in COUPON_BENEFITS;

/**
 * 쿠폰으로 내는 첫 달 가격(원). Play 혜택은 지역 가격의 비율(relativeDiscount)이라 지금 가격의 정확히 반(₩3,800 → ₩1,900, 1월부터 ₩4,900 → ₩2,450).
 * App Store는 원화 가격이 100원 단위라 오퍼 코드를 내림한 값으로 만들었다(appleCouponOffer)
 */
export function couponFirstPriceKrw(benefit: CouponBenefit, priceKrw: number): number {
  return Math.round((priceKrw * (100 - COUPON_BENEFITS[benefit].pct)) / 100);
}

/**
 * App Store 오퍼 코드 묶음(표 apple_offer_codes.benefit, scripts/store/asc-coupon.mjs가 만든다): 혜택과 그때 가격에 맞는 것.
 * 50%는 가격 인상(PRICE_UP, 2027-01-01) 전엔 ₩1,900(₩3,800의 반), 뒤엔 ₩2,400(₩4,900의 반 ₩2,450을 애플 가격 단위 100원으로 내림). 무료는 가격과 상관없다
 */
export function appleCouponOffer(benefit: CouponBenefit, now = Date.now()): { key: AppleCouponKey; firstPriceKrw: number } {
  const key: AppleCouponKey = benefit === 'first_month_free' ? 'first_month_free' : now >= Date.parse(PRICE_UP.at) ? 'first_month_half_2027' : 'first_month_half';
  return { key, firstPriceKrw: APPLE_COUPON_KRW[key] };
}
/** App Store 오퍼 코드 묶음마다 첫 달 가격(한국, 원). 코드마다 애플 가격이 정해져 있어 12월에 받은 ₩1,900 코드는 1월에 써도 ₩1,900 */
export const APPLE_COUPON_KRW = { first_month_half: 1900, first_month_half_2027: 2400, first_month_free: 0 } as const;
export type AppleCouponKey = keyof typeof APPLE_COUPON_KRW;

/** 구독 중인 사람에게 쓰면 다음 결제일을 며칠 미루는지: 한 달이면 지금 결제일(until)에서 다음 달 같은 날까지(그 달 날수), 아니면 정한 날 */
export function couponExtendDays(benefit: CouponBenefit, until: string): number {
  const e = COUPON_BENEFITS[benefit].extend;
  if (e !== 'month') return e;
  const from = new Date(until);
  if (!Number.isFinite(from.getTime())) return 30;
  // 한국 날짜로 한 달 뒤 같은 날(1월 31일 → 2월 28일처럼 없는 날은 그 달 끝)
  const k = new Date(from.getTime() + 9 * 3600_000);
  const y = k.getUTCFullYear();
  const m = k.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  const to = Date.UTC(y, m + 1, Math.min(k.getUTCDate(), last), k.getUTCHours(), k.getUTCMinutes()) - 9 * 3600_000;
  return Math.round((to - from.getTime()) / 86_400_000);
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

/** 브리핑을 들은 횟수: 들은 시각(ISO, 소식을 들은 때·앵커 브리핑을 들은 때)을 KST 날짜·오전/오후로 묶어 센다(같은 브리핑에서 여러 소식을 들어도 한 번) */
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
