import type { Outlook } from '@maengo/core/outlook';
import { eventPushName, morningResults, resultRank, resultScore, resultTitle, titleHits, untoldSince } from '@maengo/core/result';
import { sameStory } from '@maengo/core/same-story';
import { bodyLine, TITLE_MAX } from './push-copy';

// 밤사이 나온 리포트 일정 결과를 출근길 브리핑 소식에 꼭 넣기(2026-12-26 리포트 점검: 12-16·17·24 출근길에 전날 밤 미국 지표 결과가 없었다.
// 결과 기사는 아침 수집에 들어와 있었지만 점수에 밀렸다. 0시 뒤 결과는 따로 알리지 않고 출근길이 전하기로 해서(core/result resultDelivery) 더 있어야 한다)

export interface NightResult {
  title: string;
  /** 결과 기사 주소 */
  urls: string[];
  /** 결과 기사를 찾은 검색어 */
  keywords: string[];
}

/** 결과 기사를 소식에 넣는 수 */
const NIGHT_ITEMS = 2;

/** 그날 출근길 소식에 넣을 결과(앞세울 것부터 많아야 둘). 쉬는 날 뒤 첫 아침이면 쉬는 사이 나온 큰 결과까지(core/result morningResults) */
export function overnightResults(outlooks: readonly Pick<Outlook, 'events' | 'results' | 'resultWatch'>[], date: string, now: Date): NightResult[] {
  const list = outlooks
    .flatMap((o) => Object.entries(o.results ?? {}).map(([k, r]) => ({ at: Date.parse(r.at), e: o.events[Number(k)], r, w: o.resultWatch?.[k] })))
    .flatMap((x) => (x.e && x.at <= now.getTime() ? [{ ...x, rank: resultRank(x.e, x.r) }] : []));
  return morningResults(list, date, NIGHT_ITEMS).map((x) => ({ title: x.e!.title, urls: x.r.sources.map((s) => s.url), keywords: [...new Set([...(x.w?.keywords ?? []), ...(x.w?.extra ?? [])])] }));
}

/** 증시 마감 기사. 제목에 '물가'가 있어도 결과 기사로 세지 않는다: 결과의 되풀이로 빼면 줄기 첫 자리인 뉴욕 마감이 빈다 */
export const MARKET_CLOSE = /증시|나스닥|다우|S&P|코스피|코스닥/;

/** 이 소식이 그 결과를 알리는 기사인지: 검색어가 제목에 있고, 결과를 알리는 제목이며, 그사이(기본 밤사이 14시간) 들어온 것 */
export const tellsResult = (r: NightResult, title: string | null | undefined, ageHours: number, maxHours = 14): boolean =>
  !!title && !MARKET_CLOSE.test(title) && ageHours <= maxHours && r.keywords.length > 0 && titleHits(title, r.keywords) && resultScore(title) > 0;

// ---- 아침 알림 제목으로 올리는 밤사이 결과 ----
// 2027-01-02 사용자 '응 추천한 세 가지도 이어서 만들어줘' 중 첫째: 저녁에 예고한 일정의 결과를 다음 날 아침 알림이 답하게.
// 12-27 저녁 알림은 '목요일 FOMC 의사록 공개…'였는데 결과(12-31 04:25, 거의 전원이 추가 인상 지지)가 나온 아침 알림은 '다우 5만선 아래 마감, 사흘째 하락'이었고,
// 밤에 나온 결과는 Premium에게도 푸시가 없어(core/result resultDelivery 'bell') 아무도 알림으로 받지 못했다

/** 원래 제목이 이만한 시장 사건이면 그대로 둔다 */
const BIG_MOVE = /급락|급등|폭락|폭등|사이드카|서킷|쇼크/;
const BIG_MOVE_PCT = 2;
const bigMove = (title: string) =>
  BIG_MOVE.test(title) || (MARKET_CLOSE.test(title) && [...title.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some((m) => Number(m[1]) >= BIG_MOVE_PCT));

export interface NightNews {
  /** 일정 이름('미국 FOMC 의사록') */
  name: string;
  /** 결과가 든 알림 제목('FOMC 의사록, 거의 전원이 추가 인상 지지') */
  title: string;
  /** Premium이 이미 그때 푸시로 받았다(밤 10:30 미국 지표). 새벽·쉬는 날이라 종에만 남은 결과면 false */
  pushed: boolean;
}

/**
 * 그날 아침 알림 제목으로 올릴 만한, 아직 알림으로 전하지 않은 결과(예상과 다른 것 → 큰 일정 → 늦게 나온 것 차례). 결과를 제목에 담지 못하는 것('…, 결과 나왔다')은 뺀다.
 * Premium에게 전하기를 마친 것만: 06:30~07:30에 나와 07:30에 보낼 결과를 Free가 07:10에 먼저 알게 되지 않게('먼저 아는 건 Premium')
 */
export function nightNews(outlooks: readonly Pick<Outlook, 'events' | 'results'>[], date: string): NightNews[] {
  const since = untoldSince(date);
  const until = Date.parse(`${date}T07:10:00+09:00`);
  return outlooks
    .flatMap((o) => Object.entries(o.results ?? {}).map(([k, r]) => ({ e: o.events[Number(k)], r })))
    .flatMap(({ e, r }) => {
      const at = Date.parse(r.at);
      if (!e || !r.pushed || !(at >= since && at <= until) || Date.parse(r.pushed.at) > until) return [];
      // 재검토가 틀렸다고 했는데 못 고친 결과는 제목으로 쓰지 않는다
      if (r.review?.notes?.some((n) => n.key === 'headline' && n.action === 'kept')) return [];
      const name = eventPushName(e);
      const title = resultTitle(name, r);
      if (!title || title.length > TITLE_MAX) return [];
      const rank = resultRank(e, r);
      return rank ? [{ name, title, pushed: r.pushed.count > 0, rank, at }] : [];
    })
    .sort((a, b) => b.rank - a.rank || b.at - a.at)
    .map(({ name, title, pushed }) => ({ name, title, pushed }));
}

/**
 * 아침 알림을 밤사이 결과로: 제목은 결과, 본문은 원래 제목('다우 5만선 아래 마감, 사흘째 하락'). 바꿀 것이 없으면 null(원래 문구 그대로).
 * 원래 제목이 큰 시장 사건이거나 이미 그 결과 이야기면 그대로 두고, Premium은 이미 푸시로 받은 결과를 되풀이하지 않는다.
 * issue는 그 결과를 다룬 이슈 차례(누르면 그 이슈 시트가 열린다). 없으면 null
 */
export function leadNight(
  copy: { title: string; body: string },
  news: readonly NightNews[],
  opts: { premium: boolean; flows?: readonly { title: string; fact?: string }[] },
): { title: string; body: string; issue: number | null } | null {
  if (bigMove(copy.title)) return null;
  const hit = news.find((n) => !(opts.premium && n.pushed));
  if (!hit) return null;
  // 뉴스 제목과 견주는 자리라 sameStory로(toldResult는 결과 알림 제목끼리만): '미국 국채 금리 상승에 기술주 약세'는 의사록 이야기가 아니다
  const same = (t: string) => sameStory(t, hit.title) || sameStory(t, hit.name);
  if (same(copy.title)) return null;
  const at = (opts.flows ?? []).findIndex((f) => same(`${f.title} ${f.fact ?? ''}`));
  return { title: hit.title, body: bodyLine(copy.title, hit.title) || bodyLine(copy.body, hit.title), issue: at < 0 ? null : at };
}
