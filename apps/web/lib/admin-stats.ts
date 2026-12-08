// 관리자 통계(/admin)가 탭마다 DB 함수에서 받는 숫자(타입)와 화면 계산. DB를 읽지 않는 계산만(테스트: __tests__/admin-stats.test.ts).
// 2026-12-03 개편(사용자: '관리자 통계 싹 갈아엎자, 무의미해'): 한눈에·회원·기능·매출 네 탭이 DB 함수 하나씩
// (admin_overview·admin_members·admin_features·admin_sales)을 부른다. 모든 회원 숫자는 운영자·시험 계정(public.internal_users)을 뺀 값.
// 시안: 캔버스 '맹고 관리자 개편 시안'(한눈에·회원·기능·매출·휴대폰).
// 보기 컴포넌트(components/admin/*View.tsx)가 테스트에서 이 파일을 상대 경로로 읽으므로 '@/' 경로를 쓰지 않는다.

import { ABILITY, ABILITY_IDS, type AbilityScores, TIERS, type TierId, tierOf } from '@maengo/core/abilities';
import { addDays } from '@maengo/core/kst';

/** 달러를 원으로 셀 때 환율(운영비와-가격.md 전제와 같다) */
export const KRW_PER_USD = 1400;
/** 스토어 수수료(애플·구글 소규모 사업자 15%로 본다) */
export const STORE_FEE = 0.15;
/** Google TTS Chirp 3 HD 매월 무료 글자 수, 넘으면 100만 자당 $30 */
export const TTS_FREE_CHARS = 1_000_000;
export const TTS_USD_PER_MILLION = 30;

/** 가장 먼저 보는 숫자(가입 다음 날 다시 들은 사람)의 관찰(맹고-문서/타겟.md, ~ 12-24).
 *  12-05 가입부터 센다: 그 전엔 들은 기록이 제대로 안 남은 버그가 있었다(사용자 2026-12-07 '12/5일부터 보여주도록해. 버그있었잖아'). */
export const WATCH_FROM = '2026-12-05';
export const WATCH_UNTIL = '2026-12-24';
/** 기준선: 30% 넘으면 유료 검증, 20% 밑이면 다시 보기 */
export const WATCH_LOW = 0.2;
export const WATCH_HIGH = 0.3;

export type Platform = 'web' | 'ios' | 'android';

// ── DB 함수가 돌려주는 모양(계약: 2026-12-03 관리자 개편) ──────────────────────────────

/** public.admin_overview(p_from, p_to, p_trend_from, p_watch_from) — 한눈에 탭 */
export interface AdminOverview {
  today: string;
  /** prev = cur 바로 앞 같은 길이 기간 */
  range: { from: string; to: string; prevFrom: string; prevTo: string };
  /** 가입 다음 날 다시 들은 사람. 가입일이 p_watch_from ~ p_to인 회원 */
  watch: {
    /** 다음 날(KST)이 다 지난 가입자 */
    n: number;
    listened: number;
    returned: number;
    /** 다음 날이 아직 안 지난 가입자 */
    pending: number;
    /** 가입한 날별(가입자가 있고 다음 날이 지난 날만), 최근 날 먼저 최대 7개 */
    days: { date: string; n: number; listened: number }[];
  };
  cur: Period;
  prev: Period;
  now: { paying: number; trialing: number; cancelPending: number };
  /** 기간(cur) 가입자 기준 단계 */
  flow: { guests: number | null; signups: number; judged: number; returned: number; listened: number };
  /** 최근 시작한 체험 5개, 최근 먼저 */
  trials: Trial[];
  /** p_trend_from ~ p_to 날마다. guests는 세기 전이면 null */
  daily: { date: string; guests: number | null; signups: number; active: number }[];
}

export interface Period {
  /** 로그인 전 방문자: 날마다 센 순방문자의 합. 기간이 모두 세기 전이면 null */
  guests: number | null;
  /** 기간에 앱을 연 회원(한 사람 한 번) */
  members: number;
  signups: number;
  /** 기간에 활동한 회원(앱을 열거나 읽거나 들음, 한 사람 한 번) */
  active: number;
  /** 날마다 활동 회원 수의 평균 */
  dauAvg: number;
  /** 이 기간과 바로 앞 같은 길이 기간에 모두 활동한 회원 */
  returning: number;
  trials: number;
  cancels: number;
  krw: number;
  usd: number;
  costUsd: number;
}

export interface Trial {
  start: string;
  store: string;
  cancelAt: string | null;
  cancelReason: string | null;
  uncanceled: boolean;
  endsAt: string | null;
  expiredAt: string | null;
  converted: boolean;
}

/** public.admin_members(p_from, p_to, p_trend_from) — 회원 탭 */
export interface AdminMembers {
  daily: { date: string; guests: number | null; members: number }[];
  guestPlatforms: Record<Platform, number>;
  memberPlatforms: Record<Platform, number>;
  signups: number;
  prevSignups: number;
  total: number;
  pushOn: number;
  providers: { google: number; apple: number; other: number };
  /** 가입 주(월요일)별 최근 8주, 최근 먼저. d1Listen은 기록이 지워져 셀 수 없으면 null */
  cohorts: {
    week: string;
    n: number;
    d1Base: number;
    d1: number;
    d1Listen: number | null;
    d7Base: number;
    d7: number;
    d30Base: number;
    d30: number;
  }[];
  states: { new: number; continuing: number; back: number; resting: number; gone: number };
  /** 길이 15. [i] = p_to까지 14일 중 i일 활동한 회원 수 */
  activeDays: number[];
  /**
   * 지금 등급별 회원 수를 세는 재료(2026-12-03 사용자 '등급도 볼 수 있게, 현재 등급별 인원 수'). 기간과 상관없이 지금 값.
   * 회원마다 [listen, read, analyze, insight, foresee, endure, stampDays(최근 14일 도장 찍은 날 수), gold(0|1), started(0|1)].
   * 등급은 DB에 없고 앱이 core tierOf로 그때그때 세므로 화면도 같은 함수로 센다(tierCounts)
   */
  abilities: number[][];
  /** abilities 줄이 없는 회원(아무것도 안 한 새싹, 등급은 그린 맹고) */
  abilityNone: number;
}

export type FeatureKey = 'listen' | 'read' | 'report' | 'stamp_pm' | 'stamp_am' | 'insight' | 'bookmark' | 'ask' | 'quiz' | 'follow' | 'notif';

/** public.admin_features(p_from, p_to) — 기능 탭 */
export interface AdminFeatures {
  active: number;
  /** users·count가 null이면 그 기간 기록이 지워져 셀 수 없음. extra: report 만든 리포트, insight 만든 이슈 분석, notif 보낸 알림함 */
  features: { key: FeatureKey; users: number | null; count: number | null; extra: number | null; since: string | null }[];
  push: { slot: 'am' | 'pm'; sent: number; opened: number | null; muted: number; had: number; failed: number; noDevice: number; prevSent: number }[];
  pushOther: number | null;
  pushOpensSince: string | null;
  devices: { platform: string; version: string | null; n: number }[];
}

/** public.admin_sales(p_from, p_to, p_trend_from) — 매출 탭 */
export interface AdminSales {
  cur: { krw: number; usd: number; unpriced: number; payers: number; subscriptions: number; refunds: number; costUsd: number };
  prev: { krw: number; usd: number; costUsd: number };
  now: { paying: number; trialing: number; cancelPending: number; mrr: { krw: number; usd: number } };
  trials: Trial[];
  cancelReasons: Record<string, number>;
  boosters: { made: number; shown: number; paid: number; byReason: Record<string, number> };
  cost: { daily: { date: string; usd: number }[]; monthByKind: Record<string, number>; ttsMonthChars: number };
}

/**
 * public.admin_rates(p_from, p_to, p_trend_from) — 한눈에 '재방문율·리텐션·결제 전환율'(2026-12-08 사용자 'admin 페이지에 재방문율, 리텐션, 결제 전환율도 보여주자').
 * 정의는 supabase/migrations/20261208150000_admin_rates.sql 머리말.
 */
export interface AdminRates {
  /** base = 앞 기간에 활동한 회원, back = 그중 이번 기간에도 활동한 회원. prev는 앞 기간의 같은 값 */
  revisit: { cur: { base: number; back: number }; prev: { base: number; back: number }; daily: { date: string; base: number; back: number }[] };
  /** 회원 탭 가입 주별 재방문을 합친 값(from = 묶음 첫 주 월요일) */
  retention: { from: string; n: number; d1Base: number; d1: number; d7Base: number; d7: number; d30Base: number; d30: number };
  /** 지금까지. trialsEnded = 체험이 끝난 사람, trialPaid = 그중 결제, payersNoTrial = 체험 없이 바로 결제한 사람 */
  conversion: { members: number; payers: number; trials: number; trialsEnded: number; trialPaid: number; payersNoTrial: number };
}

/** 운영 탭(admin_stats_ops, 그대로) */
export interface OpsStats {
  tasks: {
    name: string;
    enabled: boolean;
    everyMinutes: number;
    nextRunAt: string;
    runningSince: string | null;
    lastFinishedAt: string | null;
    lastStatus: string | null;
    lastError: string | null;
  }[];
  deliveries: Record<string, number>;
  devices: Record<string, number>;
}

// ── 숫자 표현 ──────────────────────────────────────────────────────────

export const num = (n: number) => n.toLocaleString('ko-KR');
/** 비율(0~1) → '27%'. 모수가 없으면 — */
export const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);
export const won = (krw: number) => `${Math.round(krw).toLocaleString('ko-KR')}원`;
/** 'YYYY-MM-DD' → 'MM/DD' */
export const md = (date: string) => date.slice(5).replace('-', '/');
/** 'YYYY-MM-DD' → '12월 3일' */
export const dayKo = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

const spanOf = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** 고른 기간 이름('오늘'·'어제'·'최근 7일'·'11월 1일 ~ 11월 30일')과 견주는 기간 이름('전날'·'앞 7일') */
export function periodLabels({ from, to }: { from: string; to: string }, today: string): { cur: string; prev: string; days: number } {
  const days = spanOf(from, to);
  const prev = days === 1 ? '전날' : `앞 ${days}일`;
  if (days === 1) return { cur: to === today ? '오늘' : to === addDays(today, -1) ? '어제' : dayKo(to), prev, days };
  return { cur: to === today ? `최근 ${days}일` : `${dayKo(from)} ~ ${dayKo(to)}`, prev, days };
}

/** 하루 평균(10 밑은 소수 한 자리) */
export const avgLabel = (v: number) => (v < 10 ? (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') : num(Math.round(v)));

/** 비율(0~1). 모수가 0이면 null */
export function ratio(n: number, base: number): number | null {
  return base > 0 ? n / base : null;
}

/** 원화 + 달러 × 환율 */
export function toKrw({ krw, usd }: { krw: number; usd: number }, krwPerUsd = KRW_PER_USD): number {
  return Math.round(krw + usd * krwPerUsd);
}

/** Google TTS 무료 한도를 넘은 만큼의 비용(달러) */
export function ttsOverUsd(chars: number): number {
  return (Math.max(0, chars - TTS_FREE_CHARS) * TTS_USD_PER_MILLION) / 1_000_000;
}

/** 앞 기간과 견준 차이. 사람 수로('+12명'), 같으면 '그대로'. up = 늘었음 */
export function deltaLabel(cur: number, prev: number, unit = '명'): { text: string; dir: 'up' | 'down' | 'same' } {
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return { text: '그대로', dir: 'same' };
  return { text: `${d > 0 ? '+' : '−'}${num(Math.abs(d))}${unit}`, dir: d > 0 ? 'up' : 'down' };
}

// ── 막대 그래프 ─────────────────────────────────────────────────────────

const NICE = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** 눈금 꼭대기: 가장 큰 값보다 크거나 같은 보기 좋은 수(1, 1.2, 1.5, 2 … × 10ⁿ). 정수 칸이면 정수로 */
export function niceMax(peak: number): number {
  if (!(peak > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(peak));
  for (const m of NICE) {
    const v = m * mag;
    if (v >= peak - 1e-9) return mag >= 1 ? Math.ceil(v) : v;
  }
  return 10 * mag;
}

const median = (vs: number[]) => {
  const s = [...vs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * 튄 날을 잘라 그릴 눈금. 0이 아닌 값의 가운데 값보다 3배 넘게 큰 날(로그인 전 방문자 11-13·22·26처럼 사람이 아닌 날)은 빼고
 * 나머지의 꼭대기를 잡는다. 사람이 늘어 평소 값이 커져도 따라 커진다(고정 60이 아니라)
 */
export function clipMax(values: (number | null)[]): { max: number; clipped: boolean } {
  const vs = values.filter((v): v is number => v !== null && v > 0);
  if (!vs.length) return { max: 1, clipped: false };
  const limit = median(vs) * 3;
  const kept = vs.filter((v) => v <= limit);
  const max = niceMax(Math.max(...(kept.length ? kept : vs)));
  return { max, clipped: vs.some((v) => v > max) };
}

export interface Bar {
  date: string;
  /** 막대 높이(0~1). 세기 전이면 null */
  h: number | null;
  value: number | null;
  /** 눈금을 넘어 잘라 그렸는지(값을 막대 위에 적는다) */
  over: boolean;
  /** 고른 기간 안인지(진하게) */
  on: boolean;
}

/** 날마다 값 → 막대. max를 넘으면 꼭대기에서 자른다 */
export function bars(data: { date: string; v: number | null }[], max: number, range: { from: string; to: string }): Bar[] {
  return data.map(({ date, v }) => ({
    date,
    value: v,
    h: v === null ? null : Math.min(v, max) / max,
    over: v !== null && v > max,
    on: date >= range.from && date <= range.to,
  }));
}

// ── 한눈에 ───────────────────────────────────────────────────────────

/** 남색 판 이름표와 셀 가입일 시작: 관찰 동안은 그 기간(이름표에 시작 가입일도), 지나면 최근 28일 */
export function watchConfig(today: string): { label: string; from: string } {
  if (today <= WATCH_UNTIL) return { label: `${dayKo(WATCH_FROM)} 가입부터, ${dayKo(WATCH_UNTIL)}까지 보는 숫자`, from: WATCH_FROM };
  return { label: '가장 먼저 보는 숫자', from: addDays(today, -27) };
}

export interface FlowStep {
  label: string;
  note: string;
  n: number | null;
  /** 앞 단계에서 남은 비율(0~1). 첫 단계는 1, 모르면 null */
  share: number | null;
}

/** 방문 → 가입 → 다음 날 다시 옴 → 다음 날 들음. 막대는 앞 단계에서 남은 비율(어디서 가장 많이 빠지는지) */
export function flowSteps(f: AdminOverview['flow']): FlowStep[] {
  const join = ratio(f.signups, f.guests ?? 0);
  const back = ratio(f.returned, f.judged);
  const listen = ratio(f.listened, f.returned);
  return [
    { label: '로그인 전 방문', note: f.guests === null ? '이 기간은 세기 전' : '날마다 센 순방문자의 합', n: f.guests, share: f.guests === null ? null : 1 },
    { label: '가입', note: join === null ? '방문 대비 모름' : `방문의 ${pct(join)}`, n: f.signups, share: join === null ? null : Math.min(1, join) },
    { label: '다음 날 다시 옴', note: f.judged ? `다음 날이 지난 ${num(f.judged)}명 중 ${pct(back)}` : '다음 날이 지난 가입자 없음', n: f.returned, share: back },
    { label: '다음 날 들음', note: f.returned ? `다시 온 ${num(f.returned)}명 중 ${pct(listen)}` : '다시 온 사람 없음', n: f.listened, share: listen },
  ];
}

// ── 재방문율·리텐션·결제 전환율 ──────────────────────────────────────────

/** 두 비율의 차이를 %p로('+5%p'·'−3%p'·'그대로'). 하나라도 모르면 null. 반올림한 퍼센트끼리 빼서 화면의 두 숫자와 맞는다 */
export function ppDelta(cur: number | null, prev: number | null): { text: string; dir: 'up' | 'down' | 'same' } | null {
  if (cur === null || prev === null) return null;
  return deltaLabel(Math.round(cur * 100), Math.round(prev * 100), '%p');
}

export interface RetentionPoint {
  label: string;
  /** 0~1, 아직 셀 사람이 없으면 null */
  share: number | null;
  n: number;
  base: number;
}

/** 리텐션 곡선 점: 가입한 날(100%) → 다음 날 → 7일 뒤 → 30일 뒤(회원 탭 표와 같은 이름) */
export function retentionPoints(r: AdminRates['retention']): RetentionPoint[] {
  return [
    { label: '가입한 날', share: r.n > 0 ? 1 : null, n: r.n, base: r.n },
    { label: '다음 날', share: ratio(r.d1, r.d1Base), n: r.d1, base: r.d1Base },
    { label: '7일 뒤', share: ratio(r.d7, r.d7Base), n: r.d7, base: r.d7Base },
    { label: '30일 뒤', share: ratio(r.d30, r.d30Base), n: r.d30, base: r.d30Base },
  ];
}

/** 날마다 재방문율(퍼센트, 반올림). 전날 온 회원이 없으면 null */
export const revisitSeries = (daily: AdminRates['revisit']['daily']) => daily.map((d) => ({ date: d.date, v: d.base > 0 ? Math.round((d.back / d.base) * 100) : null }));

// ── 체험·취소 예약 ─────────────────────────────────────────────────────

const CANCEL_REASON: Record<string, string> = {
  UNSUBSCRIBE: '직접 취소',
  PRICE_INCREASE: '가격 인상에 동의 안 함',
  BILLING_ERROR: '결제 실패',
  CUSTOMER_SUPPORT: '고객센터',
  DEVELOPER_INITIATED: '운영자 처리',
  UNKNOWN: '이유 모름',
};

export const cancelReasonLabel = (reason: string | null) => (reason ? (CANCEL_REASON[reason] ?? reason) : '이유 모름');

export function storeLabel(store: string): string {
  if (store === 'app_store' || store === 'mac_app_store') return 'App Store';
  if (store === 'play_store' || store === 'play') return 'Google Play';
  return store;
}

/** 두 시각 사이 → '12분 만에'·'23시간 만에'·'7일 만에'(1분 안이면 '1분 안에') */
export function gapLabel(fromIso: string, toIso: string): string {
  const min = (Date.parse(toIso) - Date.parse(fromIso)) / 60_000;
  if (!(min >= 1)) return '1분 안에';
  if (min < 60) return `${Math.round(min)}분 만에`;
  if (min < 48 * 60) return `${Math.round(min / 60)}시간 만에`;
  return `${Math.round(min / 1440)}일 만에`;
}

const kstDayOf = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10);

export interface TrialRow {
  /** 시작한 날(한국 날짜) '12월 3일' */
  day: string;
  store: string;
  /** 형광펜 부분('12분 만에'), 없으면 null */
  gap: string | null;
  what: string;
  after: string;
  /** 취소 예약이 걸려 있거나 결제 없이 끝남(빨간 형광펜) */
  bad: boolean;
}

/** 체험 한 건 → 한 줄. 상태는 유료로 이어짐 > 끝남 > 취소 되돌림 > 취소 예약 > 체험 중 순으로 본다 */
export function trialRow(t: Trial, nowIso: string): TrialRow {
  const day = dayKo(kstDayOf(t.start));
  const store = storeLabel(t.store);
  const ends = t.endsAt ? dayKo(kstDayOf(t.endsAt)) : null;
  if (t.converted) return { day, store, gap: null, what: '유료 결제로 이어짐', after: '체험 뒤 첫 결제가 들어왔어요', bad: false };
  const ended = t.expiredAt !== null || (t.endsAt !== null && t.endsAt <= nowIso);
  if (ended) {
    const at = t.cancelAt ?? t.expiredAt ?? t.endsAt!;
    return { day, store, gap: gapLabel(t.start, at), what: '끝남', after: t.cancelReason ? `${cancelReasonLabel(t.cancelReason)}, 결제 안 됨` : '결제 안 됨', bad: true };
  }
  if (t.cancelAt && t.uncanceled) return { day, store, gap: null, what: '취소했다가 되돌림', after: ends ? `${ends}에 결제 예정` : '결제 예정', bad: false };
  if (t.cancelAt) {
    return { day, store, gap: gapLabel(t.start, t.cancelAt), what: '취소 예약', after: `${cancelReasonLabel(t.cancelReason)}${ends ? `, ${ends}까지 체험` : ''}`, bad: true };
  }
  return { day, store, gap: null, what: '체험 중', after: ends ? `${ends}에 결제 예정` : '결제 예정', bad: false };
}

export interface TimelineRow {
  row: TrialRow;
  /** 시작~끝(체험 기간) 위치(%, 축 왼쪽부터) */
  left: number;
  width: number;
  /** 시작~취소 예약(취소가 없으면 끝 또는 지금까지): 구독을 유지한 시간 */
  kept: number;
  /** 취소 예약 점 위치(%), 없으면 null */
  cancel: number | null;
}

/**
 * 체험 타임라인(매출 탭 '체험이 취소 예약되기까지'). 축은 가장 이른 시작 이틀 전 ~ 가장 늦은 끝(또는 오늘) 이틀 뒤, 눈금은 7일마다.
 * 끝을 모르면 시작 + 7일(맹고 체험 기간)로 본다
 */
export function trialTimeline(trials: Trial[], nowIso: string): { ticks: { date: string; left: number }[]; today: number; rows: TimelineRow[] } {
  if (!trials.length) return { ticks: [], today: 0, rows: [] };
  const endOf = (t: Trial) => t.endsAt ?? t.expiredAt ?? new Date(Date.parse(t.start) + 7 * 86_400_000).toISOString();
  const startDay = trials.map((t) => kstDayOf(t.start)).sort()[0]!;
  const endDay = [...trials.map((t) => kstDayOf(endOf(t))), kstDayOf(nowIso)].sort().at(-1)!;
  const from = addDays(startDay, -2);
  const to = addDays(endDay, 2);
  const t0 = Date.parse(`${from}T00:00:00+09:00`);
  const t1 = Date.parse(`${addDays(to, 1)}T00:00:00+09:00`);
  const pos = (iso: string) => Math.max(0, Math.min(100, ((Date.parse(iso) - t0) / (t1 - t0)) * 100));
  const ticks: { date: string; left: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 7)) ticks.push({ date: d, left: pos(`${d}T00:00:00+09:00`) });
  const rows = trials.map((t): TimelineRow => {
    const end = endOf(t);
    const keptUntil = t.cancelAt && !t.uncanceled ? t.cancelAt : end < nowIso ? end : nowIso;
    return {
      row: trialRow(t, nowIso),
      left: pos(t.start),
      width: pos(end) - pos(t.start),
      kept: pos(keptUntil) - pos(t.start),
      cancel: t.cancelAt && !t.uncanceled ? pos(t.cancelAt) : null,
    };
  });
  return { ticks, today: pos(nowIso), rows };
}

/** 체험 시작에서 취소 예약까지 걸린 시간의 가운데 값(분). 취소 예약이 없으면 null */
export function medianCancelMinutes(trials: Trial[]): number | null {
  const mins = trials.filter((t) => t.cancelAt).map((t) => (Date.parse(t.cancelAt!) - Date.parse(t.start)) / 60_000);
  return mins.length ? median(mins) : null;
}

/** 걸린 시간(분) → '12분'·'23시간'·'7일' */
export function durationLabel(min: number | null): string {
  if (min === null) return '—';
  if (min < 1) return '1분 안';
  if (min < 60) return `${Math.round(min)}분`;
  if (min < 48 * 60) return `${Math.round(min / 60)}시간`;
  return `${Math.round(min / 1440)}일`;
}

// ── 기능 ─────────────────────────────────────────────────────────────

const FEATURE: Record<FeatureKey, { name: string; note: string }> = {
  listen: { name: '브리핑 듣기', note: '들은 소식' },
  read: { name: '글 읽기', note: '글 화면을 연 것' },
  report: { name: '이번 주 리포트 열기', note: '받은 리포트를 연 사람' },
  stamp_pm: { name: '퇴근 도장', note: '퇴근길 첫 브리핑을 들음' },
  stamp_am: { name: '출근 도장', note: '출근길 첫 브리핑을 들음' },
  insight: { name: '이슈 분석 자세히 보기', note: '상세를 연 것' },
  bookmark: { name: '북마크', note: '지금 걸려 있는 것' },
  ask: { name: '맹고 AI 질문', note: '물어본 것' },
  quiz: { name: '예측하기', note: '고른 것' },
  follow: { name: '결과 알림 받기', note: '누른 것' },
  notif: { name: '알림함 읽기', note: '읽은 것' },
};

export interface FeatureRow {
  key: FeatureKey;
  name: string;
  note: string;
  users: number | null;
  /** 횟수 칸 문구('158번', '22개 받음' …) */
  count: string;
  /** 활동 회원 대비(0~1), 모르면 null */
  share: number | null;
  since: string;
}

/** 기능 줄. used = 쓴 사람이 있는 것(많은 순), unused = 0명, unknown = 기록이 지워져 셀 수 없는 것 */
export function featureRows(f: AdminFeatures): { used: FeatureRow[]; unused: FeatureRow[]; unknown: FeatureRow[] } {
  const rows = f.features.map((x): FeatureRow => {
    const meta = FEATURE[x.key] ?? { name: x.key, note: '' };
    let note = meta.note;
    let count = x.count === null ? '—' : x.key === 'bookmark' ? `${num(x.count)}개` : `${num(x.count)}번`;
    if (x.key === 'report' && x.extra !== null) count = `${num(x.extra)}개 받음`;
    if (x.key === 'insight' && x.extra !== null) note = `${num(x.extra)}개 만들어 ${num(x.count ?? 0)}번 열림`;
    if (x.key === 'notif' && x.extra !== null) note = `${num(x.extra)}개 받음`;
    if (x.key === 'listen' && x.users && x.count !== null) note = `한 사람 평균 ${num(Math.round(x.count / x.users))}번`;
    return {
      key: x.key,
      name: meta.name,
      note,
      users: x.users,
      count,
      share: x.users === null ? null : ratio(x.users, f.active),
      since: x.since ? dayKo(x.since) : '—',
    };
  });
  return {
    used: rows.filter((r) => (r.users ?? 0) > 0).sort((a, b) => (b.users ?? 0) - (a.users ?? 0)),
    unused: rows.filter((r) => r.users === 0),
    unknown: rows.filter((r) => r.users === null),
  };
}

// ── 회원 ─────────────────────────────────────────────────────────────

/**
 * 회원 상태(기간 끝날 기준). 이름은 모두 'ㅇㅇ 회원'으로(2026-12-03 사용자 '신규 회원'. '탈퇴 회원'이라 했다가 계정을 지운 사람으로 읽혀
 * '이탈 회원'으로, 사용자 '권장하는 방식으로'). 이탈 회원 = 30일 넘게 안 온 회원(계정은 남아 있다). 계정을 지운 사람은 profiles에 없어 세지 않는다
 */
export const MEMBER_STATES: { key: keyof AdminMembers['states']; label: string; rule: string }[] = [
  { key: 'new', label: '신규 회원', rule: '7일 안에 가입' },
  { key: 'continuing', label: '계속 오는 회원', rule: '최근 7일과 그 앞 7일 모두' },
  { key: 'back', label: '돌아온 회원', rule: '앞 7일엔 없다가 최근 7일에' },
  { key: 'resting', label: '쉬는 회원', rule: '7~30일째 안 옴' },
  { key: 'gone', label: '이탈 회원', rule: '30일 넘게 안 옴' },
];

/**
 * 지금 등급별 회원 수(TIERS 순서, 0명인 등급도 줄로). 앱과 같은 core tierOf로 센다.
 * sprouts = 아직 아무것도 안 한 새싹(abilities 줄이 없거나 started 0), 모두 그린 맹고에 든다
 */
const COUNT_KO = ['', '한', '두', '세', '네', '다섯', '여섯'];

/** 등급 조건 한 줄(core TIERS need에서): '처음'·'3일 듣기, 또는 한 능력 45점'·'여섯 능력 75점, 예지력 80점' */
export function tierRule(id: TierId): string {
  const need: { count: number; min: number; days?: number; foresee?: number } = TIERS.find((t) => t.id === id)!.need;
  if (!need.count) return '처음';
  const score = `${COUNT_KO[need.count] ?? need.count} 능력 ${need.min}점`;
  if (need.days) return `${need.days}일 듣기, 또는 ${score}`;
  return need.foresee ? `${score}, ${ABILITY.foresee.label} ${need.foresee}점` : score;
}

export function tierCounts(rows: number[][], none: number): { tiers: { id: TierId; label: string; n: number }[]; sprouts: number; total: number } {
  const n = Object.fromEntries(TIERS.map((t) => [t.id, 0])) as Record<TierId, number>;
  n.green += none;
  let sprouts = none;
  for (const r of rows) {
    const scores = Object.fromEntries(ABILITY_IDS.map((id, i) => [id, Number(r[i]) || 0])) as AbilityScores;
    const stampDays = Number(r[ABILITY_IDS.length]) || 0;
    const gold = r[ABILITY_IDS.length + 1] === 1;
    if (!r[ABILITY_IDS.length + 2]) sprouts += 1;
    n[tierOf(scores, stampDays, gold).id] += 1;
  }
  return { tiers: TIERS.map((t) => ({ id: t.id, label: t.label, n: n[t.id] })), sprouts, total: rows.length + none };
}

/** 플랫폼별 나눔(웹·iOS·Android 순서 고정, 색은 플랫폼을 따른다) */
export function platformSplit(p: Record<Platform, number>): { id: Platform; label: string; n: number; share: number | null }[] {
  const total = p.web + p.ios + p.android;
  return (
    [
      ['web', '웹'],
      ['ios', 'iOS'],
      ['android', 'Android'],
    ] as const
  ).map(([id, label]) => ({ id, label, n: p[id], share: ratio(p[id], total) }));
}

/** 매출 탭 비용(원): 기록 비용(google:tts 뺌) + Google TTS 무료 한도를 넘은 만큼 */
export function costKrw(costUsd: number, ttsMonthChars = 0): number {
  return Math.round((costUsd + ttsOverUsd(ttsMonthChars)) * KRW_PER_USD);
}

/** 이번 달 항목 이름(usage_log provider:kind) */
const COST_KIND: Record<string, string> = {
  'gemini:tts': 'Gemini 음성',
  'gemini:summary': 'Gemini 요약',
  'gemini:embed': 'Gemini 임베딩',
  'gemini:ask': 'Gemini 맹고 AI',
  'gemini:insight': 'Gemini 이슈 분석',
  'gemini:report': 'Gemini 리포트',
  'gemini:support': 'Gemini 문의 답장',
  'gemini:screen': 'Gemini 화면 확인',
  'gemini:video': 'Gemini 영상',
  'openai:insight': 'OpenAI 이슈 분석',
  'openai:report': 'OpenAI 리포트',
  'openai:ask': 'OpenAI 맹고 AI',
  'google:tts': 'Google 음성(Chirp)',
};

/** 이번 달 항목별 비용(원), 큰 것부터. Google TTS는 무료 한도를 넘은 만큼만 */
export function costKinds(monthByKind: Record<string, number>, ttsMonthChars: number): { name: string; krw: number; note: string | null }[] {
  return Object.entries(monthByKind)
    .map(([k, usd]) => {
      if (k === 'google:tts') {
        return { name: COST_KIND[k]!, krw: Math.round(ttsOverUsd(ttsMonthChars) * KRW_PER_USD), note: `기록상 ${won(usd * KRW_PER_USD)}, 무료 한도 안은 0원` };
      }
      return { name: COST_KIND[k] ?? k, krw: Math.round(usd * KRW_PER_USD), note: null };
    })
    .sort((a, b) => b.krw - a.krw);
}
