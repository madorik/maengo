/**
 * 오늘의 이슈 분석 화면에 쓰는 글 고르기(관심 꼬리표 줄이기·숫자 글 다듬기). 2026-12-04 형식 21 숫자판으로 바꾸며 카드용(핵심 요약 두 줄·두 번째 관심)은 뺐다.
 * 화면(components/today/issue/)과 떼어 두어 시험한다(lib/__tests__/insight-card.test.ts)
 */

/** 분야 꼬리표('고른 경제 분야'·'자주 보는 경제')인지. 회원이 고른 사정·내 키워드보다 뒤로 미룬다 */
function isSectionLabel(label: string): boolean {
  return /^고른 .+ 분야$/.test(label) || /^자주 보는 /.test(label);
}

/**
 * 꼬리표를 카드의 '○○에 부담 요인' 자리에 맞게 줄인다: 앞말(신경 쓰는·관심 있는·내 키워드)은 떼고, 분야는 '경제 분야'처럼.
 * 예: '신경 쓰는 국내 주식' → '국내 주식', '고른 IT/과학 분야' → 'IT/과학 분야', '자주 보는 경제' → '경제 분야', 'IT·개발 일' → 그대로
 */
export function shortLabel(label: string): string {
  return label
    .trim()
    .replace(/^(신경 쓰는|관심 있는|내 키워드) /, "")
    .replace(/^고른 (.+) 분야$/, "$1 분야")
    .replace(/^자주 보는 (.+)$/, "$1 분야");
}

/** 카드가 짚을 관심 하나: 흐름이 닿는 관심(links) 가운데 회원이 고른 사정·내 키워드를 분야보다 먼저. 없으면 빈 문자열(성격만 보인다) */
export function whoOf(links: string[] | undefined): string {
  const list = links ?? [];
  const pick = list.find((l) => !isSectionLabel(l)) ?? list[0];
  return pick ? shortLabel(pick) : "";
}

/** 핵심 숫자를 크게 쓸 때: 앞의 '-'는 길이가 맞는 빼기 기호(−)로 */
export function figureText(value: string): string {
  return value.trim().replace(/^-/, "−");
}

/**
 * 숫자와 단위가 줄바꿈으로 떨어지지 않게: '16조 5,600억 원'의 띄어쓰기를 줄바꿈 없는 칸으로
 * (흐름 상세의 확인된 사실, 2026-11-28: 줄 고르기에서 '5,600억 / 원'으로 갈렸다)
 */
export function keepNumbers(s: string): string {
  return s.replace(/(\d[\d,.]*[조억만천]?) (?=[\d,.]+[조억만천]?|원|달러|엔|위안|유로|명|개|건|곳|배|포인트)/g, "$1 ");
}
