// 앱 알림 권유 띠(components/app/AppPushOffer.tsx)를 언제 띄울지. 이 기기 기록(localStorage)만 보는 계산(테스트: __tests__/push-offer.test.ts).
// 처음 한 번 묻고, 2026-12-02 사용자 '앱을 종료했다가 다시 들어왔을 때도 가끔씩 알림 켜서 출퇴근 시간에 브리핑 받으시겠어요? 라고 물어보자'로
// 마지막으로 물은 지 OFFER_AGAIN_MS가 지났으면 다시 묻는다(✕를 눌렀어도). 모두 OFFER_MAX번 물었으면 그만(설정 > 알림에서는 언제든 켠다).
// 2026-12-12 가입 EARLY_MS 안에는 다음 날(한국 날짜가 바뀌면) 다시 묻는다(사용자 '응 다음 날 다시 묻게 바꾸고 커밋푸시해'): 가입 다음 날 다시 들은 사람이
// 24시간 안에 알림을 켠 11명 중 6명, 안 켠 28명 중 1명이었는데, 첫날 권유를 넘기면 다음 권유가 3일 뒤라 다음 날 돌아오는 구간을 놓쳤다(그로스 점검 2차).

import { kstDate } from '@maengo/core/kst';

export const OFFER_KEY = 'maengo_app_push_offer';
/** 다시 묻는 간격 */
export const OFFER_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
/** 처음을 포함해 이만큼 물었으면 더 묻지 않는다 */
export const OFFER_MAX = 5;
/** 가입하고 이 기간 안이면 날이 바뀔 때마다 다시 묻는다 */
export const EARLY_MS = 3 * 24 * 60 * 60 * 1000;
/** 가입하고 이 기간 안에 한 번도 안 물었으면 처음 묻기는 들은 직후로 미룬다(offerKind) */
export const LISTEN_FIRST_MS = 24 * 60 * 60 * 1000;
/** 이만큼 안에 물었으면 들은 직후에도 다시 묻지 않는다(recentlyAsked) */
export const RECENT_ASK_MS = 30 * 60 * 1000;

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

/** 지금 띄울지. null이면 띄우지 않는다. signedUpAt: 가입 시각(ms, 가입 7일 안일 때만 안다) */
export function offerKind(rec: OfferRecord | null, now: number, signedUpAt: number | null = null): OfferKind | null {
  // 가입 첫날 아직 한 번도 안 물었으면 들어 보기 전엔 묻지 않는다(2026-12-25 온보딩 점검 2번 '들어 본 뒤에 물어야 네가 나온다'):
  // 기능 안내가 들은 사람에겐 듣고 나서, 안 들은 사람에겐 맨 끝에 묻는다(2026-12-26). 안내를 도중에 닫은 사람은 처음 다 들은 순간 띠('listen')가 묻는다. 다음 날부터는 그대로 처음 묻기
  if (!rec) return signedUpAt !== null && now - signedUpAt >= 0 && now - signedUpAt < LISTEN_FIRST_MS ? null : 'first';
  if (rec.n >= OFFER_MAX) return null;
  if (now - rec.at >= OFFER_AGAIN_MS) return 'again';
  const early = signedUpAt !== null && now - signedUpAt < EARLY_MS;
  return early && kstDate(new Date(now)) > kstDate(new Date(rec.at)) ? 'again' : null;
}

/** 방금(30분 안) 물었는지: 기능 안내에서 들은 뒤 물었는데 안내가 끝나자마자 들은 직후 띠가 또 묻지 않게 */
export function recentlyAsked(rec: OfferRecord | null | undefined, now: number): boolean {
  return !!rec && now - rec.at >= 0 && now - rec.at < RECENT_ASK_MS;
}

/** 들은(읽은) 직후 묻기: 이만큼 지나면 다시, 모두 LISTEN_ASK_MAX번까지. 앱을 열 때 묻는 OFFER_MAX와 따로 센다 */
export const LISTEN_ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
export const LISTEN_ASK_MAX = 4;

/**
 * 들은 직후 지금 물어도 되는지. 예전엔 기기마다 평생 한 번이었다(기록 '1').
 * 2026-12-26 점검: 가장 자주 오는 Free(보름에 10일, 앵커 8번)가 알림이 꺼진 채였다. 권유 횟수를 다 써도, 계속 듣는 사람에게는 듣고 난 순간 7일에 한 번 묻는다
 */
export function listenAskDue(raw: string | null, now: number): boolean {
  const rec = raw === "1" ? { n: 1, at: 0 } : parseOfferRecord(raw);
  return !rec || (rec.n < LISTEN_ASK_MAX && now - rec.at >= LISTEN_ASK_AGAIN_MS);
}

/** 한 번 물은 뒤의 기록 */
export function nextOfferRecord(rec: OfferRecord | null, now: number): OfferRecord {
  return { n: (rec?.n ?? 0) + 1, at: now };
}
