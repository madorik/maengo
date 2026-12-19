import { addDays } from '@maengo/core/kst';

// 관리자 통계 기간(/admin?from=YYYY-MM-DD&to=YYYY-MM-DD). 날짜는 한국 시간, 양끝 포함.

/** 기간을 안 주면 오늘 하루(2026-11-08 사용자 결정, 예전엔 14일) */
export const DEFAULT_DAYS = 1;
/** 추이 그래프(한눈에·회원·매출)는 기간이 이보다 짧아도 끝날까지 이만큼(일) 그린다 */
export const TREND_MIN_DAYS = 30;
/** 한 번에 볼 수 있는 가장 긴 기간(일) */
export const MAX_DAYS = 366;

export interface AdminRange {
  from: string;
  to: string;
}

export interface AdminPreset extends AdminRange {
  label: string;
}

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** 날짜 사이 일수(양끝 포함) */
export function spanDays({ from, to }: AdminRange): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** 주소의 from·to를 고친다. 잘못된 값은 버리고, 앞뒤가 바뀌면 바꾸고, 오늘 뒤는 오늘로, 너무 길면 to에서 MAX_DAYS만큼 */
export function parseAdminRange(sp: { from?: string | string[]; to?: string | string[] }, today: string): AdminRange {
  let to = isDate(sp.to) ? sp.to : today;
  let from = isDate(sp.from) ? sp.from : addDays(to, -(DEFAULT_DAYS - 1));
  if (from > to) [from, to] = [to, from];
  if (to > today) to = today;
  if (from > to) from = to;
  if (spanDays({ from, to }) > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));
  return { from, to };
}

/** 추이 그래프 기간: 고른 기간이 TREND_MIN_DAYS보다 짧으면 끝날(to)까지 TREND_MIN_DAYS일 */
export function trendRange(range: AdminRange): AdminRange {
  const from = addDays(range.to, -(TREND_MIN_DAYS - 1));
  return { from: range.from < from ? range.from : from, to: range.to };
}

/**
 * 관리자 탭(?tab=). 처음 여는 탭은 한눈에라 주소에 넣지 않는다.
 * 2026-12-03 개편(사용자 '통계 싹 갈아엎자'): 요약·가입·활동·매출·콘텐츠 → 한눈에·회원·기능·매출. 이름은 사용자('돈 말고 매출', '사람은 회원')
 */
export const ADMIN_TABS = [
  { id: 'overview', label: '한눈에' },
  { id: 'members', label: '회원' },
  { id: 'features', label: '기능' },
  { id: 'sales', label: '매출' },
  { id: 'ops', label: '운영' },
  { id: 'inquiries', label: '문의' },
  // 쿠폰(2026-12-03): 프로모션·할인 코드·최근 붙은 쿠폰. 기간과 상관없이 최근 것을 보여 준다(components/admin/CouponsTab.tsx)
  { id: 'coupons', label: '쿠폰' },
] as const;

export type AdminTab = (typeof ADMIN_TABS)[number]['id'];

/** 개편 전 주소(즐겨찾기)는 새 탭으로 */
const OLD_TABS: Record<string, AdminTab> = { summary: 'overview', growth: 'members', revenue: 'sales' };

export function parseAdminTab(sp: { tab?: string | string[] }): AdminTab {
  if (typeof sp.tab === 'string' && OLD_TABS[sp.tab]) return OLD_TABS[sp.tab]!;
  return ADMIN_TABS.find((t) => t.id === sp.tab)?.id ?? 'overview';
}

/** 탭·기간을 담은 /admin 주소. 한눈에 탭은 tab을 빼고 */
export function adminHref(tab: AdminTab, { from, to }: AdminRange): string {
  return `/admin?${tab === 'overview' ? '' : `tab=${tab}&`}from=${from}&to=${to}`;
}

/** 빠른 기간(2026-12-03 시안: 오늘·어제·7일·30일·90일) */
export function adminPresets(today: string): AdminPreset[] {
  const yesterday = addDays(today, -1);
  return [
    { label: '오늘', from: today, to: today },
    { label: '어제', from: yesterday, to: yesterday },
    { label: '7일', from: addDays(today, -6), to: today },
    { label: '30일', from: addDays(today, -29), to: today },
    { label: '90일', from: addDays(today, -89), to: today },
  ];
}
