// 장 앞뒤 숫자판(2026-12-24 사용자 '미장과 국장을 엮어서 오늘의 증시가 어떻게 흘러갈지 오전에 미리 예측해 주는 거야. 그리고 오후에 브리핑해 주면 좋을 게 뭔지 검토해 봐',
// '전문 애널리스트들의 패턴이나 그들이 보는 데이터들이 무엇인지 … 넣어 봐').
// 증권사 장 전 시황은 미국 3대 지수 → 필라델피아 반도체 → 원인 → (야간선물) → 전 거래일 외국인 수급 → 일정 → 출발 전망 한 줄 차례로,
// 마감 시황은 종가·등락 → 외국인·기관·개인 → 주도 업종 → 환율 종가 → 원인 → 오늘 밤 일정 → 기준 시각(15:30) 차례로 쓴다.
// 이 파일은 네이버 증권 JSON(키 없음, 비공식) 답을 AI에게 줄 데이터 한 줄로 바꾸는 순수 함수다. 받기는 lib/server/market-tape.ts

export interface NaverQuote {
  closePrice?: string;
  compareToPreviousClosePrice?: string;
  fluctuationsRatio?: string;
  /** 환율·채권: 전일보다 얼마(부호 있음) */
  fluctuations?: string;
  localTradedAt?: string;
  marketStatus?: string;
  compareToPreviousPrice?: { code?: string; name?: string } | null;
  /** 유가: 전일 종가(정산가)와 그 날짜('2026.12.31.') */
  marketIndexTotalInfos?: { code?: string; keyDesc?: string; value?: string }[] | null;
}

/**
 * 그날 유가 정산가. 네이버의 '전일' 값에 그 날짜가 적혀 있을 때만, 아니면 장이 닫힌 뒤의 마지막 값이 그날 것일 때. 모르면 null.
 * 아침 7시의 값은 마지막 거래 값이라 기사가 쓰는 정산가와 다르다(12-30: 77.07달러, 정산가 76.36달러)
 */
export function oilSettle(j: NaverQuote | null | undefined, day: string): number | null {
  const last = j?.marketIndexTotalInfos?.find((x) => x.code === 'lastClosePrice');
  const value = num(last?.value);
  if (last && (last.keyDesc ?? '').replace(/\.$/, '').replaceAll('.', '-') === day && value > 0) return value;
  const q = parseQuote(j);
  return q?.closed && q.day === day ? q.value : null;
}

export interface Quote {
  value: number;
  /** 전일보다 몇 %(내렸으면 음수) */
  pct: number;
  /** 전일보다 얼마(내렸으면 음수). 없으면 null */
  change: number | null;
  /** 그 시장의 현지 날짜 YYYY-MM-DD */
  day: string;
  /** 현지 시각 HH:MM */
  time: string;
  closed: boolean;
}

const num = (s: string | undefined): number => Number(String(s ?? '').replaceAll(',', '').replace('+', ''));

/** 네이버 답 하나를 숫자로. 값이 없거나 날짜를 못 읽으면 null. 등락 부호는 지수·종목은 compareToPreviousPrice로, 환율·채권은 숫자 부호로 */
export function parseQuote(j: NaverQuote | null | undefined): Quote | null {
  if (!j) return null;
  const value = num(j.closePrice);
  const at = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(j.localTradedAt ?? '');
  if (!at || !Number.isFinite(value) || value <= 0) return null;
  const falling = j.compareToPreviousPrice?.name === 'FALLING' || j.compareToPreviousPrice?.code === '5' || j.compareToPreviousPrice?.code === '4';
  const signed = (x: number) => (falling ? -Math.abs(x) : x);
  const pct = num(j.fluctuationsRatio);
  const rawChange = j.compareToPreviousClosePrice ?? j.fluctuations;
  const change = rawChange == null || rawChange === '' ? null : num(rawChange);
  return {
    value,
    pct: Number.isFinite(pct) ? signed(pct) : 0,
    change: change == null || !Number.isFinite(change) ? null : signed(change),
    day: at[1]!,
    time: at[2]!,
    closed: j.marketStatus === 'CLOSE',
  };
}

/** +1.14% · −0.23% (빼기는 긴 줄표 대신 수학 빼기표, components/ui/Signed와 같게) */
export function pctText(pct: number): string {
  const r = Math.round(pct * 100) / 100;
  if (r === 0) return '0.00%';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(2)}%`;
}

const comma = (n: number, digits: number) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** '12월 23일' */
export function dayText(day: string): string {
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
}

/** 이 날짜(KST 브리핑 날짜)보다 이만큼 넘게 지난 미국 값은 쓰지 않는다(연휴 뒤 첫 아침까지) */
export const US_STALE_DAYS = 4;

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** 마감한 미국 값 가운데 가장 늦은 마감일의 것만(마감 전이거나 오래됐으면 뺀다). 하나도 없으면 null */
function usLatest(quotes: readonly { name: string; q: Quote | null }[], date: string): { day: string; same: { name: string; q: Quote }[] } | null {
  const ok = quotes.filter((x): x is { name: string; q: Quote } => !!x.q && x.q.closed && daysBetween(x.q.day, date) >= 0 && daysBetween(x.q.day, date) <= US_STALE_DAYS);
  if (!ok.length) return null;
  const day = ok.map((x) => x.q.day).sort().at(-1)!;
  return { day, same: ok.filter((x) => x.q.day === day) };
}

/** 밤사이 미국 지수 한 줄: '뉴욕 12월 23일(현지) 마감: 나스닥 25,028.96(+1.14%) · …'. 마감 전이거나 오래됐으면 그 지수는 뺀다 */
export function usCloseLine(quotes: readonly { name: string; q: Quote | null }[], date: string): string | null {
  const us = usLatest(quotes, date);
  if (!us) return null;
  return `뉴욕 ${dayText(us.day)}(현지) 마감: ${us.same.map((x) => `${x.name} ${comma(x.q.value, 2)}(${pctText(x.q.pct)})`).join(' · ')}`;
}

/**
 * 밤사이·마감 숫자 칸 하나(2026-12-25): 이름, 값 글자('48,731.16'·'1,453.80원'), 전일보다 %.
 * 값이 빈 글이면 값보다 등락이 뜻인 칸(한국 ETF: 달러 값은 읽는 사람에게 뜻이 없어 등락을 크게, 2026-12-26).
 * note는 눈에 띌 때만 서버가 계산한 작은 줄('1년 새 최고'·'평소 폭의 2.3배'·'사흘째 상승', quoteNote)
 */
export interface TapeQuote {
  name: string;
  value: string;
  pct: number;
  note?: string;
}

/** SK하이닉스 미국 주식예탁증서(2026-07 상장, SKHY) 칸 이름 */
export const HYNIX_US = 'SK하이닉스(미국)';

/**
 * 출근길 밤사이 숫자 칸과 기준 줄. AI가 쓰지 않고 숫자판 값을 그대로 옮긴다: 뉴욕 지수들(가장 늦은 마감일 것만, 받은 차례대로), SK하이닉스(미국)·한국 ETF·원/달러(날짜가 너무 지나지 않았으면).
 * 뉴욕 값이 없으면 null. 다우는 SK하이닉스(미국)를 못 받은 날에만 넣어 여섯 칸을 채운다(2026-12-29 '1안 다듬은 판': 국내 출발을 더 잘 말해 주는 값으로. 최근 110일 시작 방향이 다우와 같은 날 56%, SK하이닉스 65%)
 */
export function previewQuotes(
  us: readonly { name: string; q: Quote | null }[],
  hynix: Quote | null,
  ewy: Quote | null,
  fx: Quote | null,
  date: string,
): { quotes: TapeQuote[]; basis: string; day: string } | null {
  const latest = usLatest(us, date);
  if (!latest) return null;
  const fresh = (q: Quote | null): q is Quote => !!q && daysBetween(q.day, date) >= 0 && daysBetween(q.day, date) <= US_STALE_DAYS;
  const adr = hynix?.closed && hynix.day === latest.day ? hynix : null;
  const quotes: TapeQuote[] = latest.same.filter((x) => !adr || x.name !== '다우').map((x) => ({ name: x.name, value: comma(x.q.value, 2), pct: x.q.pct }));
  // 뉴욕에 상장된 둘은 달러 값 대신 등락을 크게(2026-12-26 점검: '126.69달러'는 읽는 사람에게 뜻이 없고, 국내 증시 출발을 가늠하는 건 등락이다)
  if (adr) quotes.push({ name: HYNIX_US, value: '', pct: adr.pct });
  if (fresh(ewy) && ewy.closed) quotes.push({ name: '한국 ETF', value: '', pct: ewy.pct });
  if (fresh(fx)) quotes.push({ name: '원/달러', value: `${comma(fx.value, 2)}원`, pct: fx.pct });
  return { quotes, basis: `뉴욕 ${dayText(latest.day)} 마감 기준`, day: latest.day };
}

/** 출근길 밤사이 숫자 칸(BriefingInsight.overnight) */
export interface OvernightBoard {
  title: string;
  quotes: TapeQuote[];
  basis: string;
}

/**
 * 출근길 밤사이 숫자 칸(2026-12-26 사용자 '모두 다 해', 점검 제안 1: 예상을 숨긴 동안에도 숫자는 보인다).
 * 뉴욕 마감이 바로 전날(현지)이면 '밤사이 미국 증시'(화~토 아침), 그보다 앞이면 국내 장이 열리는 아침에만 '지난 미국 장 마감'(월요일·연휴 뒤 첫 거래일).
 * 일요일·연휴 아침처럼 장도 안 열고 밤사이도 아니면 null
 */
export function overnightBoard(p: { quotes: TapeQuote[]; basis: string; day?: string } | null | undefined, date: string, marketOpen: boolean): OvernightBoard | null {
  if (!p?.quotes.length || !p.day) return null;
  const gap = daysBetween(p.day, date);
  if (gap === 1) return { title: '밤사이 미국 증시', quotes: p.quotes, basis: p.basis };
  return marketOpen && gap > 1 ? { title: '지난 미국 장 마감', quotes: p.quotes, basis: p.basis } : null;
}

/** 미국 상장 한국 ETF(EWY) 한 줄. 국내 장 출발을 가늠하는 숫자(장 전 시황이 'MSCI 한국 ETF'로 쓴다) */
export function ewyLine(q: Quote | null, date: string): string | null {
  if (!q || !q.closed || daysBetween(q.day, date) < 0 || daysBetween(q.day, date) > US_STALE_DAYS) return null;
  return `미국 상장 한국 ETF(MSCI 한국, EWY) ${comma(q.value, 2)}달러(${pctText(q.pct)}), 뉴욕 ${dayText(q.day)} 마감`;
}

/** 원/달러 한 줄: '원/달러 1,335.40원(−3.10원, −0.23%), 12월 24일 17:05 기준' */
export function fxLine(q: Quote | null, date: string): string | null {
  if (!q || daysBetween(q.day, date) < 0 || daysBetween(q.day, date) > US_STALE_DAYS) return null;
  const change = q.change == null ? '' : `${q.change > 0 ? '+' : q.change < 0 ? '−' : ''}${comma(Math.abs(q.change), 2)}원, `;
  return `원/달러 ${comma(q.value, 2)}원(${change}${pctText(q.pct)}), ${dayText(q.day)} ${q.time} 기준`;
}

/** 미 국채 10년 금리 한 줄: 변동은 bp(0.01%p) */
export function us10yLine(q: Quote | null, date: string): string | null {
  if (!q || daysBetween(q.day, date) < 0 || daysBetween(q.day, date) > US_STALE_DAYS) return null;
  const bp = q.change == null ? null : Math.round(q.change * 1000) / 10;
  return `미 국채 10년 금리 ${q.value.toFixed(3)}%${bp == null ? '' : `(전일보다 ${bp > 0 ? '+' : bp < 0 ? '−' : ''}${Math.abs(bp)}bp)`}, 현지 ${dayText(q.day)} ${q.time} 기준`;
}

/** 오늘 국내 지수 마감 한 줄. 오늘(date) 장이 끝난 값만 */
export function krCloseLine(name: string, q: Quote | null, date: string): string | null {
  if (!q || !q.closed || q.day !== date) return null;
  const change = q.change == null ? '' : `, ${q.change > 0 ? '+' : q.change < 0 ? '−' : ''}${comma(Math.abs(q.change), 2)}포인트`;
  return `${name} ${comma(q.value, 2)} 마감(${pctText(q.pct)}${change}), ${dayText(date)} 15:30 기준`;
}

export interface NaverTrend {
  bizdate?: string;
  personalValue?: string;
  foreignValue?: string;
  institutionalValue?: string;
}

/** 억 원 단위 수를 '1조 5,421억 원'·'3,987억 원'으로(만·억·조 뒤는 띄운다) */
const won = (s: string | undefined): string | null => {
  const n = num(s);
  if (!Number.isFinite(n)) return null;
  const abs = Math.abs(Math.round(n));
  const jo = Math.floor(abs / 10_000);
  const eok = abs % 10_000;
  const body = jo ? `${jo}조${eok ? ` ${comma(eok, 0)}억` : ''} 원` : `${comma(eok, 0)}억 원`;
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${body}`;
};

/**
 * 투자자별 순매수(억 원) 한 줄: '코스피 12월 24일 순매수(잠정): 외국인 −3,987억 원 · 기관 +15,421억 원 · 개인 −11,889억 원'.
 * onDay를 주면 그 거래일 값만(퇴근길은 오늘, 출근길은 전 거래일)
 */
export function flowLine(market: string, t: NaverTrend | null | undefined, onDay?: string): string | null {
  const b = /^(\d{4})(\d{2})(\d{2})$/.exec(t?.bizdate ?? '');
  if (!t || !b) return null;
  const day = `${b[1]}-${b[2]}-${b[3]}`;
  if (onDay && day !== onDay) return null;
  const parts = [
    ['외국인', won(t.foreignValue)],
    ['기관', won(t.institutionalValue)],
    ['개인', won(t.personalValue)],
  ].filter((x): x is [string, string] => !!x[1]);
  if (!parts.length) return null;
  return `${market} ${dayText(day)} 순매수(잠정): ${parts.map(([who, v]) => `${who} ${v}`).join(' · ')}`;
}

/** 투자자별 순매수 하루치(억 원, 코스피). 날마다 공통 이슈 분석에 남겨 며칠 이어진 방향을 센다(네이버는 하루치만 준다) */
export interface FlowDay {
  day: string;
  foreign: number;
  institution: number;
  personal: number;
}

export function parseTrend(t: NaverTrend | null | undefined): FlowDay | null {
  const b = /^(\d{4})(\d{2})(\d{2})$/.exec(t?.bizdate ?? '');
  if (!t || !b) return null;
  const foreign = num(t.foreignValue);
  const institution = num(t.institutionalValue);
  const personal = num(t.personalValue);
  if (![foreign, institution, personal].every(Number.isFinite)) return null;
  return { day: `${b[1]}-${b[2]}-${b[3]}`, foreign, institution, personal };
}

/**
 * 외국인 수급이 며칠 이어졌는지(2026-12-24 화인 에이전트 모닝 노트 규칙: 하루치 수급으로 판단을 바꾸지 않고 며칠 이어진 방향으로 본다,
 * 장 전·마감 시황의 '외국인 13거래일 연속 순매도'). days = 마지막 거래일까지의 거래일(오래된 것부터). 기록이 끊긴 날에서 멈춘다.
 * 반대 방향 날을 만나 끝이 확인된 연속(2일 이상)만 '연속'으로 쓰고, 최근 5거래일이 다 있으면 합계를 쓴다. 쓸 게 없으면 null
 */
export function flowStreakLine(market: string, history: readonly FlowDay[], days: readonly string[]): string | null {
  const byDay = new Map(history.map((h) => [h.day, h]));
  const last = days.at(-1);
  const streak = foreignStreak(history, days);
  if (!last || !streak) return null;
  const parts: string[] = [];
  if (streak.run >= 2) parts.push(`외국인 ${streak.run}거래일 연속 순${streak.sign > 0 ? '매수' : '매도'}`);
  const five = days.slice(-5).map((d) => byDay.get(d));
  if (five.length === 5 && five.every(Boolean)) {
    const sum = five.reduce((a, d) => a + d!.foreign, 0);
    parts.push(`최근 5거래일 외국인 합계 ${won(String(sum))}`);
  }
  return parts.length ? `${market} ${dayText(last)}까지 ${parts.join(', ')}` : null;
}

export interface NaverIndustry {
  name?: string;
  changeRate?: string;
  totalCount?: number;
  riseCount?: number;
  fallCount?: number;
}

/**
 * 마지막 거래일 외국인 순매수 방향(sign)과 그 방향이 이어진 거래일 수(run). 반대 방향 날을 만나 끝이 확인되지 않았으면 run은 1(모자란 기록으로 '연속'을 늘려 말하지 않게).
 * 마지막 날 기록이 없거나 0이면 null
 */
export function foreignStreak(history: readonly FlowDay[], days: readonly string[]): { sign: number; run: number } | null {
  const byDay = new Map(history.map((h) => [h.day, h]));
  const last = days.at(-1);
  const head = last ? byDay.get(last) : undefined;
  if (!last || !head || head.foreign === 0) return null;
  const sign = Math.sign(head.foreign);
  let run = 0;
  let bounded = false;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = byDay.get(days[i]!);
    if (!d) break;
    if (Math.sign(d.foreign) === sign) run++;
    else {
      bounded = true;
      break;
    }
  }
  return { sign, run: bounded ? run : 1 };
}

/** 업종으로 보기엔 종목이 너무 적거나 묶음이 아닌 것 */
const SECTOR_MIN = 10;

/**
 * 오늘 업종 등락 위·아래 셋(네이버 업종, 업종 안 종목 평균이라 대형주 한 종목의 움직임과 다를 수 있다). 마감 시황의 '주도 업종'.
 * 종목 10개 미만과 '기타'는 빼고, 업종 안 절반 넘는 종목이 같은 쪽으로 움직인 업종만(몇 종목이 튀어 평균만 오른 업종은 소음 — 12-24 창업투자 +6.69%는 86개 중 40개만 상승)
 */
export function sectorLine(groups: readonly NaverIndustry[] | null | undefined, n = 3): string | null {
  const list = (groups ?? [])
    .map((g) => ({ name: g.name ?? '', rate: num(g.changeRate), total: g.totalCount ?? 0, rise: g.riseCount ?? 0, fall: g.fallCount ?? 0 }))
    .filter((g) => g.name && g.name !== '기타' && g.total >= SECTOR_MIN && Number.isFinite(g.rate));
  if (list.length < n * 2) return null;
  const sorted = [...list].sort((a, b) => b.rate - a.rate);
  const up = sorted.filter((g) => g.rate > 0 && g.rise * 2 > g.total).slice(0, n);
  const down = [...sorted].reverse().filter((g) => g.rate < 0 && g.fall * 2 > g.total).slice(0, n);
  const show = (g: (typeof list)[number]) => `${g.name.replaceAll(',', '·')} ${pctText(g.rate)}(${g.total}종목 중 ${g.rate > 0 ? `${g.rise}개 상승` : `${g.fall}개 하락`})`;
  if (!up.length && !down.length) return null;
  return `업종 평균 등락(네이버 업종, 업종 안 종목 평균): ${[up.length ? `오른 업종 ${up.map(show).join(' · ')}` : '', down.length ? `내린 업종 ${down.map(show).join(' · ')}` : ''].filter(Boolean).join(' / ')}`;
}

// ── 퇴근길 '오늘 장 마감' 세 칸(2026-12-25 사용자 '모두 다 해', 보고서 제안 2) ──
// 누가 팔았나(외국인·기관·개인 순매수 금액, 외국인 며칠째) · 무엇이 팔게 했나(AI, 가장 많이 꼽힌 이유 하나) · 어디가 아팠나(업종). 한국 마감 기사의 표준 차례다.
// 누가·어디가는 서버가 네이버 증권 숫자로 채우고 무엇이만 AI가 쓴다(lib/server/briefing-insight.ts closeOf, 화면 components/today/MarketClose.tsx)

/** 네이버 일별 시세 한 줄(m.stock.naver.com/api/index/KOSPI/price) */
export interface NaverDaily {
  localTradedAt?: string;
  openPrice?: string;
  closePrice?: string;
}

/** 일별 시세 → 시초가·종가(못 읽은 줄은 뺀다) */
export function parseDaily(rows: readonly NaverDaily[] | null | undefined): { day: string; open: number; close: number }[] {
  return (rows ?? [])
    .map((r) => ({ day: /^\d{4}-\d{2}-\d{2}/.exec(r.localTradedAt ?? '')?.[0] ?? '', open: num(r.openPrice), close: num(r.closePrice) }))
    .filter((b) => b.day && Number.isFinite(b.open) && Number.isFinite(b.close) && b.open > 0 && b.close > 0);
}

/** 서버가 채우는 마감 칸: 숫자(코스피·코스닥·원/달러), 누가, 어디가, 기준 줄 */
export interface CloseBoard {
  quotes: TapeQuote[];
  basis: string;
  /** '외국인 −3,987억 원(3거래일 연속 순매도) · 기관 +1조 5,421억 원 · 개인 −1조 1,889억 원' */
  who: string;
  /** '반도체 −2.10% · 2차전지 −1.85%' (내린 날은 내린 업종, 오른 날은 오른 업종, 보합이면 하나씩) */
  where: string;
}

/** 억 원 수 → '+1조 5,421억 원' */
export const wonText = (n: number) => won(String(n)) ?? '';

/**
 * 오늘 마감 칸. 코스피가 오늘 마감 값이 아니면 null(장중이나 쉬는 날엔 그리지 않는다). 수급·업종을 못 받으면 그 칸만 빈 글
 */
export function closeBoard(
  input: { kospi: Quote | null; kosdaq: Quote | null; fx: Quote | null; flow: FlowDay | null; streak: { sign: number; run: number } | null; sectors: readonly NaverIndustry[] | null },
  date: string,
): CloseBoard | null {
  const { kospi, kosdaq, fx, flow, streak, sectors } = input;
  if (!kospi?.closed || kospi.day !== date) return null;
  const quotes: TapeQuote[] = [{ name: '코스피', value: comma(kospi.value, 2), pct: kospi.pct }];
  if (kosdaq?.closed && kosdaq.day === date) quotes.push({ name: '코스닥', value: comma(kosdaq.value, 2), pct: kosdaq.pct });
  if (fx && fx.day === date) quotes.push({ name: '원/달러', value: `${comma(fx.value, 2)}원`, pct: fx.pct });
  let who = '';
  if (flow?.day === date) {
    const foreignNote = streak && streak.run >= 2 ? `(${streak.run}거래일 연속 순${streak.sign > 0 ? '매수' : '매도'})` : '';
    who = [`외국인 ${wonText(flow.foreign)}${foreignNote}`, `기관 ${wonText(flow.institution)}`, `개인 ${wonText(flow.personal)}`].join(' · ');
  }
  return { quotes, basis: `${dayText(date)} 15:30 마감 기준`, who, where: sectorWhere(sectors, kospi.pct) };
}

/**
 * 앵커 원고에 넘기는 '누가'·'업종'(2026-12-29, core/briefing-script close.who·where). 화면 칸과 같은 값인데 귀로 읽기 쉽게 부호를 말로 바꾼다:
 * '개인 −2조 1,623억 원' → '개인 2조 1,623억 원 순매도(2조 원 넘게)', '자동차 −4.72%' → '자동차 4.72% 하락'
 */
export function spokenClose(board: Pick<CloseBoard, 'who' | 'where'>): { who?: string; where?: string } {
  const parts = (t: string) => t.split(' · ').filter(Boolean);
  const who = parts(board.who).flatMap((p) => {
    const m = /^(\S+) ([+−])((?:(\d+)조\s?)?[\d,]*억? ?원)(?:\((\d+거래일 연속) 순매[수도]\))?$/.exec(p);
    return m ? [`${m[1]} ${m[3]} ${m[2] === '+' ? '순매수' : '순매도'}${m[4] ? `(${m[4]}조 원 넘게)` : ''}${m[5] ? `, ${m[5]}` : ''}`] : [];
  });
  const where = parts(board.where).flatMap((p) => {
    const m = /^(.+) ([+−])([\d.]+%)$/.exec(p);
    return m ? [`${m[1]} ${m[3]} ${m[2] === '+' ? '상승' : '하락'}`] : [];
  });
  return { ...(who.length ? { who: who.join(' / ') } : {}), ...(where.length ? { where: where.join(' / ') } : {}) };
}

/** 어디가: 지수 방향과 같은 쪽으로 움직인 업종 둘(업종 안 절반 넘는 종목이 같은 쪽). 보합(±0.3% 안)이면 오른 것·내린 것 하나씩 */
function sectorWhere(groups: readonly NaverIndustry[] | null | undefined, indexPct: number): string {
  const list = (groups ?? [])
    .map((g) => ({ name: (g.name ?? '').replaceAll(',', '·'), rate: num(g.changeRate), total: g.totalCount ?? 0, rise: g.riseCount ?? 0, fall: g.fallCount ?? 0 }))
    .filter((g) => g.name && g.name !== '기타' && g.total >= SECTOR_MIN && Number.isFinite(g.rate));
  const up = [...list].sort((a, b) => b.rate - a.rate).filter((g) => g.rate > 0 && g.rise * 2 > g.total);
  const down = [...list].sort((a, b) => a.rate - b.rate).filter((g) => g.rate < 0 && g.fall * 2 > g.total);
  const show = (g: (typeof list)[number]) => `${g.name} ${pctText(g.rate)}`;
  const pick = indexPct <= -0.3 ? down.slice(0, 2) : indexPct >= 0.3 ? up.slice(0, 2) : [...up.slice(0, 1), ...down.slice(0, 1)];
  return pick.map(show).join(' · ');
}

// ── 칸 아래 작은 줄(2026-12-26 사용자 '모두 다 해. 넣으면 좋을 데이터도 넣어', 보고서 '넣으면 좋을 데이터' 2·3) ──
// 숫자 칸이 '+1.14%'만으로는 큰지 작은지 모른다. 일별 종가 1년치로 서버가 계산해 눈에 띌 때만 한 줄: 1년 새 최고·최저 > 평소 하루 폭의 N배 > 사흘째 넘게 같은 쪽.
// AI에게도 같은 계산(그리고 1년 최고치에서 얼마나 내려와 있는지)을 데이터 줄로 준다(recordLine). AI가 지어내는 숫자가 아니다

/** 일별 종가 하나 */
export interface DailyClose {
  day: string;
  close: number;
}

/** 네이버 일별 시세(지수·종목·환율 모두 localTradedAt·closePrice) → 날짜·종가, 오래된 것부터. 같은 날이 겹치면 하나만 */
export function parseCloses(rows: readonly { localTradedAt?: string; closePrice?: string }[] | null | undefined): DailyClose[] {
  const byDay = new Map<string, number>();
  for (const r of rows ?? []) {
    const day = /^\d{4}-\d{2}-\d{2}/.exec(r.localTradedAt ?? '')?.[0];
    const close = num(r.closePrice);
    if (day && Number.isFinite(close) && close > 0 && !byDay.has(day)) byDay.set(day, close);
  }
  return [...byDay].map(([day, close]) => ({ day, close })).sort((a, b) => (a.day < b.day ? -1 : 1));
}

/** 평소 폭을 재는 거래일 수 */
const USUAL_DAYS = 20;
/** '1년 새'라고 말하려면 이만큼 지난 날까지 기록이 있어야 한다(받기가 몇 쪽 실패하면 말하지 않는다) */
const YEAR_COVER_DAYS = 330;

export interface QuoteStats {
  /** 마지막 날 등락 방향과 그 방향이 이어진 거래일 수(보합이면 0) */
  sign: number;
  run: number;
  /** 마지막 날 등락 폭이 앞선 20거래일 평균 폭의 몇 배인지(기록이 모자라면 null) */
  ratio: number | null;
  /** 마지막 날 등락(%) */
  pct: number;
  /** 1년 새 최고·최저인지와 1년 최고치(기록이 1년이 안 되면 null) */
  high: DailyClose | null;
  isHigh: boolean;
  isLow: boolean;
  /** 1년 최고치보다 몇 %(내려와 있으면 음수) */
  fromHigh: number | null;
}

/** 지난 일별 종가에 오늘 값(q)을 이어 붙여 계산한다(기록 끝이 오늘보다 앞서거나 오늘이 이미 있어도 같게). 기록이 모자라면 null */
export function quoteStats(history: readonly DailyClose[], q: { day: string; value: number }): QuoteStats | null {
  const past = history.filter((d) => d.day < q.day);
  // 최근 쪽을 못 받았으면(마지막 기록이 일주일 넘게 앞서면) 오늘 등락이 몇 달 치 차이가 되니 계산하지 않는다
  if (past.length < 2 || daysBetween(past.at(-1)!.day, q.day) > 7) return null;
  const series = [...past, { day: q.day, close: q.value }];
  const pcts = series.slice(1).map((d, k) => (d.close / series[k]!.close - 1) * 100);
  const pct = pcts.at(-1)!;
  const sign = Math.sign(Math.round(pct * 100));
  let run = 0;
  if (sign) for (let i = pcts.length - 1; i >= 0 && Math.sign(Math.round(pcts[i]! * 100)) === sign; i--) run++;
  const usual = pcts.slice(-1 - USUAL_DAYS, -1);
  const mean = usual.length === USUAL_DAYS ? usual.reduce((a, x) => a + Math.abs(x), 0) / USUAL_DAYS : 0;
  const ratio = mean > 0 ? Math.abs(pct) / mean : null;
  const from = new Date(Date.parse(`${q.day}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const year = series.filter((d) => d.day >= from);
  // 가운데 쪽을 못 받아 빈 달이 있어도 '1년 새 최고'라 하지 않게 날 수도 본다(1년은 거래일 약 250일)
  const covered = daysBetween(series[0]!.day, q.day) >= YEAR_COVER_DAYS && year.length >= 200;
  if (!covered) return { sign, run, ratio, pct, high: null, isHigh: false, isLow: false, fromHigh: null };
  const before = year.slice(0, -1);
  const high = year.reduce((a, d) => (d.close > a.close ? d : a), year[0]!);
  return {
    sign,
    run,
    ratio,
    pct,
    high,
    isHigh: before.every((d) => q.value > d.close),
    isLow: before.every((d) => q.value < d.close),
    fromHigh: (q.value / high.close - 1) * 100,
  };
}

/** 평소의 몇 배부터 말하나, 그리고 그때도 이만큼은 움직여야(조용한 날의 0.3%가 '평소의 2배'로 튀지 않게): 지수 1%, 환율 0.4% */
const RATIO_MIN = 2;
const MOVE_MIN = { index: 1, fx: 0.4 } as const;

const RUN_WORD = ['', '', '이틀째', '사흘째', '나흘째', '닷새째'];
/** '사흘째 상승'·'6거래일 연속 하락' */
const runText = (run: number, sign: number) => `${RUN_WORD[run] ?? `${run}거래일 연속`} ${sign > 0 ? '상승' : '하락'}`;
const ratioText = (r: number) => `평소 폭의 ${(Math.round(r * 10) / 10).toFixed(1)}배`;

/** 칸 아래 작은 줄 하나: 1년 새 최고·최저 > 평소 폭의 N배 > 사흘째 넘게 같은 쪽. 눈에 띌 것이 없으면 undefined */
export function quoteNote(s: QuoteStats | null, kind: 'index' | 'fx' = 'index'): string | undefined {
  if (!s) return undefined;
  if (s.isHigh) return '1년 새 최고';
  if (s.isLow) return '1년 새 최저';
  if (s.ratio != null && s.ratio >= RATIO_MIN && Math.abs(s.pct) >= MOVE_MIN[kind]) return ratioText(s.ratio);
  if (s.run >= 3) return runText(s.run, s.sign);
  return undefined;
}

/** 1년 최고치에서 이만큼 넘게 내려와 있으면 AI 데이터 줄에 적는다(조정 −10%·약세장 −20%를 가늠하게) */
const FROM_HIGH_MIN = 5;

/**
 * AI에게 줄 기록 한 줄: '기록·흐름(일별 종가로 서버 계산): 나스닥 사흘째 상승, 1년 새 최고 · 필라델피아 반도체 평소 하루 폭의 2.3배, 1년 최고치(12월 10일)보다 −6.2%'.
 * 칸 아래 줄과 같은 기준에 1년 최고치에서 내려온 폭을 더한다. 쓸 게 없으면 null
 */
export function recordLine(stats: readonly { name: string; s: QuoteStats | null; kind?: 'index' | 'fx' }[]): string | null {
  const parts = stats
    .map(({ name, s, kind = 'index' }) => {
      if (!s) return '';
      const facts = [
        s.isHigh ? '1년 새 최고' : s.isLow ? '1년 새 최저' : '',
        s.ratio != null && s.ratio >= RATIO_MIN && Math.abs(s.pct) >= MOVE_MIN[kind] ? ratioText(s.ratio).replace('평소 폭', '평소 하루 폭') : '',
        s.run >= 3 ? runText(s.run, s.sign) : '',
        !s.isHigh && s.high && s.fromHigh != null && s.fromHigh <= -FROM_HIGH_MIN ? `1년 최고치(${dayText(s.high.day)})보다 −${Math.abs(s.fromHigh).toFixed(1)}%` : '',
      ].filter(Boolean);
      return facts.length ? `${name} ${facts.join(', ')}` : '';
    })
    .filter(Boolean);
  return parts.length ? `기록·흐름(일별 종가로 서버 계산): ${parts.join(' · ')}` : null;
}

/** 칸마다 작은 줄을 붙인다(이름으로 찾는다) */
export function withNotes(quotes: readonly TapeQuote[], notes: ReadonlyMap<string, string | undefined>): TapeQuote[] {
  return quotes.map((q) => {
    const note = notes.get(q.name);
    return note ? { ...q, note } : q;
  });
}

/** 앵커 원고에 넘기는 '국내 증시 앞 숫자'에 쓰는 칸(미국 3대 지수는 뉴욕 마감 이슈가 이미 말한다) */
const BOARD_NAMES = new Set(['필라델피아 반도체', '한국 ETF', '원/달러']);
/** 오늘 국내 증시를 앞두고 볼 것부터 말하는 원고는 뉴욕과 견주는 문단이 따로 있어, 큰 제목이 뉴욕 이야기가 아닌 날에도 나스닥을 말할 수 있어야 한다(2026-12-29) */
const TODAY_BOARD_NAMES = new Set(['나스닥', ...BOARD_NAMES]);

/**
 * 출근길 앵커 원고의 국내 증시 앞 숫자(core/briefing-script BriefingScriptInput.board, 2026-12-26): 화면에 보이는 밤사이 숫자 칸과 전 거래일 코스피 외국인·기관 수급.
 * 둘 다 이슈 분석에 저장된 값이라 화면과 원고가 같은 숫자를 말한다. 이름 붙은 칸이 없으면 빈 배열.
 * today면 나스닥도, prev(전 거래일 코스피 등락)가 있으면 '한국 ETF가 어제 코스피보다 덜 내렸다'처럼 견줄 수 있게 그 줄도 넣는다
 */
export function scriptBoard(board: OvernightBoard | null | undefined, flow: FlowDay | null | undefined, opts: { today?: boolean; prev?: { day: string; pct: number } | null } = {}): string[] {
  const names = opts.today ? TODAY_BOARD_NAMES : BOARD_NAMES;
  const quotes = (board?.quotes ?? []).filter((q) => names.has(q.name));
  if (!board || !quotes.length) return [];
  const lines = quotes.map((q) => `${q.name === '한국 ETF' ? '미국에 상장된 한국 증시 ETF' : q.name}${q.value ? ` ${q.value}` : ''}(${pctText(q.pct)})${q.note ? `, ${q.note}` : ''}, ${board.basis}`);
  const side = (name: string, n: number) => `${name} ${n < 0 ? '순매도' : '순매수'} ${wonText(Math.abs(n)).replace(/^\+/, '')}`;
  if (opts.prev) lines.push(`전 거래일(${dayText(opts.prev.day)}) 코스피 ${pctText(opts.prev.pct)}`);
  if (flow) lines.push(`전 거래일(${dayText(flow.day)}) 코스피 ${side('외국인', flow.foreign)}, ${side('기관', flow.institution)}`);
  return lines;
}

/** 공공데이터포털 지수시세정보(금융위원회) 한 줄. 숫자가 글로 오고 1보다 작으면 '.97'처럼 앞 0이 없다 */
export interface OfficialIndexRow {
  basDt?: string;
  idxNm?: string;
  clpr?: string;
}

/** 공식 지수 일별 종가를 오래된 날부터. 이름이 다르거나 값이 이상한 줄은 뺀다 */
export function parseOfficialCloses(json: unknown, name: string): DailyClose[] {
  const item = (json as { response?: { body?: { items?: { item?: unknown } } } } | null)?.response?.body?.items?.item;
  const rows = (Array.isArray(item) ? item : item ? [item] : []) as OfficialIndexRow[];
  return rows
    .filter((r) => r.idxNm === name && /^\d{8}$/.test(r.basDt ?? "") && Number(r.clpr) > 0)
    .map((r) => ({ day: r.basDt!.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3"), close: Number(r.clpr) }))
    .sort((a, b) => a.day.localeCompare(b.day));
}
