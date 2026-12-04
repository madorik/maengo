// 소식 요약 다듬기(2026-12-04 품질 점검, 사용자 '전체 다해'): 요약 모델이 짧은 속보를 분량에 맞추려고 제도 풀이('사이드카는 ~하는 제도예요')와
// 막연한 끝맺음('이목이 쏠리고 있어요'·'확인이 필요해요')으로 채웠고, 오늘의 이슈 분석이 그 문장을 근거로 옮겨 썼다.
// 지시(PROMPT_VERSION 10)로 줄이되, 모델이 지키지 않아도 저장 전에 그런 문장을 뺀다. 문장을 다 빼면 원래대로 둔다(빈 요약을 만들지 않는다).

/** 제도·용어를 풀이하는 문장 */
const DEFINITION = /(?:제도|장치|조치|용어|절차)(?:이에요|예요)\.?$|(?:위해|위한)\s?(?:운용|마련|도입)(?:돼요|됐어요|되고 있어요)\.?$|(?:위해|위한)\s(?:마련된|도입된)\s(?:제도|장치)/;

/** 무엇이 달라지는지 없이 끝나는 막연한 문장 */
const VAGUE = /(?:이목이 쏠리고 있어요|이목이 쏠려요|이목이 집중되고 있어요|귀추가 주목돼요|주목돼요|주목받고 있어요|지켜봐야 해요|지켜볼 필요가 있어요|관심이 모아지고 있어요|관심이 모아져요|확인이 필요해요|확인할 필요가 있어요|어떻게 이어질지[^.]*|어떤 흐름을 보일지[^.]*|얼마나 진정될지[^.]*)\.?$/;

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/** 문장 하나가 빼야 할 문장인지(풀이·막연한 끝맺음) */
export const fillerSentence = (s: string) => DEFINITION.test(s) || VAGUE.test(s);

/** 글 한 덩어리에서 빼야 할 문장을 뺀다. 다 빠지면 원래 글 */
function tidyText(text: string): string {
  const kept = sentences(text).filter((s) => !fillerSentence(s));
  return kept.length ? kept.join(' ') : text;
}

/**
 * 짧은 요약·본문 문단에서 풀이·막연한 문장을 뺀다. 문단이 통째로 비면 그 문단을 빼고(문단이 하나도 안 남으면 원래 본문),
 * 짧은 요약은 비지 않게(다 빠지면 원래)
 */
export function tidySummary(s: { short: string; body: string[] }): { short: string; body: string[] } {
  const body = s.body.map((p) => sentences(p).filter((x) => !fillerSentence(x)).join(' ')).filter(Boolean);
  return { short: tidyText(s.short), body: body.length ? body : s.body };
}
