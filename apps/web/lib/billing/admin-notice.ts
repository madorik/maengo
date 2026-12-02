import { kstDate } from '@maengo/core/kst';
import { BOOST_PRODUCT, isPremiumProduct, packAmount } from '@maengo/core/plans';
import type { RcEvent } from './revenuecat';

// 결제·무료 체험 시작 소식(2026-12-02 사용자 '결제가 발생하거나 프리미엄 체험 구독한 사람이 생기면 xornjs1988@gmail.com 앱 푸시 보내주고, 관리자 알림에도 표시해줘').
// RevenueCat 웹훅 이벤트 하나를 관리자에게 보일 제목·내용으로 바꾼다(DB를 읽지 않는 계산만, 테스트: __tests__/admin-notice.test.ts).
// 앱 푸시는 lib/server/billing-notify.ts(ADMIN_EMAILS 계정의 기기로), 관리자 화면 알림 종은 lib/server/admin-alerts.ts가 같은 함수로 만든다.
// 관리자 화면 규칙대로 이름·이메일은 쓰지 않고 회원 id 앞 8자리만 쓴다. 샌드박스(TestFlight·심사·테스트 계정) 결제는 제목 앞에 '(테스트)'.

export interface PaymentNotice {
  title: string;
  body: string;
}

/** 알리는 이벤트: 체험 시작·첫 결제(INITIAL_PURCHASE), 갱신·체험 뒤 첫 결제(RENEWAL), 맹고 묶음(NON_RENEWING_PURCHASE) */
export const NOTICE_EVENT_TYPES = ['INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE'] as const;

const STORES: Record<string, string> = { app_store: 'iOS', mac_app_store: 'iOS', play_store: 'Android', promotional: '운영자 권한' };
const storeLabel = (store: string | null | undefined) => (store ? (STORES[store.toLowerCase()] ?? store.toLowerCase()) : null);

/** 산 나라 돈으로 낸 금액(예: ₩3,800). 금액이 없거나 0이면 null */
export function priceLabel(amount: number | null | undefined, currency: string | null | undefined): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const code = currency?.trim().toUpperCase() || 'KRW';
  try {
    return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: code, maximumFractionDigits: code === 'KRW' ? 0 : 2 }).format(amount);
  } catch {
    return `${amount} ${code}`;
  }
}

/** 한국 날짜 'M월 D일' */
const kstMonthDay = (ms: number) => {
  const [, m, d] = kstDate(new Date(ms)).split('-').map(Number);
  return `${m}월 ${d}일`;
};

/**
 * 관리자에게 알릴 소식. 알릴 이벤트가 아니면 null(해지·만료·환불·상품 변경 등).
 * userId는 우리 회원 id(웹훅 route가 고른 owner), 없으면 '회원 모름'
 */
export function paymentNotice(e: RcEvent, userId: string | null): PaymentNotice | null {
  const type = e.type ?? '';
  if (!(NOTICE_EVENT_TYPES as readonly string[]).includes(type)) return null;
  const product = e.product_id ?? '';
  const boost = product.split(':')[0] === BOOST_PRODUCT;
  const period = (e.period_type ?? '').toUpperCase();
  const price = priceLabel(e.price_in_purchased_currency, e.currency);
  const withPrice = (what: string) => (price ? `${what} ${price}` : what);

  let title: string;
  let extra: string | null = null;
  if (type === 'INITIAL_PURCHASE' && period === 'TRIAL') {
    title = 'Premium 무료 체험 시작';
    extra = typeof e.expiration_at_ms === 'number' ? `${kstMonthDay(e.expiration_at_ms)} 체험 끝, 해지 안 하면 첫 결제` : null;
  } else if (type === 'INITIAL_PURCHASE') {
    title = withPrice(isPremiumProduct(product) || !product ? 'Premium 결제' : '결제');
    extra = boost ? '핫부스터 할인가' : period === 'INTRO' ? '첫 할인' : '첫 구독';
  } else if (type === 'RENEWAL') {
    title = withPrice(e.is_trial_conversion ? '체험 뒤 첫 결제' : 'Premium 갱신 결제');
    extra = boost ? '핫부스터' : e.is_trial_conversion ? 'Premium' : null;
  } else {
    const amount = packAmount(product);
    title = withPrice(amount ? '맹고 묶음 결제' : '결제');
    extra = amount ? `${amount}맹고` : product || null;
  }

  const sandbox = (e.environment ?? '').toUpperCase() === 'SANDBOX';
  const who = userId ? `회원 ${userId.slice(0, 8)}` : '회원 모름';
  return {
    title: sandbox ? `(테스트) ${title}` : title,
    body: [who, storeLabel(e.store), extra].filter(Boolean).join(' · '),
  };
}
