// ── 장 마감 숫자(2026-12-13 브리핑 큰 제목 점검, '진행해'): 12-11 코스피 −5.36% 날 코스피 묶음의 대표 글이 14:58 장중 기사라
// 마감 기사(15:32~16:14)가 들어온 뒤에도 요약 제목이 '코스피 4% 급락, 매도 사이드카 발동'이었고, 퇴근길 큰 제목 36개 중 30개가 장중 숫자를 썼다(마감 숫자 0개).
// 요약은 묶음마다 한 번이라(배송·1분 긴급 브리핑이 처음 만든 것) 마감 뒤에도 바뀌지 않았다.

/** 국내 증시(지수·환율) 이야기인지 볼 제목 말 */
export const KRX_STORY = /코스피|코스닥|국내 증시|한국 증시|원·달러|원\/달러|원-달러|달러 ?환율/;

/** 한국 시각 15:30(국내 장 마감) 뒤 ~ 다음 날 9시 전에 나온 글인지: 그 거래일 마감 숫자가 있는 글 */
export function afterKrxClose(iso: string | null): boolean {
  if (!iso) return false;
  const kst = new Date(Date.parse(iso) + 9 * 3600_000);
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  return minutes >= 15 * 60 + 30 || minutes < 9 * 60;
}

/**
 * 국내 증시 묶음의 맨 앞 글(사실의 기준)이 장중 글이고 그보다 늦은 마감 뒤 글이 있으면, 가장 늦은 마감 뒤 글을 맨 앞으로.
 * 나머지 차례는 그대로(대표 글은 둘째가 된다)
 */
export function closeFirst<T extends { kind: string; title: string; published_at: string | null }>(members: T[]): T[] {
  const head = members[0];
  if (!head || afterKrxClose(head.published_at) || !KRX_STORY.test(head.title)) return members;
  const headAt = Date.parse(head.published_at ?? '') || 0;
  const late = members
    .filter((m) => m.kind === 'article' && KRX_STORY.test(m.title) && afterKrxClose(m.published_at) && Date.parse(m.published_at!) > headAt)
    .sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!))[0];
  return late ? [late, ...members.filter((m) => m !== late)] : members;
}
