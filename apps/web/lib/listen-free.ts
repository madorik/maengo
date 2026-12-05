// Free의 하루 한 번 브리핑 듣기(2026-12-05 사용자 '너가 지금 얘기한 방식으로 코드 수정해'): 그날(KST) 먼저 듣기 시작한 브리핑(출근길이든 퇴근길이든) 하나는
// Free도 기본 목소리로 끝까지 듣는다. 그날 다른 브리핑은 Premium(플레이어가 멈추고 Premium 안내). 글 화면 '이 글 듣기' 하루 몫은 따로 남고,
// 무료로 듣는 브리핑의 소식은 그 몫에 세지 않는다. 같은 판단을 서버(lib/server/listen-access.ts)와 화면(TodayProvider)이 같이 쓴다.
// 근거(지난 7일 운영): Free가 들은 23일 중 22일이 하루 한 번(출근길 19·퇴근길 3, 둘 다 1)이라 지금 듣는 습관은 거의 그대로다.

/** 오늘 들을 수 있는 브리핑 하나(키 'YYYY-MM-DD|am') */
export interface BriefingGroup {
  key: string;
  ids: number[];
}

/** 오늘(KST) Free가 무료로 듣는 브리핑: 오늘 들은 소식 중 가장 먼저 들은 소식이 든 브리핑. 아직 없으면 null(먼저 듣는 브리핑이 그것이 된다) */
export function freeBriefingKey(groups: readonly BriefingGroup[], listenedToday: readonly { id: number; at: string }[]): string | null {
  const sorted = [...listenedToday].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const l of sorted) {
    const g = groups.find((x) => x.ids.includes(l.id));
    if (g) return g.key;
  }
  return null;
}

/** 이 소식이 든 오늘 브리핑 */
export const groupOf = (groups: readonly BriefingGroup[], id: number) => groups.find((g) => g.ids.includes(id));

/** Free가 이 소식을 브리핑으로(플레이어·끝까지) 들을 수 있는지: 오늘 브리핑 소식이고, 아직 고른 브리핑이 없거나 그 브리핑일 때 */
export function briefingFreeFor(groups: readonly BriefingGroup[], free: string | null, id: number): boolean {
  const g = groupOf(groups, id);
  return !!g && (!free || free === g.key);
}
