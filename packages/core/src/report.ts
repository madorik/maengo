import type { CategoryId } from './categories';
import { INVESTING_ADVICE } from './context';
import type { MarketKey, ReportMarket } from './markets';
import { addDays } from './util/kst';

// 리포트 공용 규칙: 기간 셈·이름, 예전 '지난주 리포트'(2026-11-10~11-29, ReportData v1)의 저장 모양과 화면용 요약, 투자 권유 거르기.
// 2026-11-29부터 새로 만드는 리포트는 '이번 주 리포트'(앞으로의 일정 미리 보기, outlook.ts AheadData v2)다. v1은 지난 리포트를 다시 볼 수 있게 보여 주기만 한다
// (만드는 코드는 걷어 냈다, git 기록에 있다). 월간은 처음에 같이 만들었다가 뺐다(2026-11-10). period 인자는 저장 모양(reports.period)과 맞추려고 남겨 둔다.
// DB는 만지지 않는다. 만드는 쪽은 pipeline/src/reports.ts, 보여 주는 쪽은 apps/web/app/(app)/(main)/report. 정책은 맹고-문서/리포트.md.
// 날짜는 모두 KST 'YYYY-MM-DD'. 주간은 월~일.

export type ReportPeriod = 'week';
export const isReportPeriod = (v: unknown): v is ReportPeriod => v === 'week';

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** 그 날이 든 주의 월요일 */
export function weekStart(date: string): string {
  const wd = weekday(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

/** 기간 마지막 날(포함, 일요일) */
export const periodEnd = (_period: ReportPeriod, start: string) => addDays(start, 6);

const ORDINAL = ['첫째', '둘째', '셋째', '넷째', '다섯째'];

/** '11월 둘째 주'(그 주 월요일이 그 달 몇 번째 월요일인지). 올해가 아니면 앞에 '2025년 ' */
export function reportTitle(_period: ReportPeriod, start: string, today?: string): string {
  const m = Number(start.slice(5, 7));
  const d = Number(start.slice(8, 10));
  const year = today && today.slice(0, 4) !== start.slice(0, 4) ? `${start.slice(0, 4)}년 ` : '';
  return `${year}${m}월 ${ORDINAL[Math.floor((d - 1) / 7)]} 주`;
}

/** '11.3 ~ 11.9' */
export function reportRange(period: ReportPeriod, start: string): string {
  const end = periodEnd(period, start);
  const md = (s: string) => `${Number(s.slice(5, 7))}.${Number(s.slice(8, 10))}`;
  return `${md(start)} ~ ${md(end)}`;
}

// ---- 저장 모양(reports.data) ----

export interface ReportCounts {
  /** 받은 소식(그날 보여 준 것만, feed_days.visible) */
  received: number;
  /** 그중 읽거나 들은 소식 */
  consumed: number;
  /** 그중 들은 소식 */
  listened: number;
  /** 그중 북마크한 소식 */
  bookmarked: number;
}

export interface ReportGroup {
  /** 큰 분류 id(상세 관심사는 부모로 묶는다). 내 키워드 'c-…'·내 관심 링크 's-…'·뉴스 분야는 그대로 */
  id: string;
  name: string;
  received: number;
  consumed: number;
  /** 앞 기간에 읽거나 들은 수(앞 기간 기록이 없으면 0) */
  prevConsumed: number;
}

export interface ReportItem {
  title: string;
  category: CategoryId;
  /** 그 기간에 처음 받은 날(KST). 지표 선 그래프에 그날을 점으로 찍는다. 2026-11-25 전 리포트에는 없다 */
  date?: string;
}

/** 소식이 그 관심사에 어느 쪽이었는지(오늘의 흐름과 같은 말): 긍정 요인·부담 요인·지켜볼 변수 */
export type ReportTone = 'plus' | 'minus' | 'watch';
export const REPORT_TONES: readonly ReportTone[] = ['minus', 'plus', 'watch'];
export const isReportTone = (v: unknown): v is ReportTone => v === 'plus' || v === 'minus' || v === 'watch';
export const TONE_NAME: Record<ReportTone, string> = { plus: '긍정 요인', minus: '부담 요인', watch: '지켜볼 변수' };

/** 맞춤 체크 한 칸(관심사 하나) */
export interface ReportInterest {
  about: string;
  title: string;
  text: string;
  /** 흐름을 바꾼 소식(그 관심사에 가장 크게 닿은 것) */
  ids: number[];
  /** 2026-11-25부터(내 관심사에 준 영향): 그 관심사에 이번 주 소식이 전체로 어느 쪽이었는지 */
  tone?: ReportTone;
  /** 그 관심사에 닿은 소식 번호를 쪽마다(한 소식은 한 쪽에만) */
  tally?: Record<ReportTone, number[]>;
  /** 이 관심사와 가장 가까운 시장 지표(ReportData.markets에 있는 것만) */
  metric?: MarketKey;
  /** 다음 주 이 관심사에서 확인할 것 */
  next?: string;
}

export interface ReportDigest {
  /** 한 줄 총평 */
  headline: string;
  /** 분야별 정리(소식이 많은 분야부터 최대 4개) */
  sections: { group: string; summary: string; ids: number[] }[];
  /** 여러 소식에 거듭 나온 말(최대 5개). 화면에서 내 관심사에 없는 말이면 '내 키워드로 넣기' */
  keywords: { word: string; ids: number[] }[];
  /**
   * 맞춤 체크(2026-11-11 사용자: 주간 리포트도 맞춤형 인사이트로): 회원이 알려 준 사정(내 맞춤 정보)과 읽거나 들은 소식을 바탕으로 이번 주 소식이 무슨 뜻이었는지, 최대 3개.
   * 근거(사정·읽은 소식)가 없거나 설정에서 맞춤 인사이트를 껐으면 없다. 이 칸이 생기기 전 리포트에도 없다
   */
  personal?: ReportInterest[];
  /** 다음 주 지켜볼 것(소식에 나온 발표·일정·수치), 최대 3개. 이 칸이 생기기 전 리포트에는 없다 */
  next?: { text: string; ids: number[] }[];
  /** 지난주 경제(2026-11-25): 시장 지표가 왜 그렇게 움직였는지. 지표를 못 받았거나 소식에서 원인을 못 찾으면 없다 */
  economy?: { headline: string; notes: { key: MarketKey; text: string }[] };
}

/** 하루치(요일별 차트): 그날 받은 소식과 그중 본(읽거나 들은) 소식 */
export interface ReportDay {
  date: string;
  received: number;
  consumed: number;
}

/** 큰 소식(무게 major·notable)을 받은 수와 그중 본 수 */
export interface ReportShare {
  received: number;
  consumed: number;
}

export interface ReportData {
  v: 1;
  counts: ReportCounts;
  /** 앞 기간 숫자. 앞 기간에 받은 소식이 없으면 null(견주지 않는다) */
  prev: ReportCounts | null;
  /** 분야별 받은·읽은 수, 받은 수 많은 순 */
  groups: ReportGroup[];
  /** 이 기간에 새로 넣은 관심사(온보딩·내 관심 링크 제외) */
  added: { id: string; name: string }[];
  digest: ReportDigest;
  /** 놓친 주요 소식(무게가 큰데 읽지도 듣지도 않은 것, 최대 3개) */
  missed: number[];
  /** 위에서 가리키는 소식의 제목(리포트를 만든 때 그대로) */
  items: Record<string, ReportItem>;
  /** 맞춤 인사이트를 켠 회원의 리포트인지. 끈 회원은 읽은 기록으로 만든 알림 문구를 쓰지 않는다(2026-11-19). 이 칸이 생기기 전 리포트에는 없다 */
  personalized?: boolean;
  /** 요일별(월~일 7칸) 받은·본 소식(2026-11-19 차트). 이 칸이 생기기 전 리포트에는 없다 */
  days?: ReportDay[];
  /** 이 주에 앱을 연 날(KST 날짜)과 앞 주에 연 날 수. 못 읽었으면 없다 */
  openDays?: string[];
  prevOpenDays?: number | null;
  /** 큰 소식을 얼마나 챙겨 봤는지(major·notable 따로) */
  weight?: { major: ReportShare; notable: ReportShare };
  /** 앞 주와 그 주의 시장 지표(한국은행 ECOS, 2026-11-25). 못 받았으면 없다 */
  markets?: ReportMarket[];
  /** 정리한 모델(gpt-6-luna·gemini-3.1-flash-lite, 2026-11-25~). 품질을 견줄 때 본다 */
  model?: string;
}

/** 관심사들에 닿은 소식을 쪽마다 센다(같은 소식이 여러 관심사에 닿아도 한 번). 쪽을 나눈 칸이 없으면 null */
export function toneTotals(personal: readonly ReportInterest[] | undefined): Record<ReportTone, number> | null {
  const withTally = (personal ?? []).filter((p) => p.tally);
  if (!withTally.length) return null;
  const seen = new Map<number, ReportTone>();
  for (const p of withTally) for (const t of REPORT_TONES) for (const id of p.tally![t]) if (!seen.has(id)) seen.set(id, t);
  const out: Record<ReportTone, number> = { plus: 0, minus: 0, watch: 0 };
  for (const t of seen.values()) out[t]++;
  return out;
}

// ---- 요일별 차트 ----

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];

/** 'YYYY-MM-DD'의 요일 이름(월~일) */
export const dayName = (date: string) => DAY_NAMES[(weekday(date) + 6) % 7]!;

/** 그 주 7일의 날짜(월~일) */
export const weekDates = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

/** 챙겨 볼 일정 줄에서 읽은 날짜 */
export interface ScheduleDate {
  /** 'YYYY-MM-DD'(KST) */
  date: string;
  month: number;
  day: number;
  /** 요일 이름(월~일) */
  weekday: string;
}

/**
 * 챙겨 볼 일정 글('26일 엔비디아 실적 발표', '12월 1일 수출 발표', '27~28일 금통위')에서 날짜를 읽는다(2026-11-26 화면 개편: 줄마다 날짜 칸).
 * start는 그 리포트 주의 월요일. 달이 없으면 다음 주 월요일부터 다섯 주 안에서 그 '일'이 처음 오는 날로 본다.
 * '3일 연속'·'5일간'처럼 날짜가 아닌 말은 읽지 않고, 못 읽으면 null(화면은 달력 아이콘 칸)
 */
export function scheduleDate(text: string, start: string): ScheduleDate | null {
  const re = /(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*(?:[~\-–]\s*\d{1,2}\s*)?일(?!\s*(?:연속|동안|간|째|만에|이내|전|후|뒤|이상|이하|넘|내내))/g;
  for (const m of text.matchAll(re)) {
    const day = Number(m[2]);
    if (day < 1 || day > 31) continue;
    let date: string | null = null;
    if (m[1]) {
      const month = Number(m[1]);
      if (month < 1 || month > 12) continue;
      // 올해 그 날이 리포트 주보다 두 달 넘게 앞서면 다음 해로('12월 리포트의 1월 3일')
      for (const year of [Number(start.slice(0, 4)), Number(start.slice(0, 4)) + 1]) {
        const d = new Date(Date.UTC(year, month - 1, day));
        if (d.getUTCMonth() !== month - 1) break;
        const iso = d.toISOString().slice(0, 10);
        if (iso >= addDays(start, -60)) {
          date = iso;
          break;
        }
      }
    } else {
      for (let i = 7; i < 7 + 35; i++) {
        const iso = addDays(start, i);
        if (Number(iso.slice(8, 10)) === day) {
          date = iso;
          break;
        }
      }
    }
    if (date) return { date, month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)), weekday: dayName(date) };
  }
  return null;
}

/** 일정 글 맨 앞의 날짜('26일 ', '12월 1일 ', '27~28일 목요일 ') */
const LEAD_DATE = /^(?:\d{1,2}\s*월\s*)?\d{1,2}\s*(?:[~\-–]\s*\d{1,2}\s*)?일(?:\s*\(?[월화수목금토일]요일\)?)?\s*/;

/**
 * 일정 줄의 할 일: 날짜를 읽어 왼쪽 날짜 칸에 적었으면(dated) 글 맨 앞의 날짜는 제목에서 뺀다. 날짜를 못 읽었거나 떼고 나면 비면 글 그대로.
 * 주간 리포트의 '이번 주 챙겨 볼 일정'과 오늘 화면의 같은 줄이 같이 쓴다
 */
export function scheduleTask(text: string, dated: boolean): string {
  return (dated && text.replace(LEAD_DATE, '').trim()) || text;
}

/** 가장 많이 본 날(같으면 앞선 날). 하루도 안 봤으면 null */
export function busiestDay(days: readonly ReportDay[]): ReportDay | null {
  let best: ReportDay | null = null;
  for (const d of days) if (d.consumed > 0 && (!best || d.consumed > best.consumed)) best = d;
  return best;
}

/** 첫 문장('…요.'까지). 문장이 하나뿐이면 글 그대로 */
const firstSentence = (s: string) => s.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? s;

// ---- Free에게 보여 줄 요약(2026-11-19) ----

/**
 * Free가 보는 맛보기 본문 글자 수(여기까지만 서버가 내려보낸다. 가림은 화면의 그라데이션이지만 내용은 애초에 보내지 않는다).
 * 2026-11-21 사용자: 한 줄만 살짝이 아니라 3~4줄까지 보여 궁금해지게. 390px 화면에서 14px 본문이 한 줄에 35자 안팎(좁은 폰은 31자)이라 4줄 ≈ 130자
 */
export const PEEK_CHARS = 130;

/** 맛보기가 가려야 하는 뒷부분의 최소 비율: 짧은 글도 끝까지 보여 주지 않고 뒤 20%는 남긴다(궁금증) */
const PEEK_HIDDEN = 0.2;

/**
 * 맛보기로 자른 글: 최대 max자(줄임표 포함). 글이 짧아도 뒤 PEEK_HIDDEN만큼은 가려 '그다음은?'을 남긴다.
 * 낱말 중간이 아니라 띄어쓰기에서 자르고, 끝의 쉼표·마침표는 떼고 '…'를 붙인다
 */
export function peekCut(text: string, max: number): string {
  const limit = Math.max(1, Math.min(max - 1, Math.floor(text.length * (1 - PEEK_HIDDEN))));
  const head = text.slice(0, limit);
  const space = head.lastIndexOf(' ');
  const cut = space >= limit * 0.6 ? head.slice(0, space) : head;
  return `${cut.replace(/[\s,.·]+$/, '')}…`;
}

/** 첫 문장과 나머지('첫 문장. 나머지…'). 문장이 하나뿐이면 나머지는 빈 말 */
const splitFirst = (s: string): [string, string] => {
  const first = firstSentence(s);
  return [first, s.slice(first.length).trim()];
};

export interface ReportPreview {
  counts: ReportCounts;
  prev: ReportCounts | null;
  headline: string;
  /** 요약 바로 아래 3~4줄 보이는 첫 칸(맞춤 체크 첫 줄, 없으면 첫 분야 정리)의 앞부분. 제목은 전부, 본문은 PEEK_CHARS까지 */
  peek: { label: string; about: string; title: string; text: string } | null;
  /** Premium에서 더 보이는 칸과 개수 */
  locked: { label: string; count: number | null }[];
  /** 내 관심사에 닿은 소식을 쪽마다 센 수(총평 아래 숫자, 2026-11-25). 쪽을 나누기 전 리포트는 null */
  tones: Record<ReportTone, number> | null;
}

/** 맞춤 체크 칸 이름: 쪽을 나눈 리포트(2026-11-25~)는 화면 이름 '관심사별로 자세히'(2026-11-26 개편: 판정 줄 + 관심사별 자세히) */
export const interestLabel = (personal: readonly ReportInterest[] | undefined) => (personal?.some((p) => p.tone) ? '관심사별로 자세히' : '맞춤 체크');

/**
 * Free에게 내려보낼 것만 추린다: 총평·숫자, 첫 칸의 앞부분, 나머지는 이름과 개수만.
 * 맞춤 체크가 없을 때(근거가 없는 회원)의 첫 분야 정리는 '주식 소식 정리' 같은 밋밋한 제목 대신 첫 문장(그 분야의 가장 큰 일)을 제목으로 쓴다
 */
export function reportPreview(data: ReportData): ReportPreview {
  const { digest } = data;
  const p = digest.personal?.[0];
  const s = digest.sections[0];
  let peek: ReportPreview['peek'] = null;
  if (p) peek = { label: interestLabel(digest.personal), about: p.about, title: p.title, text: peekCut(p.text, PEEK_CHARS) };
  else if (s) {
    const [first, rest] = splitFirst(s.summary);
    peek = rest
      ? { label: '분야별로 보면', about: s.group, title: first, text: peekCut(rest, PEEK_CHARS) }
      : { label: '분야별로 보면', about: s.group, title: `${s.group} 소식 정리`, text: peekCut(s.summary, PEEK_CHARS) };
  }
  // 화면(Premium) 순서대로. 2026-11-26 개편으로 분야별 정리·많이 본 분야는 화면에서 빠져 여기서도 뺀다(없는 것을 잠겼다고 하지 않게)
  const locked: ReportPreview['locked'] = [];
  if (digest.personal?.length) locked.push({ label: interestLabel(digest.personal), count: digest.personal.length });
  if (digest.next?.length) locked.push({ label: '이번 주 챙겨 볼 일정', count: digest.next.length });
  if (data.markets?.length) locked.push({ label: '지난주 시장', count: data.markets.length });
  const missed = data.missed.filter((id) => data.items[id]).length;
  if (missed) locked.push({ label: '놓친 주요 소식', count: missed });
  if (data.days?.length) locked.push({ label: '요일별로 본 흐름 차트', count: null });
  if (digest.keywords.length) locked.push({ label: '자주 나온 키워드', count: digest.keywords.length });
  return { counts: data.counts, prev: data.prev, headline: digest.headline, peek, locked, tones: toneTotals(digest.personal) };
}

// ---- 투자 권유 거르기(이번 주 리포트 outlook.ts도 쓴다) ----

/**
 * 투자 권유인지(INVESTING_ADVICE). 다만 시장 참여자의 매매를 전하는 사실('외국인·기관 매도', '개인 순매수')은 권유가 아니라 뺀다(2026-11-25:
 * 지난주 경제 한 줄이 '외국인·기관 매도'로 통째로 걸러졌다). '매수할 시점' 같은 말은 그대로 걸린다
 */
const TRADE_FACT = /(?:외국인|외인|기관|개인|연기금)(?:\s*[·,과와]\s*(?:외국인|외인|기관|개인|연기금))*(?:의)?\s*(?:동반\s*)?(?:순)?(?:매도|매수)(?:세|액|우위)?|순(?:매도|매수)(?:세|액)?/g;
export const isAdvice = (text: string) => INVESTING_ADVICE.test(text.replace(TRADE_FACT, ''));
