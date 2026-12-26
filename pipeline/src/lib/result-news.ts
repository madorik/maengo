import { addDays } from '@maengo/core/kst';
import type { Outlook } from '@maengo/core/outlook';
import { resultScore, titleHits } from '@maengo/core/result';

// 밤사이 나온 리포트 일정 결과를 출근길 브리핑 소식에 꼭 넣기(2026-12-26 리포트 점검: 12-16·17·24 출근길에 전날 밤 미국 지표 결과가 없었다.
// 결과 기사는 아침 수집에 들어와 있었지만 점수에 밀렸다. 0시 뒤 결과는 따로 알리지 않고 출근길이 전하기로 해서(core/result resultDelivery) 더 있어야 한다)

/** 전날 이 시각(KST) 뒤에 나온 결과가 출근길 몫이다(그 전 것은 전날 퇴근길이 다뤘다) */
export const overnightSince = (date: string): number => Date.parse(`${addDays(date, -1)}T17:10:00+09:00`);

export interface NightResult {
  title: string;
  /** 결과 기사 주소 */
  urls: string[];
  /** 결과 기사를 찾은 검색어 */
  keywords: string[];
}

/** 그날 출근길이 전할 밤사이 결과(늦게 나온 것부터) */
export function overnightResults(outlooks: readonly Pick<Outlook, 'events' | 'results' | 'resultWatch'>[], date: string, now: Date): NightResult[] {
  const since = overnightSince(date);
  return outlooks
    .flatMap((o) =>
      Object.entries(o.results ?? {}).map(([k, r]) => ({ at: Date.parse(r.at), e: o.events[Number(k)], r, w: o.resultWatch?.[k] })),
    )
    .filter((x) => x.e && x.at >= since && x.at <= now.getTime())
    .sort((a, b) => b.at - a.at)
    .map((x) => ({ title: x.e!.title, urls: x.r.sources.map((s) => s.url), keywords: [...new Set([...(x.w?.keywords ?? []), ...(x.w?.extra ?? [])])] }));
}

/** 증시 마감 기사. 제목에 '물가'가 있어도 결과 기사로 세지 않는다: 결과의 되풀이로 빼면 줄기 첫 자리인 뉴욕 마감이 빈다 */
export const MARKET_CLOSE = /증시|나스닥|다우|S&P|코스피|코스닥/;

/** 이 소식이 그 결과를 알리는 기사인지: 검색어가 제목에 있고, 결과를 알리는 제목이며, 밤사이 들어온 것 */
export const tellsResult = (r: NightResult, title: string | null | undefined, ageHours: number): boolean =>
  !!title && !MARKET_CLOSE.test(title) && ageHours <= 14 && r.keywords.length > 0 && titleHits(title, r.keywords) && resultScore(title) > 0;
