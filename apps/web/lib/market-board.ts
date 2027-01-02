import type { DailyClose, Quote } from "./market-tape";
import { pctText } from "./market-tape";
import { unknownNumber } from "./insight-rules";
import type { MarketDetail, MarketReview } from "./market-review";

// 증시 화면(2026-12-26 사용자 시안 '1안으로 하자')의 순수 함수: 시장 목록, 까닭 한 줄 거르기, 크게 움직인 날 고르기, 그래프 자리 계산.
// 숫자는 네이버 증권 값(lib/server/market-tape.ts), 까닭은 하루 두 번 기사 제목에서 AI가 고른 한 줄(lib/server/market-notes.ts, 표 market_notes).
// 앞날 이야기(예상·전망)는 싣지 않는다. 오늘 까닭은 모두에게, 지난 날 까닭은 Premium에게만(사용자 '2번은 추천대로 해')

export const MARKET_KEYS = ["kospi", "kosdaq", "usdkrw", "nasdaq", "sp500", "dow", "sox", "us10y", "wti"] as const;
export type MarketKey = (typeof MARKET_KEYS)[number];
export const isMarketKey = (s: string): s is MarketKey => (MARKET_KEYS as readonly string[]).includes(s);

export const MARKET_NAME: Record<MarketKey, string> = {
  kospi: "코스피",
  kosdaq: "코스닥",
  usdkrw: "원/달러",
  nasdaq: "나스닥",
  sp500: "S&P500",
  dow: "다우",
  sox: "필라델피아 반도체",
  us10y: "미국 10년 금리",
  wti: "국제유가 WTI",
};

export const US_INDEXES = ["nasdaq", "sp500", "dow", "sox"] as const satisfies readonly MarketKey[];
export const OTHERS = ["usdkrw", "us10y", "wti"] as const satisfies readonly MarketKey[];
/** 언제 까닭을 적나: 퇴근길(국내 장 마감 뒤)과 출근길(뉴욕 마감 뒤) */
export const NOTE_KEYS = { pm: ["kospi", "kosdaq", "usdkrw"], am: ["nasdaq", "sp500", "dow", "sox", "us10y", "wti"] } as const satisfies Record<"am" | "pm", readonly MarketKey[]>;
const INDEXES: ReadonlySet<MarketKey> = new Set(["kospi", "kosdaq", ...US_INDEXES]);
export const isIndex = (k: MarketKey) => INDEXES.has(k);

/**
 * 지금 적을 장: 아침 7시~정오엔 어젯밤 뉴욕, 오후 5시부터 오늘 국내.
 * 2027-01-02 전엔 17시 5분 뒤라 17:00 정각 틱을 건너뛰고, 17:10 틱은 브리핑을 만드느라 시간이 모자라 늘 17:30에야 적었다.
 * 퇴근길 알림을 연 37번 중 14번이 17:30 전이라 '코스피, 왜 그랬는지 분석 보기'가 빈손으로 열릴 뻔했다
 */
export function noteSlot(now: Date): keyof typeof NOTE_KEYS | null {
  const h = (now.getUTCHours() + 9) % 24;
  return h >= 17 ? 'pm' : h >= 7 && h < 12 ? 'am' : null;
}

/** 까닭을 뒷받침하는 기사(원문 주소) */
export interface NoteSource {
  id: number;
  title: string;
  url: string;
  outlet: string;
  at: string;
}

/** 같은 기사인지 보는 제목: '(종합)'·'[마감시황]' 같은 꼬리표와 기호를 뺀다 */
export const titleKey = (t: string) => t.replace(/\[[^\]]*\]|\([^)]*종합[^)]*\)/g, "").replace(/[^가-힣a-z0-9]/gi, "");

/** 하루 한 시장의 까닭(표 market_notes 한 줄) */
export interface MarketNote {
  day: string;
  key: MarketKey;
  value: number;
  pct: number;
  change: number | null;
  /** '무역휴전 연장에 이틀째 상승'. 기사에서 까닭을 못 찾았으면 빈 글 */
  why: string;
  /** 그래프에 붙일 짧은 이름('수출통제법'). 없으면 빈 글 */
  tag: string;
  sources: NoteSource[];
  /** 기사 본문으로 쓴 분석. 재검토를 못 했거나 쓸 것이 없으면 null */
  detail?: MarketDetail | null;
  review?: MarketReview | null;
}

const comma = (n: number, digits: number) => n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 화면에 쓰는 값: '5,246.43'·'1,340.2원'·'5.03%'·'80.93달러' */
export function valueText(key: MarketKey, value: number): string {
  if (key === "usdkrw") return `${comma(value, 1)}원`;
  if (key === "us10y") return `${value.toFixed(2)}%`;
  if (key === "wti") return `${comma(value, 2)}달러`;
  return comma(value, 2);
}

const signed = (n: number, digits: number, unit: string) => {
  const abs = Math.abs(n).toFixed(digits);
  return Number(abs) === 0 ? "" : `${n > 0 ? "+" : "−"}${abs}${unit}`;
};

/** 전일보다: 지수·유가는 %, 환율은 원, 금리는 %p. 모르거나 움직이지 않았으면 빈 글 */
export function moveText(key: MarketKey, q: Pick<Quote, "pct" | "change">): string {
  if (key === "usdkrw") return q.change == null ? "" : signed(q.change, 1, "원");
  if (key === "us10y") return q.change == null ? "" : signed(q.change, 2, "%p");
  if (q.change == null && !q.pct) return "";
  return pctText(q.pct);
}

/** 오름 1 · 내림 −1 · 그대로 0 */
export const signOf = (q: Pick<Quote, "pct" | "change">) => Math.sign(q.pct || q.change || 0);

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
/** '12/24 목' */
export const slashDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))} ${WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]}`;
/** '12/24 목 마감' · '12/28 월 10:20 장중'. 환율·금리·유가는 장이 따로 없어 시각만 */
export function whenText(key: MarketKey, q: Pick<Quote, "day" | "time" | "closed">): string {
  if (isIndex(key)) return q.closed ? `${slashDay(q.day)} 마감` : `${slashDay(q.day)} ${q.time} 장중`;
  return `${slashDay(q.day)} ${q.time}`.trim();
}

/** 글 속 숫자 앞에서 어느 시장 이야기인지 찾는 이름 */
const SAID_AS: readonly [MarketKey | "other", RegExp][] = [
  ["us10y", /국채|10년물|금리/g],
  ["wti", /유가|WTI|원유/gi],
  ["other", /나스닥|S&P\s?500|다우|반도체지수|코스피|코스닥|환율|원\/달러|달러\s?(?:인덱스|지수)|브렌트|금값|비트코인/gi],
];
/** 글의 at 자리 숫자가 어느 시장의 것인지: 같은 문장에서 바로 앞에 나온 시장 이름. 없으면 null */
function saidOf(text: string, at: number): MarketKey | "other" | null {
  const back = text.slice(0, at).split(/[.!?]\s|\n/).at(-1)!.slice(-48);
  let best: { key: MarketKey | "other"; at: number } | null = null;
  for (const [key, re] of SAID_AS) for (const m of back.matchAll(re)) if (!best || m.index > best.at) best = { key, at: m.index };
  return best?.key ?? null;
}

/** 밤사이 값의 최종 마감: prev는 그 앞 거래일 마감(모르면 null) */
export interface FinalClose {
  key: MarketKey;
  value: number;
  prev: number | null;
}

/**
 * 아침에 적은 미국 10년물·유가를 최종 마감 값으로 맞춘다(2027-01-02). 아침 7시의 값은 아직 움직이던 값이라 나흘 중 이틀은 금리의 방향까지 반대로 남았고,
 * 유가는 같은 화면의 분석 글(기사 정산가 76.36달러)과 달랐다(77.07달러). 바뀐 줄만 돌려준다.
 * 방향이 달라지면 까닭과 분석을 지우고(다른 쪽을 설명한 글이다), 같으면 글 속의 옛 숫자를 새 숫자로 바꾼다. rows는 같은 날 것.
 * 우연히 같은 다른 시장의 숫자(나스닥도 유가도 1.10%)는 건드리지 않게, 바로 앞에 나온 시장 이름이 그 시장일 때만 바꾼다(이름이 없으면 그 시장의 글일 때만)
 */
export function settleNotes(rows: readonly MarketNote[], finals: readonly FinalClose[]): MarketNote[] {
  const moved = finals.flatMap((f) => {
    const old = rows.find((r) => r.key === f.key);
    if (!old) return [];
    const change = f.prev ? f.value - f.prev : old.change == null ? null : old.change + (f.value - old.value);
    const pct = change == null ? 0 : Math.round((change / (f.value - change)) * 10_000) / 100;
    const now = { ...old, value: f.value, change, pct };
    return valueText(f.key, old.value) === valueText(f.key, now.value) && moveText(f.key, old) === moveText(f.key, now) ? [] : [{ old, now }];
  });
  if (!moved.length) return [];
  const way = (n: MarketNote) => (/^[+−]/.exec(moveText(n.key, n))?.[0] ?? "");
  const swaps = moved.flatMap(({ old, now }): { key: MarketKey; re: RegExp; to: string }[] => {
    const at = (n: number, digits: number, unit = "") => new RegExp(`(?<![\\d.])${Math.abs(n).toFixed(digits).replace(".", "\\.")}(?!\\d)${unit}`, "g");
    const rate = old.key === "us10y";
    const moves = old.change == null || now.change == null ? [] : rate ? [{ re: at(old.change, 2, "(?=\\s?%(?:p|포인트))"), to: Math.abs(now.change).toFixed(2) }] : [{ re: at(old.pct, 2, "(?=%)"), to: Math.abs(now.pct).toFixed(2) }];
    return [{ re: at(old.value, 2), to: now.value.toFixed(2) }, ...moves].map((x) => ({ key: old.key, ...x }));
  });
  return rows.flatMap((r) => {
    const retell = (t: string) => swaps.reduce((s, { key, re, to }) => s.replace(re, (m: string, at: number, whole: string) => ((saidOf(whole, at) ?? r.key) === key ? to : m)), t);
    const mine = moved.find((m) => m.now.key === r.key);
    const base = mine ? mine.now : r;
    const turned = !!mine && !!r.why && way(mine.old) !== way(mine.now);
    const next: MarketNote = turned
      ? { ...base, why: "", tag: "", sources: [], detail: null }
      : {
          ...base,
          why: retell(base.why),
          detail: base.detail ? { ...base.detail, lead: retell(base.detail.lead), counter: retell(base.detail.counter), points: base.detail.points.map((p) => ({ ...p, title: retell(p.title), text: retell(p.text) })) } : (base.detail ?? null),
        };
    return mine || JSON.stringify([next.why, next.detail]) !== JSON.stringify([r.why, r.detail ?? null]) ? [next] : [];
  });
}

const RUN = ["", "", "이틀째", "사흘째", "나흘째", "닷새째"];
/** 마지막 날까지 같은 쪽으로 이어진 날을 글로('이틀째'). 하루뿐이면 빈 글 */
export function streakText(closes: readonly DailyClose[], day: string): string {
  const s = closes.filter((c) => c.day <= day);
  if (s.at(-1)?.day !== day) return "";
  let run = 0;
  let sign = 0;
  for (let i = s.length - 1; i > 0; i--) {
    const d = Math.sign(Math.round((s[i]!.close / s[i - 1]!.close - 1) * 10_000));
    if (!d || (sign && d !== sign)) break;
    sign = d;
    run++;
  }
  return run < 2 ? "" : (RUN[run] ?? `${run}거래일째`);
}

const UP = /(상승|반등|강세|급등|껑충|탈환|오름|올라)/;
const DOWN = /(하락|약세|급락|후퇴|내림|내려|밀려)/;
const FORECAST = /(전망|예상된|예상돼|할 듯|가능성|기대된다|오를 것|내릴 것|매수하|매도하|사세요|추천)/;
const STREAK = /(이틀째|사흘째|나흘째|닷새째|엿새째|\d+거래일(?:째| 연속)|(?:이틀|사흘|나흘|닷새) 연속|\d+일(?:째| 연속))/;
const POLITE = /(요|니다|다)[.]?$/;

export const WHY_MAX = 26;
export const TAG_MAX = 8;

/**
 * AI가 쓴 까닭 한 줄 거르기. 하나라도 어긋나면 빈 글(까닭 없이 숫자만 보인다):
 * 길이, 앞날·권유, 실제 등락과 다른 방향(sign이 null이면 등락을 몰라 보지 않는다), 연속 일수가 실제와 다름, 근거 제목·숫자에 없는 숫자
 */
export function cleanWhy(raw: unknown, sign: number | null, streak: string, source: string): string {
  const t = String(raw ?? "")
    .replace(/\s+/g, " ")
    .replace(/[.。]$/, "")
    .replace(/(\d(?:조|억)) ?(순매|매수|매도)/g, "$1 원 $2")
    .trim();
  if (t.length < 5 || t.length > WHY_MAX || FORECAST.test(t) || POLITE.test(t)) return "";
  // '상승분 반납'처럼 둘 다 있으면 마지막 말이 방향이다
  const last = [...t.matchAll(new RegExp(`${UP.source}|${DOWN.source}`, "g"))].at(-1)?.[0] ?? "";
  if (sign != null && ((sign <= 0 && UP.test(last)) || (sign >= 0 && DOWN.test(last)))) return "";
  const run = STREAK.exec(t)?.[0];
  if (run && run !== streak) return "";
  if (unknownNumber(t.replace(STREAK, ""), source)) return "";
  return t;
}

/** 그래프 이름표: 짧은 명사, 근거 글에 있는 낱말만 */
export function cleanTag(raw: unknown, source: string): string {
  const t = String(raw ?? "").trim();
  const flat = source.replace(/\s/g, "");
  return t.length >= 2 && t.length <= TAG_MAX && flat.includes(t.replace(/\s/g, "")) ? t : "";
}

export interface BigDay {
  day: string;
  pct: number;
  why: string;
  tag: string;
}

/** 이보다 작게 움직인 날은 '크게 움직인 날'이 아니다(환율·금리는 폭이 작다) */
const BIG_MIN = 1;

/** 크게 움직인 날: 까닭이 남아 있는 날 가운데 등락이 큰 순으로 n개를 골라 최근부터 */
export function bigDays(notes: readonly MarketNote[], key: MarketKey, n = 4): BigDay[] {
  // 금리의 등락률(%)은 금리 수준의 비율이라 읽는 사람을 헷갈리게 한다
  if (key === "us10y") return [];
  const min = isIndex(key) ? BIG_MIN : key === "usdkrw" ? 0.7 : 2;
  return notes
    .filter((x) => x.key === key && x.why && Math.abs(x.pct) >= min)
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, n)
    .sort((a, b) => b.day.localeCompare(a.day))
    .map((x) => ({ day: x.day, pct: x.pct, why: x.why, tag: x.tag }));
}

/** 그 시장에 마지막으로 적힌 까닭(장중이면 지난 마감 것) */
export const latestNote = (notes: readonly MarketNote[], key: MarketKey, day: string): MarketNote | null =>
  notes.filter((x) => x.key === key && x.why && x.day <= day).sort((a, b) => b.day.localeCompare(a.day))[0] ?? null;

/** 분석 제목: '12/24 목, 왜 올랐나'. 등락을 모르면 '왜 움직였나' */
export const whyTitle = (day: string, sign: number) => `${slashDay(day)}, 왜 ${sign > 0 ? "올랐나" : sign < 0 ? "내렸나" : "움직였나"}`;

/** 지금 값에 붙여도 되는 까닭: 지수는 마감한 그날 것만, 환율·금리·유가는 사흘 안이고 방향이 같을 때만 */
export function noteFor(notes: readonly MarketNote[], key: MarketKey, q: Quote): MarketNote | null {
  const n = notes.filter((x) => x.key === key && x.day <= q.day).sort((a, b) => b.day.localeCompare(a.day))[0];
  if (!n) return null;
  if (isIndex(key)) return q.closed && n.day === q.day ? n : null;
  const gap = (Date.parse(q.day) - Date.parse(n.day)) / 86_400_000;
  const s = signOf(q);
  return gap <= 3 && (!s || !signOf(n) || s === signOf(n)) ? n : null;
}

/** 큰 제목: '코스피, 무역휴전 연장에 이틀째 상승'. 까닭이 없으면 숫자로 */
export function headText(key: MarketKey, q: Quote, why: string): string {
  const name = MARKET_NAME[key];
  if (why) return `${name}, ${why}`;
  const pct = Math.abs(Math.round(q.pct * 100) / 100).toFixed(2);
  const s = signOf(q);
  const move = s ? `${pct}% ${s > 0 ? "상승" : "하락"}` : "보합";
  return q.closed ? `${name}, ${move} 마감` : `${name}, 장중 ${move}`;
}

/** 여러 지수가 같은 까닭이면 제목 아래 한 번만 쓰고 줄에서는 뺀다(같은 말이 세 번 되풀이되지 않게) */
export function sharedWhy<T extends { why: string }>(rows: readonly T[]): { shared: string; rows: T[] } {
  const count = new Map<string, number>();
  for (const r of rows) if (r.why) count.set(r.why, (count.get(r.why) ?? 0) + 1);
  const [shared, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  return n < 2 ? { shared: "", rows: [...rows] } : { shared, rows: rows.map((r) => (r.why === shared ? { ...r, why: "" } : r)) };
}

export interface ChartMark {
  x: number;
  y: number;
  up: boolean;
  text: string;
  tx: number;
  ty: number;
  /** 이름표가 멀면 잇는 선의 끝 */
  line: number | null;
}
export interface ChartGeo {
  w: number;
  h: number;
  points: string;
  ticks: { y: number; text: string }[];
  days: { x: number; text: string; anchor: "start" | "middle" | "end" }[];
  marks: ChartMark[];
  end: { x: number; y: number };
}

const niceStep = (span: number) => {
  const p = 10 ** Math.floor(Math.log10(span));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map((m) => m * p).find((s) => s >= span)!;
};

/** 한 달 그래프 자리: 눈금 셋, 날짜 넷, 크게 오른 날·내린 날 이름표 하나씩(까닭 이름이 있는 날 먼저, 선과 겹치지 않게 위·아래로) */
export function chartGeo(closes: readonly DailyClose[], big: readonly BigDay[], w = 353, h = 200): ChartGeo | null {
  if (closes.length < 5) return null;
  const L = 6;
  const R = 50;
  const T = 30;
  const B = 24;
  const vals = closes.map((c) => c.close);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  if (!(max > min)) return null;
  // 이름표 자리(위·아래)를 남기려고 범위를 조금 넓혀 딱 떨어지는 눈금으로
  const pad = (max - min) * 0.08;
  // 아래 눈금은 간격의 1/5 단위로 내려 맞춘다(5,000·6,000처럼 넓게 잡으면 선이 납작해진다)
  const fit = (step: number) => ({ step, lo: Math.floor((min - pad) / (step / 5) + 1e-9) * (step / 5) });
  let scale = fit(niceStep((max - min + pad) / 2));
  while (scale.lo + scale.step * 2 < max) scale = fit(niceStep(scale.step * 1.01));
  const { step, lo } = scale;
  const hi = lo + step * 2;
  const X = (i: number) => L + ((w - L - R) * i) / (closes.length - 1);
  const Y = (v: number) => T + ((h - T - B) * (hi - v)) / (hi - lo);
  const digits = step < 0.5 ? 2 : step < 5 ? 1 : 0;
  const round = (n: number) => Math.round(n * 10) / 10;

  const marks: ChartMark[] = [];
  for (const up of [true, false]) {
    const d = big.filter((x) => x.pct > 0 === up).sort((a, b) => Number(!!b.tag) - Number(!!a.tag) || Math.abs(b.pct) - Math.abs(a.pct)).find((x) => closes.some((c) => c.day === x.day));
    if (!d) continue;
    const i = closes.findIndex((c) => c.day === d.day);
    const text = `${d.tag || slashDay(d.day).split(" ")[0]} ${pctText(d.pct)}`;
    const width = [...text].reduce((a, c) => a + (/[가-힣]/.test(c) ? 11.5 : 7), 0);
    const right = Math.min(w - R + 4, Math.max(L + width, X(i) + 6));
    // 이름표가 덮는 구간의 선 높이를 보고 그 위(오른 날)·아래(내린 날)에
    const under = closes.map((c, k) => ({ x: X(k), y: Y(c.close) })).filter((p) => p.x >= right - width - 14 && p.x <= right + 14);
    const y = Y(closes[i]!.close);
    const ty = up ? Math.max(13, Math.min(y, ...under.map((p) => p.y)) - 11) : Math.min(h - B - 5, Math.max(y, ...under.map((p) => p.y)) + 21);
    const far = up ? y - ty > 24 : ty - y > 32;
    marks.push({ x: round(X(i)), y: round(y), up, text, tx: round(right), ty: round(ty), line: far ? round(up ? ty + 5 : ty - 13) : null });
  }
  const at = [0, 1 / 3, 2 / 3, 1].map((f) => Math.round((closes.length - 1) * f));
  return {
    w,
    h,
    points: closes.map((c, i) => `${round(X(i))},${round(Y(c.close))}`).join(" "),
    ticks: [0, 1, 2].map((k) => ({ y: round(Y(lo + step * k)), text: comma(lo + step * k, digits) })),
    days: at.map((i, k) => ({ x: round(X(i)), text: slashDay(closes[i]!.day).split(" ")[0]!, anchor: k === 0 ? "start" : k === 3 ? "end" : "middle" })),
    marks,
    end: { x: round(X(closes.length - 1)), y: round(Y(vals.at(-1)!)) },
  };
}
