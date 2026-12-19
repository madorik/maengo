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
