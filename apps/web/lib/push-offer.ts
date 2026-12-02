// 앱 알림 권유 띠(components/app/AppPushOffer.tsx)를 언제 띄울지. 이 기기 기록(localStorage)만 보는 계산(테스트: __tests__/push-offer.test.ts).
// 처음 한 번 묻고, 2026-12-02 사용자 '앱을 종료했다가 다시 들어왔을 때도 가끔씩 알림 켜서 출퇴근 시간에 브리핑 받으시겠어요? 라고 물어보자'로
// 마지막으로 물은 지 OFFER_AGAIN_MS가 지났으면 다시 묻는다(✕를 눌렀어도). 모두 OFFER_MAX번 물었으면 그만(설정 > 알림에서는 언제든 켠다).

export const OFFER_KEY = 'maengo_app_push_offer';
/** 다시 묻는 간격 */
export const OFFER_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
/** 처음을 포함해 이만큼 물었으면 더 묻지 않는다 */
export const OFFER_MAX = 5;

/** 물은 횟수와 마지막으로 물은 때(ms). 물었다 = 가려지지 않고 보였거나 답했다 */
export interface OfferRecord {
  n: number;
  at: number;
}

/** 'first' 처음 묻기, 'again' 다시 묻기 */
export type OfferKind = 'first' | 'again';

/**
 * 저장된 기록을 읽는다. 없으면 null.
 * 예전 기록 '1'(2026-12-02 전, 띠가 뜨는 순간 남겼다. 기능 안내 밑에 깔려 못 본 사람도 있다)은 언제인지 몰라 한 번 물은 것으로 보고 바로 다시 묻게 한다
 */
export function parseOfferRecord(raw: string | null): OfferRecord | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<OfferRecord> | null;
    if (v && typeof v === 'object' && Number.isFinite(v.n) && Number.isFinite(v.at)) return { n: v.n!, at: v.at! };
  } catch {}
  return { n: 1, at: 0 };
}

/** 지금 띄울지. null이면 띄우지 않는다 */
export function offerKind(rec: OfferRecord | null, now: number): OfferKind | null {
  if (!rec) return 'first';
  if (rec.n >= OFFER_MAX) return null;
  return now - rec.at >= OFFER_AGAIN_MS ? 'again' : null;
}

/** 한 번 물은 뒤의 기록 */
export function nextOfferRecord(rec: OfferRecord | null, now: number): OfferRecord {
  return { n: (rec?.n ?? 0) + 1, at: now };
}
