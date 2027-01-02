import { addDays } from './util/kst';

// 주간 리포트의 '지난주 경제는'(2026-11-25 사용자: 지난주 받은 소식이 경제와 내 관심사에 어떤 영향이었는지, 숫자는 차트로).
// 숫자는 한국은행 경제통계시스템(ECOS) Open API 일별 통계에서 받는다(무료, 키는 ECOS_API_KEY). 받는 쪽은 pipeline/src/lib/markets.ts.
// 2026-11-28 오늘의 이슈 분석 '숫자로 보면'(사용자: 정리한 할 일 다 해): 이슈에 나온 지수·환율·금리를 실제 값과 작은 선으로. 받는 쪽은 apps/web/lib/server/markets.ts.
// 리포트가 쓰는 네 개(MARKET_KEYS) 말고 기준금리·국고채 10년·엔·위안·유로 환율(일별), 은행 대출 금리(월별, 신규취급액 기준)를 더했다.
// 여기는 DB·네트워크 없이 모양·읽기·계산만. 날짜는 KST 'YYYY-MM-DD', 월별은 'YYYY-MM'.

export type MarketKey =
  | 'kospi'
  | 'kosdaq'
  | 'usdkrw'
  | 'ktb3y'
  | 'ktb10y'
  | 'base'
  | 'jpykrw'
  | 'cnykrw'
  | 'eurkrw'
  | 'mortgage'
  | 'jeonse'
  | 'credit';

/** 주간 리포트 화면·프롬프트에 쓰는 지표와 순서(이슈 분석은 MARKET_SERIES 전부) */
export const MARKET_KEYS: readonly MarketKey[] = ['kospi', 'kosdaq', 'usdkrw', 'ktb3y'];

export const isMarketKey = (v: unknown): v is MarketKey => typeof v === 'string' && (MARKET_KEYS as readonly string[]).includes(v);

/** 값 단위: 지수는 단위 없이, 환율은 원, 금리는 % */
export type MarketUnit = '' | '원' | '%';

/** 일별(D)·월별(M) */
export type MarketCycle = 'D' | 'M';

/**
 * ECOS 통계표·항목 코드(2026-11-25 sample 키로 확인, 더한 것은 2026-11-28 StatisticItemList로 확인). 지수는 종가, 달러는 오후 3시 30분 종가, 나머지 환율은 매매기준율(엔은 100엔),
 * 금리는 장 마감 수익률, 기준금리는 한국은행 기준금리, 대출 금리는 예금은행 신규취급액 기준 가중평균(월).
 * 달러를 매매기준율(731Y001)로 받던 것을 2026-12-27 바꿨다: 매매기준율은 앞 거래일 거래의 평균이라 12-24에 '1,338.2원, 0.6원 상승'인데 실제 마감은 '1,335.4원, 3.5원 하락'이었다.
 * 이 값을 '그날 마감 값'으로 AI에게 줘서, 맞게 쓴 하락을 재검토가 상승으로 고쳤다. 종가 표(731Y003)에는 달러만 있다
 */
export const MARKET_SERIES: Record<MarketKey, { name: string; unit: MarketUnit; stat: string; item: string; digits: number; cycle: MarketCycle }> = {
  kospi: { name: '코스피', unit: '', stat: '802Y001', item: '0001000', digits: 2, cycle: 'D' },
  kosdaq: { name: '코스닥', unit: '', stat: '802Y001', item: '0089000', digits: 2, cycle: 'D' },
  usdkrw: { name: '원·달러 환율', unit: '원', stat: '731Y003', item: '0000003', digits: 1, cycle: 'D' },
  ktb3y: { name: '국고채 3년 금리', unit: '%', stat: '817Y002', item: '010200000', digits: 2, cycle: 'D' },
  ktb10y: { name: '국고채 10년 금리', unit: '%', stat: '817Y002', item: '010210000', digits: 2, cycle: 'D' },
  base: { name: '한국은행 기준금리', unit: '%', stat: '722Y001', item: '0101000', digits: 2, cycle: 'D' },
  jpykrw: { name: '원·엔 환율(100엔)', unit: '원', stat: '731Y001', item: '0000002', digits: 1, cycle: 'D' },
  cnykrw: { name: '원·위안 환율', unit: '원', stat: '731Y001', item: '0000053', digits: 1, cycle: 'D' },
  eurkrw: { name: '원·유로 환율', unit: '원', stat: '731Y001', item: '0000003', digits: 1, cycle: 'D' },
  mortgage: { name: '은행 주택담보대출 금리', unit: '%', stat: '121Y006', item: 'BECBLA0302', digits: 2, cycle: 'M' },
  jeonse: { name: '은행 전세자금대출 금리', unit: '%', stat: '121Y006', item: 'BECBLA03041', digits: 2, cycle: 'M' },
  credit: { name: '은행 일반신용대출 금리', unit: '%', stat: '121Y006', item: 'BECBLA03051', digits: 2, cycle: 'M' },
};

/** 그날 마감 값이 아니라 매매기준율(앞 거래일 거래의 평균)인 환율 */
export const AVERAGE_FX: ReadonlySet<MarketKey> = new Set(['jpykrw', 'cnykrw', 'eurkrw']);

/** 원/달러 오후 3시 30분 마감: 값과 전 거래일 대비 */
export interface FxClose {
  value: number;
  change: number;
}

/** 외환 속보 제목에서 마감 값을: '[외환] 원/달러 환율 3.5원 내린 1,335.4원(15:30 기준가)'·'… 1,334.1원 보합(15:30 기준가)'. 꼴이 다르면 null */
export function parseFxClose(title: string): FxClose | null {
  const m = /원[/·]달러 환율 (?:(\d+(?:\.\d+)?)원 (오른|내린) )?(\d,\d{3}(?:\.\d+)?)원\s?(보합)?\s?\(15:30 기준가\)/.exec(title);
  if (!m || (!m[1] && !m[4])) return null;
  const value = Number(m[3]!.replace(',', ''));
  const size = m[1] ? Number(m[1]) : 0;
  // 하루에 5%를 넘으면 잘못 읽은 것으로 본다
  if (!(value > 0) || size / value > 0.05) return null;
  return { value, change: m[2] === '내린' ? -size : size };
}

export interface MarketPoint {
  date: string;
  value: number;
}

/** 리포트에 담는 지표 하나: 앞 주와 그 주의 거래일 값(날짜 오름차순) */
export interface ReportMarket {
  key: MarketKey;
  name: string;
  unit: MarketUnit;
  points: MarketPoint[];
}

/**
 * ECOS StatisticSearch 응답(JSON)에서 날짜·값만. 'YYYYMMDD' → 'YYYY-MM-DD', 월별 'YYYYMM' → 'YYYY-MM', 분기 'YYYYQn'은 그대로, 숫자가 아니면 버린다.
 * 자료가 없으면 { RESULT: { CODE: 'INFO-200' } }가 오는데 그때도 빈 배열
 */
export function parseEcos(json: unknown): MarketPoint[] {
  const rows = (json as { StatisticSearch?: { row?: unknown } } | null)?.StatisticSearch?.row;
  if (!Array.isArray(rows)) return [];
  const out: MarketPoint[] = [];
  for (const r of rows) {
    const time = String((r as { TIME?: unknown })?.TIME ?? '');
    const value = Number((r as { DATA_VALUE?: unknown })?.DATA_VALUE);
    if (!/^(\d{8}|\d{6}|\d{4}Q[1-4])$/.test(time) || !Number.isFinite(value)) continue;
    out.push({ date: time.includes('Q') ? time : time.length === 8 ? `${time.slice(0, 4)}-${time.slice(4, 6)}-${time.slice(6, 8)}` : `${time.slice(0, 4)}-${time.slice(4, 6)}`, value });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 그 주(월~일) 거래일 값만 */
export const weekPoints = (m: ReportMarket, start: string): MarketPoint[] => m.points.filter((p) => p.date >= start && p.date <= addDays(start, 6));

export interface MarketChange {
  /** 견주는 값: 앞 주 마지막 거래일 값(없으면 그 주 첫 거래일 값) */
  from: number;
  /** 그 주 마지막 거래일 값 */
  to: number;
  diff: number;
  /** 등락률(%). 금리는 %p 차이로 읽으니 화면은 diff를 쓴다 */
  pct: number;
}

/** 한 주 등락. 그 주 거래일 값이 없으면 null */
export function marketChange(m: ReportMarket, start: string): MarketChange | null {
  const week = weekPoints(m, start);
  const last = week.at(-1);
  if (!last) return null;
  const before = m.points.filter((p) => p.date < start).at(-1) ?? week[0]!;
  const diff = last.value - before.value;
  return { from: before.value, to: last.value, diff, pct: before.value ? (diff / before.value) * 100 : 0 };
}

const grouped = (v: number, digits: number) => v.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** '4,708.54' · '1,402.3원' · '3.05%' */
export function formatMarket(key: MarketKey, value: number): string {
  const s = MARKET_SERIES[key];
  return `${grouped(value, s.digits)}${s.unit}`;
}

/** 등락 글: 지수·환율은 '▼ 5.2%', 금리는 '▲ 0.08%p'. 0이면 '보합' */
export function formatChange(key: MarketKey, c: MarketChange): { arrow: '▲' | '▼' | ''; text: string; spoken: string } {
  const rate = MARKET_SERIES[key].unit === '%';
  const size = rate ? Math.abs(c.diff) : Math.abs(c.pct);
  const shown = `${size.toFixed(rate ? 2 : 1)}${rate ? '%p' : '%'}`;
  if (Number(size.toFixed(rate ? 2 : 1)) === 0) return { arrow: '', text: '보합', spoken: '보합' };
  const up = c.diff > 0;
  return { arrow: up ? '▲' : '▼', text: `${up ? '▲' : '▼'} ${shown}`, spoken: `${shown} ${up ? '올랐어요' : '내렸어요'}` };
}

/** 프롬프트 한 줄: '- kospi 코스피: 4,968.48 → 4,708.54 (5.2% 내렸어요)'. AI가 ▲▼를 글에 옮겨 적지 않게 낱말로(2026-12-04) */
export function marketPromptLine(m: ReportMarket, start: string): string | null {
  const c = marketChange(m, start);
  if (!c) return null;
  return `- ${m.key} ${m.name}: ${formatMarket(m.key, c.from)} → ${formatMarket(m.key, c.to)} (${formatChange(m.key, c).spoken})`;
}

// ── 오늘의 이슈 분석 '숫자로 보면'(2026-11-28) ─────────────────────────────

/** 흐름 하나에 붙이는 지표: 일별은 최근 거래일 열흘(기준금리는 한 달), 월별은 일곱 달(날짜 오름차순) */
export interface InsightMarket {
  key: MarketKey;
  points: MarketPoint[];
}

/** 이슈 글에서 지표 찾기: [지표, 글에 나오는 말]. 앞에 나온 말일수록 먼저(제목·핵심 사실에 나온 게 그 흐름의 주인공) */
const MARKET_WORDS: [MarketKey, RegExp][] = [
  ['kospi', /코스피/],
  ['kosdaq', /코스닥/],
  ['base', /기준금리|금통위|통화정책방향/],
  ['mortgage', /주택담보대출|주담대/],
  ['jeonse', /전세\s?(자금)?\s?대출/],
  ['credit', /신용대출/],
  ['ktb10y', /국고채\s?10년|10년물/],
  ['ktb3y', /국고채|국채 금리|시장금리|채권 금리/],
  ['jpykrw', /엔화|엔저|엔고|원[·/]엔|엔[·/]원/],
  ['cnykrw', /위안/],
  ['eurkrw', /유로화|원[·/]유로/],
  ['usdkrw', /원[·/]?달러|달러[·/]원|원화\s?(값|가치|약세|강세)|환율/],
];

/** 미국·유럽·일본 중앙은행 이야기(그 기준금리는 한국은행 기준금리가 아니다) */
const FOREIGN_RATE = /연준|미국|FOMC|Fed|ECB|유럽중앙은행|일본은행|BOJ|영란은행/;
const KOREAN_RATE = /한국은행|한은|금통위|통화정책방향/;
/** 미국 국채 이야기('미 10년물', '미국 국채 금리', '뉴욕 채권시장'). 우리 국고채 금리와 다른 숫자다 */
const US_BOND = /(?:미국?|美)\s?(?:재무부\s?)?(?:장기\s?|장단기\s?)?(?:국채|채권|\d+년\s?물)|뉴욕\s?채권/;
const KOREAN_BOND = /국고채|한국\s?국채|국내\s?(?:채권|국채|시장금리)/;

/**
 * 흐름 글(제목·핵심 사실·요약·영향·근거 소식 제목)에 나온 지표, 앞에 나온 차례로 두 개까지.
 * '환율'만 나오고 엔·위안·유로 이야기면 원·달러는 빼고, 외국 중앙은행의 기준금리는 한국은행 기준금리로 잇지 않는다.
 * 대출 이야기에 대출 종류가 없으면 주택담보대출 금리
 */
export function marketKeysFor(text: string): MarketKey[] {
  const hits: { key: MarketKey; at: number }[] = [];
  // 미국 국채 금리를 말하면서 우리 채권을 따로 말하지 않으면 국고채 그래프를 달지 않는다
  // (2027-01-01 '미 10년물 금리 상승' 이슈에 내려가는 국고채 10년 그래프가 붙었다)
  const usBond = US_BOND.test(text);
  for (const [key, re] of MARKET_WORDS) {
    const m = (usBond && key === 'ktb10y' ? /국고채\s?10년/ : usBond && key === 'ktb3y' ? KOREAN_BOND : re).exec(text);
    if (m) hits.push({ key, at: m.index });
  }
  let keys = hits.sort((a, b) => a.at - b.at).map((h) => h.key);
  if (keys.includes('base') && FOREIGN_RATE.test(text) && !KOREAN_RATE.test(text)) keys = keys.filter((k) => k !== 'base');
  if (keys.includes('usdkrw') && keys.some((k) => k === 'jpykrw' || k === 'cnykrw' || k === 'eurkrw') && !/달러/.test(text)) keys = keys.filter((k) => k !== 'usdkrw');
  if (keys.includes('ktb10y')) keys = keys.filter((k) => k !== 'ktb3y');
  if (!keys.some((k) => k === 'mortgage' || k === 'jeonse' || k === 'credit') && /대출\s?(금리|이자)/.test(text)) {
    const at = text.search(/대출\s?(금리|이자)/);
    const idx = hits.filter((h) => keys.includes(h.key) && h.at < at).length;
    keys.splice(idx, 0, 'mortgage');
  }
  return keys.slice(0, 2);
}

/**
 * 화면에 보이는 등락: 일별은 직전 거래일과, 월별은 전달과, 기준금리는 한 달 전과(결정이 드물어 하루 차이는 늘 보합).
 * 값이 둘보다 적으면 null
 */
export function insightChange(m: InsightMarket): (MarketChange & { versus: string }) | null {
  const last = m.points.at(-1);
  if (!last || m.points.length < 2) return null;
  const monthly = MARKET_SERIES[m.key].cycle === 'M';
  const before = m.key === 'base' ? m.points[0]! : m.points.at(-2)!;
  const diff = last.value - before.value;
  return {
    from: before.value,
    to: last.value,
    diff,
    pct: before.value ? (diff / before.value) * 100 : 0,
    versus: monthly ? '전달보다' : m.key === 'base' ? '한 달 전보다' : '직전 거래일보다',
  };
}

/** 마지막 값의 날짜: 일별 '11월 27일', 월별 '10월' */
export function marketDateLabel(m: InsightMarket): string {
  const d = m.points.at(-1)?.date ?? '';
  const month = Number(d.slice(5, 7));
  if (!month) return '';
  return d.length === 7 ? `${month}월` : `${month}월 ${Number(d.slice(8, 10))}일`;
}
