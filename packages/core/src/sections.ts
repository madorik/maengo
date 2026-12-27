// 분야 8개와 하루 두 번(출근길·퇴근길) 브리핑(2026-11-10 사용자, 맹고-문서/맞춤-소식.md).
// - 사용자는 키워드를 고르지 않는다. 맹고가 이 8개 분야의 비중을 맞춘다.
// - 화면의 분야 표시는 소식에 붙은 뉴스 분야 토픽(헤드라인) → 관심 분야(AI·주식 등) → 요약 카테고리 순으로 정한다.
// - 오전(낮 12시 전)에 열면 '출근길', 오후에 열면 '퇴근길'. 정해진 시각은 두지 않는다(알림 시각은 설정에서 따로).
import type { CategoryId } from './categories';
import { TOPIC_BY_ID } from './topics/dictionary';
import { isCustomTopicId } from './topics/interests';
import { isLinkTopicId } from './topics/links';
import { isPushDay } from './util/kst';

export const SECTIONS = [
  { id: 'politics', label: '정치' },
  { id: 'economy', label: '경제' },
  { id: 'society', label: '사회' },
  { id: 'life-culture', label: '생활/문화' },
  { id: 'it-science', label: 'IT/과학' },
  { id: 'world', label: '세계' },
  { id: 'sports', label: '스포츠' },
  { id: 'entertainment', label: '엔터' },
  // 2026-11-11 사용자: 온보딩에 부동산도. 전에는 경제 안에 묶였다(출퇴근하는 30~50대가 따로 챙기는 분야)
  { id: 'real-estate', label: '부동산' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

export const SECTION_IDS = SECTIONS.map((s) => s.id) as SectionId[];

export const SECTION_LABEL = Object.fromEntries(SECTIONS.map((s) => [s.id, s.label])) as Record<SectionId, string>;

export function isSection(v: unknown): v is SectionId {
  return typeof v === 'string' && (SECTION_IDS as string[]).includes(v);
}

/** 관심 분야(큰 분류) → 분야 */
const GROUP_SECTION: Readonly<Record<string, SectionId>> = {
  ai: 'it-science',
  dev: 'it-science',
  'chip-robot': 'it-science',
  stock: 'economy',
  coin: 'economy',
  // 큰 분류 없는 상세 관심사(2026-11-12): 세금·정책은 경제
  'tax-policy': 'economy',
};

/** 요약 카테고리(18개) → 분야. 기타는 없음 */
const CATEGORY_SECTION: Readonly<Record<CategoryId, SectionId | null>> = {
  ai: 'it-science',
  tech: 'it-science',
  science: 'it-science',
  design: 'life-culture',
  business: 'economy',
  marketing: 'economy',
  career: 'economy',
  finance: 'economy',
  crypto: 'economy',
  realestate: 'real-estate',
  politics: 'politics',
  society: 'society',
  world: 'world',
  entertainment: 'entertainment',
  sports: 'sports',
  beauty: 'life-culture',
  food: 'life-culture',
  travel: 'life-culture',
  life: 'life-culture',
  etc: null,
};

/**
 * 맹고가 다루는 분야(2026-11-29 사용자: '온보딩에서 관심사 고르는 거 빼자. 경제 쪽만 할 거잖아. 부동산도 하자' → 다른 분야는 '경제만 하자', 부동산은 포함).
 * 2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘'(전략 점검: 경제나 증시에 영향이 있는 것만): 경제만. 부동산 출처·비중은 마이그레이션 20261224120000_common_briefing.sql이 끈다.
 * 모든 회원의 분야 비중은 이 분야만 켜고 나머지는 0이다(새 회원은 lib/server/onboarding.ts, 이미 가입한 회원은 마이그레이션 20261129130000_focus_economy.sql·20261224120000).
 * 관심사 화면·맞춤 정보로도 이 분야 밖의 관심사는 켜지지 않는다(inFocus). 분야를 바꾸면 여기와 그 마이그레이션 같은 것을 다시 한다
 */
export const FOCUS_SECTIONS: readonly SectionId[] = ['economy'];

/**
 * 공통 브리핑(2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘', '지금은 비용 세이브가 우선이야', '나중에 사용자 늘면 다시 맞춤으로 할게').
 * 켜 두면 Free·Premium 모두 그날 그 브리핑(출근길·퇴근길)마다 같은 소식 목록·같은 이슈 분석·같은 앵커 원고를 받는다:
 * - 소식: 배송이 브리핑마다 한 번 골라(COMMON_WEIGHTS, 회원 관심사·읽은 것·맞춤 정보 없이) briefing_common에 두고 회원마다 그대로 넣는다(pipeline/src/deliveries.ts)
 * - 이슈 분석: 같은 소식 목록을 받은 회원의 것을 그대로 옮겨 쓴다. 처음 하나만 AI로 만든다(맞춤 정보·읽은 소식 없이, apps/web/lib/server/briefing-insight.ts)
 * - 앵커 원고: Premium도 공통 원고(briefing_anchors) 전체를 듣는다(apps/web/lib/server/anchor.ts). Free는 그대로 첫머리 미리 듣기
 * 맞춤 코드(회원별 고르기·맞춤 정보·회원 원고)는 지우지 않고 이 값만 false로 돌리면 예전처럼 돌아간다. 화면·스토어 문구는 그대로 둔다
 */
export const COMMON_BRIEFING = true;

/** 공통 브리핑을 고르는 비중: 맹고가 다루는 분야만 1 */
export const COMMON_WEIGHTS: Readonly<Record<string, number>> = Object.fromEntries(FOCUS_SECTIONS.map((id) => [id, 1]));

/**
 * 요약 분야(category)가 맹고 범위(경제·부동산) 밖일 때 그 소식의 토픽 관련도에 곱할 값(2026-12-04 점검).
 * 언론사 경제 섹션에 실려 '경제' 헤드라인 표(관련도 1)가 붙은 굿닥 개인정보 유출·식약처 단속·로보택시·백종원 푸드트럭이 브리핑의 17~19%였다.
 * 생활·연예·스포츠 쪽은 고르지 않게(MIN_RELEVANCE 0.4 아래), 사회는 반으로, IT·과학은 조금 낮게(AI 반도체처럼 시장에 닿는 기술 소식은 남게).
 * 정치·세계는 그대로(국회 예산·세제, 관세·전쟁은 시장에 닿는다)
 */
export function focusFactor(category: CategoryId | null | undefined): number {
  if (!category) return 1;
  if (category === 'life' || category === 'food' || category === 'travel' || category === 'beauty' || category === 'design' || category === 'entertainment' || category === 'sports') return 0.3;
  if (category === 'society') return 0.5;
  // 부동산(2026-12-24 사용자 '부동산 빼줘'): 언론사 경제 섹션에 실려 '경제' 표가 붙은 집값·청약 소식도 고르지 않게(생활 쪽과 같게)
  if (category === 'realestate') return 0.3;
  if (category === 'tech' || category === 'ai' || category === 'science') return 0.6;
  return 1;
}

/** 이 관심사(분야·관심 분야·상세 관심사)가 맹고가 다루는 분야 안인지. 내 키워드('c-…')·내 관심 링크('s-…')는 회원이 직접 적은 것이라 그대로 둔다 */
export function inFocus(topicId: string): boolean {
  if (isCustomTopicId(topicId) || isLinkTopicId(topicId)) return true;
  const s = sectionOfTopic(topicId);
  return !!s && FOCUS_SECTIONS.includes(s);
}

/** 토픽이 속한 분야: 분야 자신, 관심 분야(AI·주식 등)와 그 상세 관심사는 위 표로. 없으면 null */
export function sectionOfTopic(topicId: string): SectionId | null {
  if (isSection(topicId)) return topicId;
  const group = TOPIC_BY_ID.get(topicId)?.parent ?? topicId;
  return GROUP_SECTION[group] ?? null;
}

/** 비중에 분야가 하나라도 있으면 분야로 고르는 사람(2026-11-10 뒤 가입·온보딩) */
export function usesSections(weights: Record<string, number>): boolean {
  return Object.entries(weights).some(([t, w]) => w > 0 && isSection(t));
}

/**
 * 분야로 고르는 사람에게는 소식의 토픽에 분야를 덧붙인다(AI 소식이면 IT/과학도, 관련도는 같게). 이미 있으면 큰 관련도를 남긴다.
 * 비중은 분야 8개만 두고(관심사별 몫·돌아가며 빠지기는 분야 단위), 헤드라인이 아닌 AI·주식 소식도 IT/과학·경제로 받게 한다
 */
export function withSectionTopics<T extends { topicId: string; relevance: number }>(topics: readonly T[]): { topicId: string; relevance: number }[] {
  const out = new Map<string, number>();
  for (const t of topics) {
    out.set(t.topicId, Math.max(out.get(t.topicId) ?? 0, t.relevance));
    const s = sectionOfTopic(t.topicId);
    if (s && s !== t.topicId) out.set(s, Math.max(out.get(s) ?? 0, t.relevance));
  }
  return [...out].map(([topicId, relevance]) => ({ topicId, relevance }));
}

/**
 * 소식의 분야. topicIds는 그 소식에 붙은 토픽(cluster_topics, 관련도 순이면 좋다).
 * 뉴스 분야 토픽이 있으면 그것, 없으면 관심 분야에서, 그래도 없으면 요약 카테고리에서 고른다. 못 정하면 null
 */
export function sectionOf(input: { category?: CategoryId | null; topicIds?: readonly string[] }): SectionId | null {
  for (const t of input.topicIds ?? []) if (isSection(t)) return t;
  for (const t of input.topicIds ?? []) if (GROUP_SECTION[t]) return GROUP_SECTION[t]!;
  return input.category ? CATEGORY_SECTION[input.category] ?? null : null;
}

/** 하루 두 번 브리핑의 몫. 한국 시각 낮 12시 전이면 오전(출근길) */
export type BriefingSlot = 'am' | 'pm';

export function briefingSlot(now: Date = new Date()): BriefingSlot {
  const kstHour = (now.getUTCHours() + 9) % 24;
  return kstHour < 12 ? 'am' : 'pm';
}

export const SLOT_LABEL: Readonly<Record<BriefingSlot, string>> = { am: '출근길', pm: '퇴근길' };

/**
 * 그 브리핑을 부르는 이름. 주말(그 브리핑 날짜가 토·일)에는 출근길·퇴근길 대신 오전·오후(2026-12-06 사용자 '주말에는 출근길이라고 하지 말고 오전 오후로').
 * 평일 공휴일(신정·설 연휴)도 회사에 가지 않는 날이라 같다(2026-12-27, 알림을 쉬는 날과 한 규칙). 연말 휴장(12-31)은 나가는 날이라 그대로 출근길.
 * date는 'YYYY-MM-DD'(KST 날짜). 소개·마케팅 문구('출퇴근길 듣기')는 그대로 두고, 그날 브리핑 이름(오늘 화면·플레이어·보관함·알림·앵커 원고·도장)에 쓴다
 */
export function slotName(slot: BriefingSlot, date: string): string {
  if (!isPushDay(date)) return slot === 'am' ? '오전' : '오후';
  return SLOT_LABEL[slot];
}

/**
 * 출퇴근 브리핑 알림이 여는 주소의 앞부분(pipeline deliveries.ts가 뒤에 '&issue=0'을 붙이기도 한다).
 * 받은 알림 목록(notifications)에서 그 브리핑 줄을 찾을 때도 쓴다: 같은 브리핑은 한 줄만, 그 브리핑을 보면 읽음(2026-12-08)
 */
export const briefingPushPath = (date: string, slot: BriefingSlot) => `/today?from=push&slot=${slot}&d=${date}`;

/** 이번 주 리포트 화면 주소의 앞부분. 리포트 알림(…&from=push)·일정 결과 알림(…&from=result)이 이걸로 시작한다 */
export const reportPath = (start: string) => `/report?d=${start}`;
