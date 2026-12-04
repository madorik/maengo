// 경제 일정 날짜. 오늘의 이슈 분석 '다음에 확인할 것'(2026-11-28 사용자: 정리한 할 일 다 해 — 내일로 이어지는 확인거리)과
// 이번 주 리포트의 일정 후보(2026-11-29, pipeline/src/reports.ts)가 같이 쓴다. 웹은 apps/web/lib/econ-calendar.ts로 가져다 쓴다.
// fetchUsReleases 말고는 순수 함수(DB·네트워크 없음). 날짜는 KST 'YYYY-MM-DD'(미국 지표 발표일만 미국 날짜).

/**
 * 한국은행 통화정책방향 결정회의(기준금리 결정) 날짜. 확인거리에 '금통위'만 있고 날짜가 없으면 이 표에서 다음 회의를 찾는다.
 * 2027-01-14는 기사(SBS Biz '한은, 내년 첫 금리 결정 1월 14일…금통위 일정 확정')로 확인했다. 한국은행 일정 페이지는 화면에서 그려져
 * 자동으로 읽히지 않아(2026-11-28) 나머지 2027년 날짜는 bok.or.kr에서 확인한 뒤 더한다(맹고-문서/오늘의-흐름.md)
 */
export const BOK_RATE_DECISIONS: readonly string[] = ["2027-01-14"];

/**
 * 미국 연준 FOMC 금리 결정일(회의 둘째 날, 미국 날짜. 발표는 한국 시각 다음 날 새벽). 확인거리에 'FOMC'만 있고 날짜가 없으면 이 표에서 다음 회의를 찾는다.
 * FRED 발표 일정의 'FOMC Press Release'는 날마다 올라 있어 회의 날짜를 알 수 없다(2026-11-29 실제 응답으로 확인).
 * 2026-12-09는 운영 소식('12월 8~9일 FOMC 결정')과 연준 일정으로 확인. 2027년 날짜는 federalreserve.gov에서 확인한 뒤 더한다
 */
export const FOMC_DECISIONS: readonly string[] = ["2026-12-09"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** 'YYYY-MM-DD'에 n일 더하기(시간대와 상관없이 날짜만) */
export function plusDays(date: string, n: number): string {
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** 두 날짜 사이 날 수(b - a) */
export function daysBetween(a: string, b: string): number {
  const at = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((at(b) - at(a)) / 86_400_000);
}

const valid = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** 날짜 뒤에 오면 날짜가 아닌 말('3일 연속', '90일 내', '7일째', '5일 만에') */
const NOT_DAY = /^\s?(연속|째|간|동안|만에|만|내|이내|새|전|뒤|후|치|분|평균)/;

/**
 * 확인거리 글에 든 날짜(브리핑 날짜 base 기준). 'M월 D일'은 그 날(반년 넘게 지난 달이면 다음 해), 'D일'만 있으면 이번 달(이미 지났으면 다음 달),
 * '오늘·내일·모레', 날짜 없이 금통위·기준금리 결정이면 다음 결정회의. 못 찾으면 null
 */
export function dueOf(text: string, base: string): string | null {
  const y = Number(base.slice(0, 4));
  const m = Number(base.slice(5, 7));
  const d = Number(base.slice(8, 10));
  // 'M월 D일', 기간이면 끝나는 날('11월 25~27일' → 27일)
  const md = /(\d{1,2})월\s?(\d{1,2})(?:\s?[~∼-]\s?(\d{1,2}))?일/.exec(text);
  if (md) {
    const M = Number(md[1]);
    const D = Number(md[3] ?? md[2]);
    const Y = M < m - 6 ? y + 1 : M > m + 6 ? y - 1 : y;
    return valid(Y, M, D) ? iso(Y, M, D) : null;
  }
  // 'D일' 하나만(앞이 숫자·'월'·기간 표시가 아니고, 뒤가 기간을 뜻하는 말이 아닐 때). '25~27일'은 끝나는 날
  for (const hit of text.matchAll(/(?<![\d월~∼-])(\d{1,2})일/g)) {
    if (NOT_DAY.test(text.slice(hit.index! + hit[0].length))) continue;
    const D = Number(hit[1]);
    let Y = y;
    let M = m;
    if (D < d) {
      M = m === 12 ? 1 : m + 1;
      Y = m === 12 ? y + 1 : y;
    }
    if (valid(Y, M, D)) return iso(Y, M, D);
  }
  if (/모레/.test(text)) return plusDays(base, 2);
  if (/내일/.test(text)) return plusDays(base, 1);
  if (/(^|\s)오늘/.test(text)) return base;
  if (/금통위|통화정책방향|기준금리 결정/.test(text) && !/연준|미국|FOMC|ECB|일본은행/.test(text)) {
    return BOK_RATE_DECISIONS.find((x) => x >= base) ?? null;
  }
  if (/FOMC|연준\s?(?:회의|금리\s?결정|통화정책)/.test(text) && !/의사록/.test(text)) return FOMC_DECISIONS.find((x) => x >= base) ?? null;
  return null;
}

/**
 * 확인거리 말 → FRED 발표 번호(release_id). 이름으로 찾으면 'Gross Domestic Product by County'(12-02)·'Chicago Fed Advance Retail Trade Summary'(12-07)처럼
 * 이름이 비슷한 다른 발표가 먼저 걸렸다(2026-11-29 실제 응답). us: 이 말만으로는 어느 나라 지표인지 몰라 글에 '미국'이 있어야 하는 것
 */
const US_RELEASES: { re: RegExp; id: number; us: boolean }[] = [
  { re: /고용보고서|비농업/, id: 50, us: false }, // Employment Situation
  { re: /고용\s?지표|실업률/, id: 50, us: true },
  { re: /PCE|개인소비지출/, id: 54, us: false }, // Personal Income and Outlays
  { re: /생산자물가|PPI/, id: 46, us: true }, // Producer Price Index
  { re: /소비자물가|CPI/, id: 10, us: true }, // Consumer Price Index
  { re: /GDP|국내총생산|성장률/, id: 53, us: true }, // Gross Domestic Product
  { re: /소매판매/, id: 9, us: true }, // Advance Monthly Sales for Retail and Food Services
];

/** 이번 주 리포트 일정 후보로 넣는 미국 발표(FRED release_id → 이름). 한국 시각 같은 날 밤 10시 30분(미국 동부 8시 30분) */
export const US_RELEASE_LABEL: Readonly<Record<number, string>> = {
  50: '미국 고용보고서',
  10: '미국 소비자물가(CPI)',
  46: '미국 생산자물가(PPI)',
  9: '미국 소매판매',
  53: '미국 GDP',
  54: '미국 개인소비지출(PCE) 물가',
};

/**
 * FRED 발표 일정(fred/releases/dates): base부터 days일 동안(앞으로의 날짜는 include_release_dates_with_no_data). 발표 번호·날짜(미국 날짜).
 * 실패하면 던진다(부르는 쪽이 빈 배열로). 2026-11-29 확인: 60일 치 935건, 0.3초 안팎
 */
export async function fetchUsReleases(
  apiKey: string,
  base: string,
  days: number,
  timeoutMs = 6_000,
  init: RequestInit = {},
): Promise<{ id: number; date: string }[]> {
  const url =
    `https://api.stlouisfed.org/fred/releases/dates?api_key=${encodeURIComponent(apiKey)}&file_type=json` +
    `&realtime_start=${base}&realtime_end=${plusDays(base, days)}&include_release_dates_with_no_data=true&sort_order=asc&limit=1000`;
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { release_dates?: { release_id?: number; date?: string }[] };
  return (json.release_dates ?? [])
    .map((r) => ({ id: Number(r.release_id), date: String(r.date ?? '') }))
    .filter((r) => Number.isInteger(r.id) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date >= base);
}

/** 날짜가 없는 미국 지표 확인거리의 다음 발표일(FRED 발표 일정 releases, 미국 날짜). 한국 지표 이야기('국내'·'한국'·'한은')는 잇지 않는다. 못 찾으면 null */
export function usReleaseFor(text: string, releases: readonly { id: number; date: string }[]): string | null {
  if (!releases.length || /국내|한국|한은|우리나라/.test(text)) return null;
  const us = /미국|美|연준/.test(text);
  const hit = US_RELEASES.find((r) => r.re.test(text) && (us || !r.us));
  if (!hit) return null;
  return releases.find((r) => r.id === hit.id)?.date ?? null;
}

/**
 * 날짜까지 남은 때(오늘 today 기준): '오늘'·'내일'·'모레'·'n일 뒤', 두 주 넘으면 'M월 D일', 지났으면 '지난 일정'.
 * withDate면(글에 날짜가 없어 다른 곳에서 찾은 날짜) 'M월 D일, n일 뒤'처럼 날짜를 앞에
 */
export function dueLabel(due: string, today: string, withDate = false): string {
  const n = daysBetween(today, due);
  const date = `${Number(due.slice(5, 7))}월 ${Number(due.slice(8, 10))}일`;
  const rel = n < 0 ? "지난 일정" : n === 0 ? "오늘" : n === 1 ? "내일" : n === 2 ? "모레" : n <= 14 ? `${n}일 뒤` : date;
  return withDate && rel !== date && n >= 0 ? `${date}, ${rel}` : rel;
}
