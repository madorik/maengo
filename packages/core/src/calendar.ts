// 경제 일정 날짜. 오늘의 이슈 분석 '다음에 확인할 것'(2026-11-28 사용자: 정리한 할 일 다 해 — 내일로 이어지는 확인거리)과
// 이번 주 리포트의 일정 후보(2026-11-29, pipeline/src/reports.ts)가 같이 쓴다. 웹은 apps/web/lib/econ-calendar.ts로 가져다 쓴다.
// fetchUsReleases 말고는 순수 함수(DB·네트워크 없음). 날짜는 KST 'YYYY-MM-DD'(미국 지표 발표일만 미국 날짜).
import { isElsewhere } from './places';

/**
 * 한국은행 통화정책방향 결정회의(기준금리 결정) 날짜. 확인거리에 '금통위'만 있고 날짜가 없으면 이 표에서 다음 회의를 찾는다.
 * 맨 앞은 바로 지난 회의다: 며칠 지난 결정을 새 소식처럼 옮긴 글을 거를 때(feed/lineup isOldDecision) 쓴다. 2027년 여덟 번은 한국은행이 2026-10-29에 정한 일정(SBS Biz biz.sbs.co.kr/amp/article/20000343023)으로 2026-12-27 확인. 금융안정회의(3·6·9·12월)는 금리를 정하지 않아 뺐다
 */
export const BOK_RATE_DECISIONS: readonly string[] = ["2026-11-26", "2027-01-14", "2027-02-25", "2027-04-09", "2027-05-27", "2027-07-15", "2027-08-26", "2027-10-15", "2027-11-25"];

/**
 * 미국 연준 FOMC 금리 결정일(회의 둘째 날, 미국 날짜. 발표는 한국 시각 다음 날 새벽). 확인거리에 'FOMC'만 있고 날짜가 없으면 이 표에서 다음 회의를 찾는다.
 * FRED 발표 일정의 'FOMC Press Release'는 날마다 올라 있어 회의 날짜를 알 수 없다(2026-11-29 실제 응답으로 확인).
 * 2026-12-09는 운영 소식('12월 8~9일 FOMC 결정')과 연준 일정으로 확인.
 * 2027년은 연준 보도자료(2026-11-12 'revised tentative schedule of FOMC meetings in 2027', federalreserve.gov monetary20261112a)로 2026-12-26 확인:
 * 회의 둘째 날만. 10월 26~27일은 통화정책 전략 논의만 하고 금리 결정을 발표하지 않아 뺐다. 12월 회의는 11월 16~17일로 당겨졌다
 */
export const FOMC_DECISIONS: readonly string[] = ["2026-12-09", "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-11-17"];

/**
 * 일본은행 금융정책결정회의 결과가 나오는 날(회의 둘째 날, 한국과 같은 날짜, 대개 낮 12시 앞뒤). 엔화 금리는 빌린 엔화로 산 주식이 되돌아오는 길이라
 * 국내 증시에도 닿는데, 날짜 표가 없어 소식이 날짜를 말한 주에만 일정에 들었다(2026-12-27). 일본은행 공식 일정으로 확인:
 * boj.or.jp/en/mopo/mpmsche_minu (2027: 1/21~22, 3/17~18, 4/27~28, 6/10~11, 7/21~22, 9/21~22, 10/28~29, 12/16~17)
 */
export const BOJ_DECISIONS: readonly string[] = ["2026-12-18", "2027-01-22", "2027-03-18", "2027-04-28", "2027-06-11", "2027-07-22", "2027-09-22", "2027-10-29", "2027-12-17"];

const KR_GDP = /성장률|GDP|국내총생산/;
/**
 * 국내 큰 지표 발표일(국가데이터처, 모두 오전 8시). 2026-12-26 점검: 12-28 주 리포트에 넣을 발표 일정이 하나도 없어(미국 큰 지표가 없는 주) 세 번 중 두 번 못 만들었다.
 * 12월 소비자물가는 국가데이터처 공표일정(mods.go.kr cpiOaSchdlView), 11월 산업활동은 연합뉴스 '다음주 경제' 12-26로 확인. 2027년 날짜는 공표일정이 올라오면 더한다
 * (2026-12-27에 다시 봤지만 아직 2026년 표만 있다). 성장률 속보는 한국은행 '2027년중 경제통계1·2국 작성 통계 공표 일정'(2026-12-11 보도자료, 모두 오전 8시)으로 확인
 */
export const KR_RELEASES: readonly { date: string; label: string; re: RegExp }[] = [
  { date: "2026-12-30", label: "한국 11월 산업활동동향", re: /산업활동|산업\s?생산|광공업|생산.*소비|소비.*투자/ },
  { date: "2026-12-31", label: "한국 12월·연간 소비자물가", re: /물가/ },
  { date: "2027-01-21", label: "한국 4분기·연간 성장률(GDP) 속보", re: KR_GDP },
  { date: "2027-04-22", label: "한국 1분기 성장률(GDP) 속보", re: KR_GDP },
  { date: "2027-07-22", label: "한국 2분기 성장률(GDP) 속보", re: KR_GDP },
  { date: "2027-10-26", label: "한국 3분기 성장률(GDP) 속보", re: KR_GDP },
];
/** 한국 수출입 동향: 산업통상부가 매달 1일(휴일에도) 오전 9시쯤. 이름에 몇 월 것인지 적는다('지난달'은 12월 말에 보면 11월로 읽힌다, 2026-12-27) */
const krTrade = (date: string) => ({ label: `한국 ${Number(plusDays(date, -1).slice(5, 7))}월 수출입 동향`, re: /수출|무역/ });
const isMonthStart = (date: string) => date.endsWith("-01");

/** 그날 나오는 국내 큰 지표(없으면 빈 배열). min은 한국 시각 하루 중 분 */
export function krReleasesOn(date: string): { label: string; re: RegExp; min: number }[] {
  return [
    ...KR_RELEASES.filter((r) => r.date === date).map((r) => ({ label: r.label, re: r.re, min: 8 * 60 })),
    ...(isMonthStart(date) ? [{ ...krTrade(date), min: 9 * 60 }] : []),
  ];
}

/** FOMC 의사록 공개일(한국 날짜): 결정 3주 뒤 미국 오후 2시 → 한국 다음 날 새벽 */
export const fomcMinutesDays = (): string[] => FOMC_DECISIONS.map((d) => plusDays(d, 22));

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

/** 회의 '전'의 일을 말하는 글 */
const BEFORE_MEETING = /(?:금통위|FOMC|연준|회의|금리\s?결정)\s?(?:회의\s?)?(?:직전|이전|전(?=\s|에|까지|$)|(?:을|를)?\s?앞두고|에?\s?앞서)/;

/**
 * 확인거리 글에 든 날짜(브리핑 날짜 base 기준). 'M월 D일'은 그 날(반년 넘게 지난 달이면 다음 해), 'D일'만 있으면 이번 달(이미 지났으면 다음 달),
 * '오늘·내일·모레', 날짜 없이 금통위·기준금리 결정이면 다음 결정회의. 못 찾으면 null
 */
export function dueOf(text: string, base: string): string | null {
  const y = Number(base.slice(0, 4));
  const m = Number(base.slice(5, 7));
  const d = Number(base.slice(8, 10));
  // 'M월 D일', 기간이면 끝나는 날('11월 25~27일' → 27일)
  // 해가 적혀 있으면 그 해로('2027년 12월 31일 외환스와프 만료'가 나흘 뒤 일정으로 붙었다, 2026-12-27 연습)
  const md = /(?:(\d{4})년\s?|(내년|내후년|올해|지난해|작년)\s?)?(\d{1,2})월\s?(\d{1,2})(?:\s?[~∼-]\s?(\d{1,2}))?일/.exec(text);
  if (md) {
    const M = Number(md[3]);
    const D = Number(md[5] ?? md[4]);
    const named: Record<string, number> = { 내년: y + 1, 내후년: y + 2, 올해: y, 지난해: y - 1, 작년: y - 1 };
    const Y = md[1] ? Number(md[1]) : md[2] ? named[md[2]]! : M < m - 6 ? y + 1 : M > m + 6 ? y - 1 : y;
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
  // '1월 FOMC 전 12월 고용·물가 자료 공개'의 날은 회의 날이 아니다(12-17 퇴근길 연습: 앵커가 '1월 27일에는 1월 FOMC에 앞서 고용과 물가 자료가 공개될 예정'이라고 했다)
  if (BEFORE_MEETING.test(text)) return null;
  if (/금통위|통화정책방향|기준금리 결정/.test(text) && !/연준|미국|FOMC|ECB|일본은행/.test(text)) return meetingOn(BOK_RATE_DECISIONS, text, base);
  if (/(?:일본은행|BOJ)[^.]{0,10}(?:회의|금리\s?결정|결정회의)/.test(text) && !/의사록|요약/.test(text)) return meetingOn(BOJ_DECISIONS, text, base);
  if ((/FOMC|연준\s?(?:회의|금리\s?결정|통화정책)/.test(text) || US_RATE_CALL.test(text)) && !/의사록/.test(text)) {
    // 표는 미국 날짜이고 결과는 한국 시각 다음 날 새벽에 나온다. 일정 화면·앵커와 같게 한국 날짜로 준다(전에는 브리핑만 하루 이르게 1/27로 적었다, 2026-12-27)
    const us = meetingOn(FOMC_DECISIONS, text, base);
    return us && plusDays(us, 1);
  }
  return null;
}
/** 회의 이름 없이 미국 금리 결정을 묻는 말('내년 1월 미국 추가 금리 인상 여부'). 12-24 출근길 연습에서 날짜가 비어 있었다 */
const US_RATE_CALL = /(?:미국|美|연준)[^.,]{0,8}금리\s?(?:추가\s?)?(?:인상|인하|동결)\s?(?:여부|결정)/;
/** 회의 이름에 바로 붙은 달. '12월 고용을 반영한 FOMC'의 12월은 지표의 달이라 세지 않는다 */
const MEETING_MONTH = /(\d{1,2})월\s?(?:미국\s?|美\s?|추가\s?|다음\s?)*(?:FOMC|연준|금통위|한은|한국은행|일본은행|BOJ|통화정책|기준금리|금리|금융통화|회의)/g;
/** 다음 회의. 글이 회의의 달을 말하면 그 달 회의만('3월 FOMC'를 1월 회의로 적지 않게) */
function meetingOn(days: readonly string[], text: string, base: string): string | null {
  const months = [...text.matchAll(MEETING_MONTH)].map((m) => Number(m[1]));
  return days.find((x) => x >= base && (!months.length || months.includes(Number(x.slice(5, 7))))) ?? null;
}

/**
 * 확인거리 말 → FRED 발표 번호(release_id). 이름으로 찾으면 'Gross Domestic Product by County'(12-02)·'Chicago Fed Advance Retail Trade Summary'(12-07)처럼
 * 이름이 비슷한 다른 발표가 먼저 걸렸다(2026-11-29 실제 응답). us: 이 말만으로는 어느 나라 지표인지 몰라 글에 '미국'이 있어야 하는 것
 */
const US_RELEASES: { re: RegExp; id: number; us: boolean }[] = [
  { re: /고용보고서|비농업/, id: 50, us: false }, // Employment Situation
  { re: /고용\s?지표|고용\s?[·과]\s?물가|실업률/, id: 50, us: true },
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
/**
 * 2027년 미국 큰 지표 발표일(미국 날짜, 모두 동부 8:30). FRED 발표 일정은 새해 날짜가 늦게 올라온다(2026-12-27에 고용·물가·성장률이 3월까지 하나도 없었다):
 * 그대로 두면 1월 8일 고용보고서·13일 소비자물가가 이번 주 일정과 확인거리에서 통째로 빠진다. 2026-12-27 공식 일정으로 확인:
 * 노동통계국 bls.gov/schedule/news_release, 경제분석국 bea.gov/news/schedule/next-year, 인구조사국 census.gov/economic-indicators/calendar-listview.html
 */
const US_2027: Readonly<Record<number, readonly string[]>> = {
  50: ["01-08", "02-05", "03-05", "04-02", "05-07", "06-04", "07-02", "08-06", "09-03", "10-08", "11-05", "12-03"],
  10: ["01-13", "02-11", "03-10", "04-13", "05-12", "06-10", "07-14", "08-11", "09-14", "10-14", "11-10", "12-10"],
  46: ["01-14", "02-12", "03-12", "04-14", "05-13", "06-11", "07-15", "08-10", "09-10", "10-15", "11-12", "12-15"],
  9: ["01-15", "02-17", "03-16", "04-16", "05-14", "06-16", "07-16", "08-16", "09-16", "10-15", "11-16", "12-15"],
  53: ["01-28", "02-25", "03-31", "04-29", "05-27", "06-25", "07-29", "08-25", "09-30", "10-28", "11-24", "12-22"],
  54: ["01-28", "02-25", "03-31", "04-29", "05-27", "06-25", "07-29", "08-25", "09-30", "10-28", "11-24", "12-22"],
};

/** FRED가 준 발표 일정에 적어 둔 공식 날짜를 더한다. FRED에 같은 지표가 열흘 안에 있으면 그쪽을 믿는다(셧다운으로 미뤄진 날짜). fetchUsReleases가 실패했을 때도 부른다(빈 목록) */
export function withKnownReleases(list: readonly { id: number; date: string }[], base: string, days: number): { id: number; date: string }[] {
  const end = plusDays(base, days);
  const known = Object.entries(US_2027).flatMap(([id, dates]) => dates.map((d) => ({ id: Number(id), date: `2027-${d}` })));
  const add = known.filter((k) => k.date >= base && k.date <= end && !list.some((r) => r.id === k.id && Math.abs(daysBetween(r.date, k.date)) <= 10));
  return [...list, ...add].sort((a, b) => a.date.localeCompare(b.date));
}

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
  const list = (json.release_dates ?? [])
    .map((r) => ({ id: Number(r.release_id), date: String(r.date ?? '') }))
    .filter((r) => Number.isInteger(r.id) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date >= base);
  return withKnownReleases(list, base, days);
}

/** 날짜가 없는 미국 지표 확인거리의 다음 발표일(FRED 발표 일정 releases, 미국 날짜). 한국 지표 이야기('국내'·'한국'·'한은')는 잇지 않는다. 못 찾으면 null */
export function usReleaseFor(text: string, releases: readonly { id: number; date: string }[]): string | null {
  if (!releases.length || /국내|한국|한은|우리나라/.test(text)) return null;
  const us = /미국|美|연준|FOMC/.test(text);
  const hit = US_RELEASES.find((r) => r.re.test(text) && (us || !r.us));
  if (!hit) return null;
  const days = releases.filter((r) => r.id === hit.id).map((r) => r.date);
  // 'N월 지표'라고 달을 말했으면 그 달 치가 나오는 날만. 12-21 퇴근길 연습은 발표 일정을 못 받은 채 '11월 근원 PCE'에 다음 달 치 발표일(1/28)을 붙여
  // 앵커가 '내년 1월 28일에는 미국 11월 근원 개인소비지출 물가지수가 발표돼'라고 읽었다. GDP는 분기라 보지 않는다
  const said = [...text.matchAll(/(\d{1,2})월(?!\s?\d{1,2}일)/g)].map((m) => Number(m[1]));
  if (!said.length || hit.id === 53 || !days.length) return days[0] ?? null;
  const month = (d: string) => Number(d.slice(5, 7));
  const about = (d: string) => (month(d) === 1 ? 12 : month(d) - 1);
  if (said.includes(about(days[0]!)) || said.includes(month(days[0]!))) return days[0]!;
  return days.find((d) => said.includes(about(d))) ?? null;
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

// ---- 리포트 일정·결과 알림에 넣을 일정인지(2026-12-25) ----

/**
 * 증시를 움직이는 주요 일정인지(2026-12-25 사용자 '리포트 일정도 증시에 영향을 주는 주요 이벤트들만 보여줘야해').
 * 브리핑 확인거리·소식에서 나온 후보는 이 말이 있어야 남긴다(발표 일정 FRED 미국 지표·금통위·FOMC는 견주지 않는다):
 * 중앙은행 금리 결정, 물가·고용·성장·소비·제조업·수출 지표, 기업 실적(크기는 AI가 고른다), 선물·옵션 만기, 증시 안정 대책, MSCI 지수 결정(편입 여부, 편입 효력일은 UNCHECKABLE_EVENT로 빠짐), 관세·예산·세제·신용등급처럼 시장 전체에 닿는 결정.
 * 12-21 주 '코스닥 4곳 상장'처럼 개별 기업 상장·행사는 빠진다
 */
export const MARKET_EVENT = /금리|금통위|금융통화|FOMC|연준|파월|중앙은행|일본은행|BOJ|ECB|인민은행|CPI|PPI|PCE|물가|고용|실업|비농업|GDP|성장률|소매판매|ISM|PMI|구매관리자|수출|무역수지|경상수지|산업활동|실적|어닝|만기|증안펀드|시장\s?안정|관세|예산|세제|국채|신용등급|OPEC|산유국|잭슨홀|베이지북|의사록|MSCI/i;

/**
 * 공사 일정 이야기(착공·완공). 반도체 공장 말고는 증시 소식이 아니다(2026-12-27 사용자 '완공이 왜들어가': 12-18 퇴근길 연습 원고
 * '새만금 데이터센터를 2027년 3월 착공해 2029년 완공하고 …'). 수집(feed/scope)·원고(briefing-script)·근거 줄(web detail-review)이 같이 쓴다
 */
export const isBuildTalk = (text: string): boolean => /완공|준공|착공|기공식|첫\s?삽/.test(text) && !/반도체|HBM|파운드리|팹(?![가-힣])/.test(text);

/** 확인거리로 두는 가장 먼 날(날수). FOMC·금통위 사이가 길어야 8주라 다음 회의는 들어간다 */
const WATCH_HORIZON_DAYS = 60;
/**
 * '다음에 볼 것'으로 두기엔 너무 먼 일인지. 2026-12-18 퇴근길 연습의 원고가 '2027년 3월 데이터센터 착공, 2029년 완공도 지켜볼 대목입니다'로 끝났다.
 * 날이 적혀 있으면 그 날, 달까지면 그달 1일, 해만 있으면 1월 1일('말'·'까지'·'연말'은 그해 끝)로 본다. 날짜를 못 읽으면 멀지 않은 것으로 둔다
 */
export function isFarWatch(text: string, base: string): boolean {
  const limit = plusDays(base, WATCH_HORIZON_DAYS);
  const day = /\d{1,2}월\s?\d{1,2}(?:\s?[~∼-]\s?\d{1,2})?일/.test(text) ? dueOf(text, base) : null;
  if (day) return day > limit;
  const y = Number(base.slice(0, 4));
  const near = [...text.matchAll(/(?:(20\d{2})년|(내년|내후년))(?:\s?(\d{1,2})월)?(?:\s?(\d)분기)?(?:\s?(상반기|하반기))?(\s?말|\s?까지|\s?연말)?/g)].map((m) => {
    const Y = m[1] ? Number(m[1]) : m[2] === '내년' ? y + 1 : y + 2;
    const M = m[3] ? Number(m[3]) : m[4] ? Number(m[4]) * 3 - 2 : m[5] === '하반기' ? 7 : m[6] ? 12 : 1;
    return `${Y}-${String(M).padStart(2, '0')}-01`;
  });
  return near.length > 0 && near.every((d) => d > limit);
}

/**
 * 결과를 다음 날 기사로 확인하기 어려운 일정: 브리핑 확인거리·소식에서 나온 후보는 이런 글이면 뺀다(발표 일정은 견주지 않는다).
 * 2026-12-25 운영 2주 일정 10개 가운데 결과를 못 찾은 5개가 지수 편입·지수 산정 중단·분양·사내 전략회의·정책 방향이었다(찾은 것은 물가·소매판매·일본은행·GDP·상장).
 * 편입·편출은 날짜 전에 이미 정해진 일이라 그날 나올 결과가 없고(편입 여부·결정 발표는 둔다), 회의는 결과가 공개되지 않는다.
 * 분양·청약·입주·재건축·아파트·부동산 대책은 2026-12-24부터 다루지 않는다(부동산 뺌). 집값·전세는 금리 일정 글에도 곁들여 나와 보지 않는다
 */
export const UNCHECKABLE_EVENT = /분양|청약|입주|재건축|재개발|아파트|부동산\s?대책|주택\s?공급|전략\s?회의|사장단|간담회|워크숍|비공개|편입(?!\s?(?:여부|결정|심사|관찰))|편출|지수\s?산정|산정\s?중단|리밸런싱/;

/** 리포트에 넣을 만한 일정 글인지: 증시를 움직이는 일정이고(MARKET_EVENT) 결과를 다음 날 확인할 수 있는 것(UNCHECKABLE_EVENT 아님) */
/** 한국·미국·중국·일본 밖 일정은 우리 증시로 바로 이어질 때만(places, 2026-12-27) */
export const majorEvent = (text: string) => MARKET_EVENT.test(text) && !UNCHECKABLE_EVENT.test(text) && !isElsewhere(text);

/** 이벤트가 아니라 과정·통계인 확인거리('업종 동반 하락 일수'·'외국인 매수 흐름'·'투자 심리'). 날짜가 붙어도 결과 기사로 집을 수 없다 */
const NOT_EVENT = /일수|흐름|추이|분위기|심리|변동성/;

/**
 * 결과 알림(종)을 걸 수 있는 확인거리인지: 날짜(due 'YYYY-MM-DD')가 정해진 일정(발표·결정·회의·실적·표결 같은)이고 결과를 다음 날 확인할 수 있는 것.
 * 2026-12-25 사용자 '결과 알림 받아야 되는 항목들도 이벤트 중심으로해': 운영 회원이 건 확인거리 4개 가운데 결과를 찾은 것은 날짜가 있는 일정
 * '10일 하원 정보위원회 젠슨 황 출석' 하나뿐이고, '시행령 개정 과정의 보완 논의'·'2027년 1월 말 개발자들의 개선안 초안'·'올해 남은 거래일의 업종 동반 하락 일수'는 끝내 못 찾았다
 */
export function watchFollowable(text: string, due: string | null | undefined): boolean {
  return !!due && /^\d{4}-\d{2}-\d{2}$/.test(due) && !UNCHECKABLE_EVENT.test(text) && !NOT_EVENT.test(text);
}

// ── 시장 운영 달력(2026-12-25 사용자 '모두 다 해', 보고서 제안 3) ──
// 미국 휴장·단축장, 미국 서머타임 전환, 선물·옵션 동시만기, 새해 첫 거래일 늦은 개장. '이유 없이 움직인 날'과 휴장일에 '뉴욕 마감' 꼭지가 틀리는 일을 줄인다.
// 미국 휴장은 NYSE 규칙(정해진 요일·토요일이면 금요일·일요일이면 월요일, 1월 1일이 토요일이면 쉬지 않음, 부활절 앞 금요일)으로 셈한다.
// MSCI 정기변경·한국 ETF 분배금은 날짜를 미리 못 박지 못해 소식 후보(MARKET_EVENT의 MSCI)로 둔다

/** 그 달 n번째 요일(0=일요일)의 날짜. n이 -1이면 마지막 */
export function nthWeekday(y: number, m: number, weekday: number, n: number): string {
  if (n < 0) {
    const last = new Date(Date.UTC(y, m, 0));
    const back = (last.getUTCDay() - weekday + 7) % 7;
    return iso(y, m, last.getUTCDate() - back);
  }
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return iso(y, m, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

/** 부활절(그레고리력, 익명 알고리즘) */
function easter(y: number): string {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, month, day);
}

/** 정해진 날짜 공휴일을 주말이면 옮긴다(토요일 → 금요일, 일요일 → 월요일) */
function observed(date: string): string {
  const w = new Date(`${date}T00:00:00Z`).getUTCDay();
  return w === 6 ? plusDays(date, -1) : w === 0 ? plusDays(date, 1) : date;
}

/** 그해 미국 증시(NYSE) 휴장일과 이름 */
export function usMarketHolidays(y: number): { date: string; name: string }[] {
  const out = [
    { date: nthWeekday(y, 1, 1, 3), name: "마틴 루서 킹 데이" },
    { date: nthWeekday(y, 2, 1, 3), name: "대통령의 날" },
    { date: plusDays(easter(y), -2), name: "성금요일" },
    { date: nthWeekday(y, 5, 1, -1), name: "메모리얼 데이" },
    { date: observed(iso(y, 6, 19)), name: "준틴스" },
    { date: observed(iso(y, 7, 4)), name: "독립기념일" },
    { date: nthWeekday(y, 9, 1, 1), name: "노동절" },
    { date: nthWeekday(y, 11, 4, 4), name: "추수감사절" },
    { date: observed(iso(y, 12, 25)), name: "성탄절" },
  ];
  // 새해 첫날이 토요일이면 앞 금요일(지난해 12-31)에 쉬지 않는다(NYSE)
  const ny = iso(y, 1, 1);
  if (new Date(`${ny}T00:00:00Z`).getUTCDay() !== 6) out.unshift({ date: observed(ny), name: "새해 첫날" });
  return out;
}

/** 그해 미국 증시 단축 거래일(오후 1시 마감): 추수감사절 다음 날, 성탄 전날이 평일이면 그날 */
export function usEarlyCloses(y: number): string[] {
  const out = [plusDays(nthWeekday(y, 11, 4, 4), 1)];
  const eve = iso(y, 12, 24);
  const w = new Date(`${eve}T00:00:00Z`).getUTCDay();
  if (w >= 1 && w <= 4) out.push(eve);
  return out;
}

/** 선물·옵션 동시만기(3·6·9·12월 둘째 목요일, 그날 국내 증시가 쉬면 앞 거래일) */
export function quarterlyExpiries(y: number, isClosed: (d: string) => boolean): string[] {
  return [3, 6, 9, 12].map((m) => {
    let d = nthWeekday(y, m, 4, 2);
    while (isClosed(d)) d = plusDays(d, -1);
    return d;
  });
}

const weekdayKo = (d: string) => "일월화수목금토"[new Date(`${d}T00:00:00Z`).getUTCDay()]!;

/**
 * 브리핑에 넣을 시장 운영 소식 줄(그날 해당하는 것만, 없으면 빈 배열). isClosed는 국내 증시가 쉬는 날인지(core/kst isMarketClosedDate).
 * - 출근길(date): 어젯밤 미국 휴장(그래서 뉴욕 마감 숫자가 그 전 거래일 것), 이번 주 미국 서머타임 전환, 오늘 동시만기, 새해 첫 거래일 늦은 개장
 * - 퇴근길(date): 오늘 밤 미국 휴장·단축장, 내일(다음 거래일) 동시만기·늦은 개장, 이번 주말 서머타임 전환
 */
export function marketOps(date: string, slot: "am" | "pm", isClosed: (d: string) => boolean): string[] {
  const y = Number(date.slice(0, 4));
  const years = [y - 1, y, y + 1];
  const usHoliday = new Map(years.flatMap(usMarketHolidays).map((h) => [h.date, h.name]));
  const early = new Set(years.flatMap(usEarlyCloses));
  const expiries = new Set(years.flatMap((yy) => quarterlyExpiries(yy, isClosed)));
  const dstStart = new Set(years.map((yy) => nthWeekday(yy, 3, 0, 2)));
  const dstEnd = new Set(years.map((yy) => nthWeekday(yy, 11, 0, 1)));
  const nextTrading = (d: string) => {
    let x = plusDays(d, 1);
    while (isClosed(x)) x = plusDays(x, 1);
    return x;
  };
  // 그해 첫 거래일(1월 1일 뒤 처음 여는 날): 한국거래소는 오전 10시에 연다
  const firstDay = (d: string) => d.slice(5) <= "01-10" && nextTrading(`${Number(d.slice(0, 4)) - 1}-12-31`) === d;
  const out: string[] = [];
  if (slot === "am") {
    // 어젯밤(미국 날짜로 어제) 미국 휴장
    const usDay = plusDays(date, -1);
    const name = usHoliday.get(usDay);
    if (name) out.push(`어젯밤 미국 증시 휴장(${name}), 뉴욕 마감 숫자는 그 전 거래일 기준`);
    // 서머타임이 바뀐(일요일) 뒤 첫 거래일 아침
    const lastSunday = plusDays(date, -(new Date(`${date}T00:00:00Z`).getUTCDay() || 7));
    if (!isClosed(date) && nextTrading(lastSunday) === date) {
      if (dstStart.has(lastSunday)) out.push("미국 서머타임 시작, 이번 주부터 뉴욕 정규장 마감이 한국 시각 오전 5시로 한 시간 당겨짐");
      if (dstEnd.has(lastSunday)) out.push("미국 서머타임 끝, 이번 주부터 뉴욕 정규장 마감이 한국 시각 오전 6시로 한 시간 늦어짐");
    }
    if (!isClosed(date) && expiries.has(date)) out.push("오늘 선물·옵션 동시만기, 장 막판 수급 변동 주의");
    if (!isClosed(date) && firstDay(date)) out.push("새해 첫 거래일, 국내 증시 오전 10시 개장");
  } else {
    const name = usHoliday.get(date);
    if (name) out.push(`오늘 밤 미국 증시 휴장(${name})`);
    else if (early.has(date)) out.push("오늘 밤 미국 증시 단축 거래(현지 오후 1시 마감)");
    // 다음 거래일 일은 오늘이 거래일이거나 바로 앞날일 때만(쉬는 날마다 되풀이하지 않게)
    const next = nextTrading(date);
    const tomorrow = next === plusDays(date, 1);
    const ahead = tomorrow ? "내일" : `${weekdayKo(next)}요일`;
    if (!isClosed(date) || tomorrow) {
      if (expiries.has(next)) out.push(`${ahead} 선물·옵션 동시만기`);
      if (firstDay(next)) out.push(`${ahead} 새해 첫 거래일, 국내 증시 오전 10시 개장`);
    }
    // 서머타임이 바뀌는 일요일 앞 마지막 거래일 퇴근길
    const sunday = plusDays(date, 7 - new Date(`${date}T00:00:00Z`).getUTCDay());
    if (!isClosed(date) && next > sunday) {
      if (dstStart.has(sunday)) out.push("이번 일요일 미국 서머타임 시작, 다음 주부터 뉴욕 정규장 마감이 한국 시각 오전 5시");
      if (dstEnd.has(sunday)) out.push("이번 일요일 미국 서머타임 끝, 다음 주부터 뉴욕 정규장 마감이 한국 시각 오전 6시");
    }
  }
  return out;
}

// ── 발표 시각과 다음 관문(2026-12-26 리포트 점검 → 사용자 '위에 고칠것 모두 작업해서') ──
// 발표 시각은 원래 apps/web/lib/today-event.ts에 있었다. 결과 알림(pipeline report-result)이 발표 직후에 결과를 찾으려고 여기로 옮겼다.

/** 발표 시각('22:30', 한국 시각)과 하루 중 분(0~1439) */
export interface EventClock {
  text: string;
  min: number;
}

/**
 * 미국 서머타임인지(3월 둘째 일요일 ~ 11월 첫째 일요일, 날짜만 본다). 미국 발표는 동부 8시 30분·FOMC는 오후 2시라
 * 서머타임엔 한국 시각이 한 시간 당겨진다(밤 9:30·새벽 3시)
 */
export function usSummerTime(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  // 그 달 n번째 일요일의 날짜
  const sunday = (month: number, n: number) => 1 + ((7 - new Date(Date.UTC(y, month - 1, 1)).getUTCDay()) % 7) + (n - 1) * 7;
  return (m > 3 && m < 11) || (m === 3 && d >= sunday(3, 2)) || (m === 11 && d < sunday(11, 1));
}

const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/**
 * 일정의 발표 시각(한국 시각). 발표 일정 표에서 온 일정(source 'calendar': 미국 지표·FOMC·금통위)만 안다.
 * 소식·브리핑 확인거리에서 온 일정은 시각을 몰라 없다(화면은 시각 자리에 날짜를 보인다). 금통위는 정확한 시각을 정해 두지 않아 '오전'
 */
export function eventClock(e: { date: string; title: string; source?: string }): EventClock | undefined {
  if (e.source !== "calendar") return undefined;
  // 국내 지표는 아침에(한국 소비자물가를 미국 발표 시각으로 보지 않게)
  const kr = /미국|美|FOMC/.test(e.title) ? undefined : krReleasesOn(e.date).find((r) => r.re.test(e.title));
  if (kr) return { text: hhmm(kr.min), min: kr.min };
  if (/^\s*(?:한국|국내)(?!은행)/.test(e.title)) return undefined;
  const summer = usSummerTime(e.date);
  const at = (min: number): EventClock => ({ text: hhmm(min), min });
  if (/FOMC|연준/.test(e.title)) return at(summer ? 3 * 60 : 4 * 60);
  if (/한국은행|금통위|금융통화위원회/.test(e.title)) return { text: "오전", min: 10 * 60 };
  if (/고용보고서|비농업|소비자물가|CPI|생산자물가|PPI|소매판매|GDP|국내총생산|PCE|개인소비지출|실업수당|내구재/.test(e.title)) return at(summer ? 21 * 60 + 30 : 22 * 60 + 30);
  return undefined;
}

/**
 * 이슈 분석 확인거리(소식에서 온 일정)의 발표 시각(2026-12-26 일정 줄 시각). 확인거리 날짜는 발표하는 나라의 날짜라
 * 미국 지표(동부 8시 30분 = 한국 같은 날 밤)와 금통위(오전)만 안다. FOMC(동부 오후 2시)는 한국 날짜로 다음 날 새벽이라 날짜와 시각이 어긋나 쓰지 않는다.
 * 미국 지표는 '미국'·'美'가 제목에 있을 때만(한국 소비자물가·GDP는 오전 8시라 다르다)
 */
export function watchClock(title: string, date: string): EventClock | undefined {
  if (/FOMC|연준/.test(title)) return undefined;
  if (/한국은행|금통위|금융통화위원회/.test(title)) return { text: "오전", min: 10 * 60 };
  if (/미국|美/.test(title)) return eventClock({ date, title, source: "calendar" });
  return undefined;
}

/** 일정 이름(제목 첫 쉼표 앞) */
const nameOf = (title: string) => title.split(/[,，]/)[0]!.trim();

/**
 * 리포트 일정의 발표 시각: 발표 일정 표(eventClock) → 소식에서 온 미국 지표·금통위(watchClock) → 일본은행(시각을 미리 정해 두지 않고 대개 낮 12시 앞뒤).
 * exact: 그 시각 전에는 결과가 나올 수 없다(미국 지표·FOMC). 이름(쉼표 앞)만 본다: '삼성전자 실적, 한국은행 결정 앞두고'를 금통위로 보지 않게
 */
export function releaseClock(e: { date: string; title: string; source?: string }): (EventClock & { exact: boolean }) | undefined {
  const name = nameOf(e.title);
  if (/일본은행|BOJ/.test(name)) return { text: "12:00", min: 12 * 60, exact: false };
  // 한국은행이 내는 보고서(금융안정보고서 등)는 금리 결정이 아니다
  if (/한국은행/.test(name) && !/금리|금통위|통화/.test(name)) return undefined;
  const c = eventClock({ ...e, title: name }) ?? watchClock(name, e.date);
  return c && { ...c, exact: /^\d/.test(c.text) };
}

/** 발표 시각(그 순간). 모르면 null */
export function releaseAt(e: { date: string; title: string; source?: string }): Date | null {
  const c = releaseClock(e);
  return c ? new Date(Date.parse(`${e.date}T00:00:00+09:00`) + c.min * 60_000) : null;
}

/** 화면에 쓰는 발표 시각: '밤 10:30'·'새벽 4시'·'오전'·'낮 12시쯤' */
export function clockLabel(c: EventClock & { exact?: boolean }): string {
  if (!/^\d/.test(c.text)) return c.text;
  const h = Math.floor(c.min / 60);
  const m = c.min % 60;
  const part = h < 6 ? "새벽" : h < 12 ? "오전" : h === 12 ? "낮" : h < 18 ? "오후" : h < 21 ? "저녁" : "밤";
  const hour = h % 12 || 12;
  return `${part} ${m ? `${hour}:${pad(m)}` : `${hour}시`}${c.exact === false ? "쯤" : ""}`;
}

/**
 * 날짜 칸·줄기에 쓰는 짧은 이름: 쉼표·가운뎃점 앞 이름만('증안펀드 논의, 코스피 5,000선 …' → '증안펀드 논의'), 앞의 나라·달은 뗀다. 9자까지(넘으면 낱말 사이에서)
 */
export function shortTitle(title: string): string {
  const head = title.split(/,\s|·|…|:/)[0] ?? title;
  const t = head.replace(/^(미국|한국|국내)\s+/, "").replace(/^\d{1,2}월\s+/, "").trim();
  if (t.length <= 9) return t;
  const cut = t.slice(0, 10).lastIndexOf(" ");
  return (cut >= 2 ? t.slice(0, cut) : t.slice(0, 9)).trimEnd();
}

/** 이름으로 알아보는 일정의 짧은 이름(앞에서부터 첫 번째). 날짜 칸 한 칸(6자 안팎)에 들어가게 */
const KNOWN_NAMES: { re: RegExp; short: string }[] = [
  // 의사록은 어느 회의 것인지부터(한국은행·일본은행 의사록이 'FOMC 의사록'으로 보였다, 2027-01-02 점검)
  { re: /(?:금통위|금융통화|한국은행|한은).*의사록/, short: "금통위 의사록" },
  { re: /(?:일본은행|BOJ).*의사록/, short: "일본은행 의사록" },
  { re: /(?:유럽중앙은행|ECB).*의사록/, short: "ECB 의사록" },
  { re: /(?:FOMC|연준|연방준비|미국|美).*의사록/, short: "FOMC 의사록" },
  { re: /FOMC|연준.*(?:금리|회의|결정)/, short: "FOMC" },
  { re: /일본은행|BOJ/, short: "일본은행" },
  { re: /유럽중앙은행|ECB/, short: "ECB" },
  { re: /금통위|금융통화|한국은행.*금리/, short: "한국은행" },
  { re: /(?:GDP|국내총생산).*(?:PCE|물가)/, short: "GDP·물가" },
  { re: /고용보고서|비농업/, short: "고용" },
  { re: /소비자물가|CPI/, short: "소비자물가" },
  { re: /생산자물가|PPI/, short: "생산자물가" },
  { re: /PCE|개인소비지출/, short: "PCE 물가" },
  { re: /소매판매/, short: "소매판매" },
  { re: /GDP|국내총생산/, short: "GDP" },
  { re: /산업활동|산업\s?생산|광공업/, short: "산업활동" },
  { re: /수출입|수출\s?동향/, short: "수출" },
];

/** 날짜 칸에 쓰는 일정 이름('생산자물가'·'일본은행'·'GDP·물가'). 아는 이름이 아니면 shortTitle */
export function eventShortName(title: string): string {
  const name = nameOf(title);
  return KNOWN_NAMES.find((x) => x.re.test(name))?.short ?? shortTitle(title);
}

/** 문장에 쓰는 일정 이름: 미국 지표엔 '미국'을 붙인다('미국 생산자물가', '일본은행') */
export function eventPlainName(title: string): string {
  const short = eventShortName(title);
  if (/^(?:미국|美)/.test(nameOf(title)) && !short.startsWith("FOMC")) return `미국 ${short}`;
  return /^한국(?!은행)/.test(nameOf(title)) && !short.startsWith("한국") ? `한국 ${short}` : short;
}

/** 다음 관문: 결과가 아직 안 나온 다음 승부처 */
export interface Gate {
  date: string;
  /** 한국 시각('밤 10:30'). 모르면 없다 */
  time?: string;
  name: string;
  /** 그 앞에 결과를 기다리는 다른 일정이 있다(승부처를 앞당겨 말할 때). '다음은'이 아니라 '승부처는'으로 쓴다 */
  ahead?: true;
}

/** 다음 주에 나오는 것 가운데 무엇을 관문으로 말할지(앞이 먼저) */
const GATE_RANK = [10, 50, 54, 53, 46, 9];

/**
 * 다음 관문: 이번 주(start 월요일) 일정 가운데 결과가 아직이고 지나지 않은(today부터) 첫 일정, 없으면 다음 주의 가장 큰 발표(FOMC → 금통위 → 물가·고용 → GDP…).
 * keyFirst면 이번 주 승부처(key, 알림 제목과 큰 제목이 말한 일정)가 아직일 때 그것부터: 맨 위 한 줄은 승부처를 말하는데 첫 일정을 넘겨, 12-28 주 알림은
 * '12월 수출'인데 화면 맨 위는 '30일 산업활동 주목'이 됐다(2026-12-28).
 * 같은 날 GDP와 PCE가 같이 나오면 '미국 GDP·물가' 하나로. 오늘보다 앞선 것은 말하지 않는다(지난 리포트를 다시 볼 때). 없으면 null
 */
export function nextGate(
  start: string,
  events: readonly { date: string; title: string; source?: string; key?: boolean }[],
  hasResult: (k: number) => boolean,
  releases: readonly { id: number; date: string }[],
  today: string,
  opts: { keyFirst?: boolean } = {},
): Gate | null {
  const waiting = events
    .map((e, k) => ({ e, k }))
    // 오늘 것은 발표 시각을 아는 것만(시각을 모르는 오늘 일정은 이미 지났을 수 있다)
    .filter(({ e, k }) => !hasResult(k) && (e.date > today || (e.date === today && !!releaseClock(e))))
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || a.k - b.k)
    .map(({ e }) => e);
  const left = (opts.keyFirst ? waiting.find((e) => e.key) : undefined) ?? waiting[0];
  if (left) {
    const c = releaseClock(left);
    return { date: left.date, ...(c ? { time: clockLabel(c) } : {}), name: eventPlainName(left.title), ...(left !== waiting[0] ? { ahead: true as const } : {}) };
  }
  const from = plusDays(start, 7);
  const to = plusDays(start, 13);
  const inside = (d: string) => d >= from && d <= to && d >= today;
  const gate = (date: string, title: string, name: string): Gate => {
    const c = releaseClock({ date, title, source: "calendar" });
    return { date, ...(c ? { time: clockLabel(c) } : {}), name };
  };
  const fomc = FOMC_DECISIONS.map((d) => plusDays(d, 1)).find(inside);
  if (fomc) return gate(fomc, "미국 FOMC 금리 결정", "FOMC");
  const bok = BOK_RATE_DECISIONS.find(inside);
  if (bok) return gate(bok, "한국은행 금리 결정", "한국은행 금리 결정");
  const next = releases.filter((r) => inside(r.date) && GATE_RANK.includes(r.id)).sort((a, b) => GATE_RANK.indexOf(a.id) - GATE_RANK.indexOf(b.id) || a.date.localeCompare(b.date))[0];
  if (!next) {
    const boj = BOJ_DECISIONS.find(inside);
    if (boj) return gate(boj, "일본은행 금리 결정", "일본은행 금리 결정");
    // 미국 큰 지표가 없는 주면 국내 지표
    for (let k = 7; k <= 13; k++) {
      const date = plusDays(start, k);
      const kr = inside(date) ? krReleasesOn(date)[0] : undefined;
      if (kr) return gate(date, kr.label, eventPlainName(kr.label));
    }
    return null;
  }
  const same = (id: number) => releases.some((r) => r.id === id && r.date === next.date);
  const title = US_RELEASE_LABEL[next.id]!;
  return gate(next.date, title, same(53) && same(54) ? "미국 GDP·물가" : eventPlainName(title));
}

/** 관문을 문장에 쓰는 꼴: '23일 미국 GDP·물가', 오늘이면 '오늘 미국 소매판매' */
export const gateText = (g: Gate, today: string): string => `${g.date === today ? "오늘" : `${Number(g.date.slice(8, 10))}일`} ${g.name}`;
