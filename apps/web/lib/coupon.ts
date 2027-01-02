// 할인 코드(2026-12-03 사용자: '프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야'). 화면과 서버가 같이 쓰는 것(lib/server/coupon.ts).

/** 결제 페이지에 보이는 이름(사용자 말 '프로모션 할인코드') */
export const PROMO_CODE_NAME = "할인 코드";

/** 할인 코드를 표 모양(대문자, 띄어쓰기 없음)으로. 꼴이 맞지 않으면 null */
export function normalizePromoCode(raw: string): string | null {
  const code = raw.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9-]{4,32}$/.test(code) ? code : null;
}

/** 한 장짜리 코드 만들기용 글자(헷갈리는 0·O·1·I·L은 뺀다) */
const CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** 한 장짜리 할인 코드(앞말-무작위 8자). random은 0 이상 1 미만 수를 주는 함수(서버는 crypto) */
export function randomPromoCode(prefix: string, random: () => number): string {
  let body = "";
  for (let i = 0; i < 8; i++) body += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
  const head = prefix.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  return head ? `${head}-${body}` : body;
}

// ---- 결제일 미루기 쿠폰의 상태(coupons.extend_error) ----
// 'trial' 체험·결제 재시도 중이라 첫 결제 뒤에 / 'retry:까닭' 잠깐 안 됨, 다음 결제 반영 때 다시 / 'retry:claim:ms' 지금 미루는 중 / 'failed:까닭' 다시 해도 같음(문의)

/** 잠깐 안 돼서 다음 결제 뒤에 미뤄 줄 때 보여 줄 말 */
export const EXTEND_LATER = "지금은 다음 결제일을 미루지 못했어요. 다음 결제가 되면 그다음 결제일을 미뤄 드릴게요.";

/** '지금 내가 미루는 중' 표시. 도중에 끊겨도 2분 뒤엔 다시 할 수 있게 시각을 적는다 */
export const extendClaim = (now: number): string => `retry:claim:${now}`;

/** 결제가 반영될 때 이 쿠폰으로 다시 미뤄도 되는지: 다시 해도 같은 실패와, 방금 다른 쪽이 미루기 시작한 것은 건드리지 않는다 */
export function canRetryExtend(error: string | null, now: number): boolean {
  if (error?.startsWith("failed:")) return false;
  const claimed = error?.match(/^retry:claim:(\d+)$/)?.[1];
  return !claimed || now - Number(claimed) > 120_000;
}

/** 아직 못 미룬 쿠폰을 무엇이라고 안내할지 */
export const extendWait = (error: string | null): "trial" | "retry" | "failed" => (error === "trial" ? "trial" : error?.startsWith("retry:") ? "retry" : "failed");
