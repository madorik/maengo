// 시장 예상에 붙이는 직전 값(2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘').
// 화인 에이전트(회사 AX PoC) 일일 브리핑 규칙에서 방법만 옮겼다: 예상치는 비교 기준(전월·전년 대비)과 직전 값을 같이 보이고,
// 기준을 모르면 숫자만 두지 않고 직전 값을 그 기준과 함께 보인다. 데이터는 맹고가 원래 쓰던 FRED만(줌·딥서치 API는 안 쓴다).
// 미국 지표는 FRED 관측값으로 코드가 계산하고(기사 숫자보다 믿을 만하다), 그 밖의 일정은 AI가 기사에서 뽑은 직전 값(숫자 검사)을 쓴다.
// 일정 하루 전에 알려진 값(ALFRED 빈티지)만 읽어, 발표가 끝난 뒤 다시 만들어도 결과 값이 직전 값으로 새지 않는다.
// fetchFredSeries만 네트워크, 나머지는 순수 함수.

import { plusDays } from './calendar';

export type PrevBasis = 'yoy' | 'mom';

type Kind = 'price' | 'amount' | 'jobs' | 'rate' | 'gdp' | 'claims' | 'policy';

interface PrevSpec {
  key: string;
  /** 일정 이름(첫 쉼표 앞)·예상 값에서 이 지표를 알아보는 말 */
  name: RegExp;
  /** 예상 값이 이 지표의 것인지(고용보고서: '명'이면 일자리, '%'면 실업률) */
  fits?: RegExp;
  kind: Kind;
  /** 변화율 지표가 기준 없이 쓰였을 때 직전 값에 붙일 대표 기준(기사가 앞세우는 것: 물가는 전년 대비, 생산자물가·소매판매는 전월 대비) */
  lead?: PrevBasis;
  series: Partial<Record<'yoy' | 'mom' | 'coreYoy' | 'coreMom' | 'level' | 'lower' | 'upper', string>>;
}

/**
 * 미국 지표 → FRED 시리즈(2026-12-24 실제 응답으로 확인). 전년 대비는 계절 조정 안 한 지수(BLS 발표와 같은 셈), 전월 대비는 계절 조정 지수.
 * 근원 생산자물가는 시리즈가 갈려 넣지 않았다(그땐 AI가 기사에서 뽑은 값)
 */
const SPECS: readonly PrevSpec[] = [
  { key: 'cpi', name: /소비자물가|CPI/, kind: 'price', lead: 'yoy', series: { yoy: 'CPIAUCNS', mom: 'CPIAUCSL', coreYoy: 'CPILFENS', coreMom: 'CPILFESL' } },
  { key: 'pce', name: /PCE|개인소비지출/, kind: 'price', lead: 'yoy', series: { yoy: 'PCEPI', mom: 'PCEPI', coreYoy: 'PCEPILFE', coreMom: 'PCEPILFE' } },
  { key: 'ppi', name: /생산자물가|PPI/, kind: 'price', lead: 'mom', series: { yoy: 'PPIFID', mom: 'PPIFIS' } },
  { key: 'retail', name: /소매\s?판매/, kind: 'amount', lead: 'mom', series: { yoy: 'RSAFS', mom: 'RSAFS' } },
  { key: 'jobs', name: /고용\s?보고서|비농업|고용\s?지표|일자리/, fits: /명/, kind: 'jobs', series: { level: 'PAYEMS' } },
  { key: 'unemployment', name: /고용\s?보고서|실업률|고용\s?지표/, fits: /%|실업률/, kind: 'rate', series: { level: 'UNRATE' } },
  { key: 'gdp', name: /GDP|국내총생산/, kind: 'gdp', series: { level: 'A191RL1Q225SBEA' } },
  { key: 'claims', name: /실업수당|실업\s?급여\s?청구/, kind: 'claims', series: { level: 'ICSA' } },
  { key: 'fomc', name: /FOMC|연준\s?(?:금리|기준금리|통화정책|회의)/, kind: 'policy', series: { lower: 'DFEDTARL', upper: 'DFEDTARU' } },
];

/** 미국 일정인지(이름에 '미국'·'연준'·FOMC가 있어야 한다. 한국 소비자물가·GDP에 미국 값을 붙이지 않게) */
const US = /미국|美|연준|FOMC/;

/** 이 일정·예상 값이 어느 미국 지표인지. 예상 값에 이름이 있으면 그것, 없으면 일정 이름. 둘 넘게 걸리면('미국 GDP·PCE'에 '0.0%') 모른다 */
export function prevSpecFor(title: string, expect: string): PrevSpec | undefined {
  const name = title.split(',')[0] ?? title;
  if (!US.test(name)) return undefined;
  const fit = (s: PrevSpec) => !s.fits || s.fits.test(expect);
  const byExpect = SPECS.filter((s) => s.name.test(expect) && fit(s));
  if (byExpect.length === 1) return byExpect[0];
  const byName = SPECS.filter((s) => s.name.test(name) && fit(s));
  return byName.length === 1 ? byName[0] : undefined;
}

/**
 * 기준도 지표도 모르는 숫자 예상인지: 미국 일정 이름에 지표가 둘 넘게 걸리고('미국 GDP·PCE'), 예상 값엔 지표 이름도 비교 기준도 없는 '%' 숫자이며, 직전 값도 없을 때.
 * 2026-12-23 운영 '미국 GDP·PCE'의 시장 예상 '0.0%'는 무엇의 값인지 몰라 결과(GDP 4.3%)와 견주지도 못했다. 화인 규칙대로 이런 숫자 하나는 보이지 않는다(부른 쪽이 예상을 뺀다)
 */
export function unclearExpect(title: string, expect: string, prev?: string): boolean {
  if (prev || !/\d\s?%/.test(expect) || basisOf(expect).basis || /연율|전기\s?대비|전분기/.test(expect)) return false;
  const name = title.split(',')[0] ?? title;
  if (!US.test(name) || SPECS.some((s) => s.name.test(expect))) return false;
  return SPECS.filter((s) => s.name.test(name) && (!s.fits || s.fits.test(expect))).length > 1;
}

/** 예상 값에 적힌 비교 기준과 근원 여부('근원 전월 대비 0.2% 상승' → mom, 근원) */
export function basisOf(expect: string): { basis?: PrevBasis; core: boolean } {
  const basis = /전년\s?(?:동월|동기)?\s?대비|전년비/.test(expect) ? 'yoy' : /전월\s?대비|전월비/.test(expect) ? 'mom' : undefined;
  return { ...(basis ? { basis } : {}), core: /근원/.test(expect) };
}

export const BASIS_LABEL: Readonly<Record<PrevBasis, string>> = { yoy: '전년 대비', mom: '전월 대비' };

export interface FredObs {
  /** 관측 날짜('YYYY-MM-DD', 월 지표는 그달 1일) */
  date: string;
  value: number;
}

const months = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** 최근 관측(obs[0])의 lag달 전 대비 변화율(%). 사이 달이 비었으면 undefined */
function change(obs: readonly FredObs[], lag: number): number | undefined {
  const a = obs[0];
  const b = obs.find((o) => months(o.date, a?.date ?? '') === lag);
  if (!a || !b || !(b.value > 0)) return undefined;
  return (a.value / b.value - 1) * 100;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const pct = (v: number) => `${Math.abs(round1(v)).toFixed(1)}%`;
/** 예상 값이 내림 쪽 말이면 직전 값의 오름에도 말을 붙인다('하락' 예상 옆 '0.2%'가 0.2% 하락으로 읽히지 않게) */
const DOWN = /하락|감소|역성장|마이너스/;

/** 변화율: 내림은 늘 '하락·감소', 오름은 예상 값이 내림 쪽일 때만 '상승·증가'를 붙인다. 부호(+, −)는 쓰지 않는다(시장 예상 값과 같은 꼴) */
function signed(v: number, kind: Kind, expect: string): string {
  const r = round1(v);
  if (r === 0) return '0.0%';
  const [up, down] = kind === 'amount' ? ['증가', '감소'] : ['상승', '하락'];
  if (r < 0) return `${pct(r)} ${down}`;
  return DOWN.test(expect) ? `${pct(r)} ${up}` : pct(r);
}

/** 사람·건수: '11만 9,000명', '5만 명', '6,000명'(만·억 뒤 띄움, 숫자 표기 하나로) */
export function countText(n: number, unit: string): string {
  const v = Math.round(Math.abs(n));
  const man = Math.floor(v / 10_000);
  const rest = v % 10_000;
  if (!man) return `${rest.toLocaleString('en-US')}${unit}`;
  return rest ? `${man}만 ${rest.toLocaleString('en-US')}${unit}` : `${man}만 ${unit}`;
}

export type FredGet = (id: string) => Promise<readonly FredObs[]>;

/**
 * 시장 예상(expect)에 붙일 직전 값(FRED로 계산). 어느 지표인지 모르거나, 시리즈를 못 받았거나, 셈이 안 되면 undefined(부른 쪽은 AI가 기사에서 뽑은 값을 쓴다).
 * 예상 값에 기준이 있으면 같은 기준의 값만('0.3%'), 기준이 없는 변화율이면 대표 기준을 앞에 붙인다('전년 대비 2.7%', 화인 규칙: 기준을 모르면 직전 값을 기준과 함께)
 */
export async function fredPrev(title: string, expect: string, get: FredGet): Promise<string | undefined> {
  const spec = prevSpecFor(title, expect);
  if (!spec) return undefined;
  const s = spec.series;
  switch (spec.kind) {
    case 'price':
    case 'amount': {
      const { basis, core } = basisOf(expect);
      const use = basis ?? spec.lead;
      if (!use) return undefined;
      const id = core ? (use === 'yoy' ? s.coreYoy : s.coreMom) : s[use];
      if (!id) return undefined;
      const v = change(await get(id), use === 'yoy' ? 12 : 1);
      if (v === undefined) return undefined;
      const value = signed(v, spec.kind, expect);
      return basis ? value : `${core ? '근원 ' : ''}${BASIS_LABEL[use]} ${value}`;
    }
    case 'jobs': {
      const obs = await get(s.level!);
      const [a, b] = obs;
      if (!a || !b || months(b.date, a.date) !== 1) return undefined;
      // PAYEMS는 천 명 단위
      const diff = Math.round((a.value - b.value) * 1000);
      if (diff < 0) return `${countText(diff, '명')} 감소`;
      return DOWN.test(expect) ? `${countText(diff, '명')} 증가` : countText(diff, '명');
    }
    case 'rate': {
      const a = (await get(s.level!))[0];
      return a ? `${a.value.toFixed(1)}%` : undefined;
    }
    case 'gdp': {
      const a = (await get(s.level!))[0];
      if (!a) return undefined;
      return a.value < 0 ? `연율 ${pct(a.value)} 역성장` : `연율 ${pct(a.value)}`;
    }
    case 'claims': {
      const a = (await get(s.level!))[0];
      return a ? countText(a.value, '건') : undefined;
    }
    case 'policy': {
      const [lo, up] = await Promise.all([get(s.lower!), get(s.upper!)]);
      if (!lo[0] || !up[0]) return undefined;
      return `${lo[0].value.toFixed(2)}~${up[0].value.toFixed(2)}%`;
    }
  }
}

const monthOf = (date: string) => `${Number(date.slice(5, 7))}월`;

/** 시장 예상이 없어도 보이는 직전 값(2026-12-27, core/event-facts EventLast와 같은 꼴). 대표 값 하나: 물가는 전년 대비, 생산자물가·소매판매는 전월 대비, 고용은 늘어난 일자리, 성장률은 연율 */
export async function fredLast(key: 'cpi' | 'pce' | 'ppi' | 'retail' | 'jobs' | 'gdp' | 'fomc', get: FredGet): Promise<{ value: string; basis?: string; period?: string } | undefined> {
  const spec = SPECS.find((x) => x.key === key)!;
  const s = spec.series;
  if (key === 'fomc') {
    const [lo, up] = await Promise.all([get(s.lower!), get(s.upper!)]);
    return lo[0] && up[0] ? { value: `${lo[0].value.toFixed(2)}~${up[0].value.toFixed(2)}%` } : undefined;
  }
  if (key === 'gdp') {
    const a = (await get(s.level!))[0];
    return a ? { value: a.value < 0 ? `${pct(a.value)} 역성장` : pct(a.value), basis: '연율', period: `${Math.floor((Number(a.date.slice(5, 7)) - 1) / 3) + 1}분기` } : undefined;
  }
  if (key === 'jobs') {
    const [a, b] = await get(s.level!);
    if (!a || !b || months(b.date, a.date) !== 1) return undefined;
    const diff = Math.round((a.value - b.value) * 1000);
    return { value: `${countText(diff, '명')}${diff < 0 ? ' 감소' : ''}`, basis: diff < 0 ? '일자리' : '늘어난 일자리', period: monthOf(a.date) };
  }
  const lead = spec.lead!;
  const obs = await get(s[lead]!);
  const v = change(obs, lead === 'yoy' ? 12 : 1);
  if (v === undefined) return undefined;
  // 소매판매는 늘고 주는 말을 붙인다(물가는 오름이 보통이라 값만)
  return { value: spec.kind === 'amount' && round1(v) > 0 ? `${pct(v)} 증가` : signed(v, spec.kind, ''), basis: BASIS_LABEL[lead], period: monthOf(obs[0]!.date) };
}

/** 최근에 기준금리를 올렸는지 내렸는지(연준 상단 일별 값, 최근 것 먼저). 관측 안에 바뀐 적이 없으면 undefined */
export function rateMove(obs: readonly FredObs[]): 'up' | 'down' | undefined {
  const at = obs.findIndex((o) => o.value !== obs[0]?.value);
  return at < 0 ? undefined : obs[0]!.value > obs[at]!.value ? 'up' : 'down';
}

/** 관측마다 언제 어떤 값으로 알려져 있었는지(FRED 기록, core/event-record printsOf). from~to 사이에 바뀐 값이 줄마다 온다. 한 시리즈에 한 번만 부른다 */
export async function fetchFredVintages(apiKey: string, id: string, opts: { from: string; to: string; since: string }, timeoutMs = 8_000): Promise<{ date: string; from: string; to: string; value: number }[]> {
  const url =
    `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(id)}&api_key=${encodeURIComponent(apiKey)}` +
    `&file_type=json&limit=5000&observation_start=${opts.since}&realtime_start=${opts.from}&realtime_end=${opts.to}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { observations?: { date?: string; value?: string; realtime_start?: string; realtime_end?: string }[] };
  return (json.observations ?? []).flatMap((o) => (o.value && o.value !== '.' && Number.isFinite(Number(o.value)) ? [{ date: String(o.date), from: String(o.realtime_start), to: String(o.realtime_end), value: Number(o.value) }] : []));
}

/** 직전 값을 읽는 시점: 일정 하루 전(발표 값이 새지 않게)과 어제(FRED는 오늘 뒤 시점을 받지 않는다) 가운데 이른 날 */
export const prevAsOf = (eventDate: string, today: string): string => {
  const a = plusDays(eventDate, -1);
  const b = plusDays(today, -1);
  return a < b ? a : b;
};

/**
 * FRED 관측값(fred/series/observations) 최근 limit개, 최근 것 먼저. asOf 시점에 알려진 값(빈티지)만. 빈 값('.')은 뺀다.
 * 실패하면 던진다(부르는 쪽이 직전 값 없이 간다)
 */
export async function fetchFredSeries(apiKey: string, id: string, asOf: string, limit = 14, timeoutMs = 6_000): Promise<FredObs[]> {
  const url =
    `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(id)}&api_key=${encodeURIComponent(apiKey)}` +
    `&file_type=json&sort_order=desc&limit=${limit}&realtime_start=${asOf}&realtime_end=${asOf}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { observations?: { date?: string; value?: string }[] };
  return (json.observations ?? [])
    .map((o) => ({ date: String(o.date ?? ''), value: Number(o.value) }))
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.date) && Number.isFinite(o.value));
}

/**
 * 일정 하나의 직전 값을 FRED로(키가 없거나 실패하면 undefined). memo는 한 번 도는 동안 같은 시리즈·시점을 다시 받지 않게(부르는 쪽이 만들어 넘긴다)
 */
export async function fredExpectPrev(
  e: { title: string; date: string; expect?: string },
  opts: { apiKey: string; today: string; memo?: Map<string, Promise<readonly FredObs[]>> },
): Promise<string | undefined> {
  if (!opts.apiKey || !e.expect) return undefined;
  const asOf = prevAsOf(e.date, opts.today);
  const memo = opts.memo ?? new Map<string, Promise<readonly FredObs[]>>();
  const get: FredGet = (id) => {
    const key = `${id}|${asOf}`;
    let hit = memo.get(key);
    if (!hit) {
      hit = fetchFredSeries(opts.apiKey, id, asOf);
      memo.set(key, hit);
    }
    return hit;
  };
  try {
    return await fredPrev(e.title, e.expect, get);
  } catch (err) {
    console.warn('[expect-prev] FRED 직전 값 받기 실패', e.title.slice(0, 30), String((err as Error)?.message ?? err).slice(0, 120));
    return undefined;
  }
}
