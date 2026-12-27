import { AVERAGE_FX, MARKET_SERIES, type InsightMarket, type MarketKey, type MarketPoint } from './markets';
import { MONEY_EXAMPLE, amountText } from './money';
import { hasBatchim } from './util/josa';
import type { UserContext } from './context';

// 오늘의 이슈 분석 형식 21(2026-12-04 시안, 캔버스 9cFbHpdSknCsm5NuCEhvgb): 이슈를 한 양식에 끼워 맞추지 않고 유형별 템플릿으로
// (사용자: '템플릿을 유형별로 몇 개 만들어 놓고, 어떤 분류의 내용이냐에 따라 템플릿에 맞게 작성'). 유형은 AI가 고르고 서버가 확인한다.
// 메인 숫자판 아래 '전세·미국 주식으로 보면' 남색 칸(OwnCell)은 AI 없이 회원 사정과 한국은행 ECOS 숫자로 계산한다.
// 여기는 DB·네트워크 없이 모양·계산만.

/** 이슈 유형 여섯: 시장 움직임, 지표 발표, 정책·제도, 다가올 일정, 자금 흐름, 사고·보안 */
export const ISSUE_KINDS = ['market', 'indicator', 'policy', 'schedule', 'money', 'incident'] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
export const isIssueKind = (v: unknown): v is IssueKind => typeof v === 'string' && (ISSUE_KINDS as readonly string[]).includes(v);

/** 화면에 보이는 유형 이름(탭 시트 맨 위 작은 줄) */
export const ISSUE_KIND_LABEL: Record<IssueKind, string> = {
  market: '시장 움직임',
  indicator: '지표 발표',
  policy: '정책·제도',
  schedule: '다가올 일정',
  money: '자금 흐름',
  incident: '사고·보안',
};

/** 할 일·정해진 것 줄의 상태: must 꼭 할 일, done 정해짐·끝남, wait 아직·진행 중 */
export type CheckState = 'must' | 'done' | 'wait';
export const CHECK_STATE_LABEL: Record<CheckState, string> = { must: '꼭', done: '정해짐', wait: '아직' };

// ── 사정 칸(전세·미국 주식으로 보면) ──────────────────────────────

export type OwnKey = 'jeonse' | 'loan' | 'us_stock' | 'kr_stock' | 'fx';

/** 사정 칸 하나: '전세라면' / '+16.5' '만 원' / '3억 원 기준 한 달 이자 변화. 금리 5월보다 0.66%p 상승' */
export interface OwnCell {
  key: OwnKey;
  /** 칸 위 망고 글자('전세라면') */
  label: string;
  /** 큰 숫자(부호 붙음, 마이너스는 '−') */
  value: string;
  /** 큰 숫자 뒤 작은 단위('만 원'·'%') */
  unit: string;
  dir: 'up' | 'down';
  /** 아래 흐린 줄: 무엇을 어떻게 계산했는지 */
  note: string;
  /** 계산에 쓴 지표(누르면 그 지표가 있는 이슈를 연다) */
  market: MarketKey;
}

/** 칸 제목에 쓰는 사정 이름('전세·미국 주식으로 보면') */
const OWN_NAME: Record<OwnKey, string> = { jeonse: '전세', loan: '변동금리', us_stock: '미국 주식', kr_stock: '국내 주식', fx: '해외 결제' };

/** 사정마다 계산에 쓰는 지표 */
export const OWN_MARKET: Record<OwnKey, MarketKey> = { jeonse: 'jeonse', loan: 'mortgage', us_stock: 'usdkrw', kr_stock: 'kospi', fx: 'usdkrw' };

/** 사정 칸은 두 개까지(시안: 2칸 한 줄) */
export const OWN_MAX = 2;

/**
 * 회원 사정에서 칸을 고르는 차례: '요즘 신경 쓰는 경제 부문'을 고른 차례 → 사는 집(전세) → 대출(변동금리) → 주식 시장 → 해외 결제.
 * '안 해요·없어요'로 답한 것은 칸을 만들지 않는다(주식은 안 해요면 주식 칸 없음)
 */
export function ownKeysOf(ctx: UserContext): OwnKey[] {
  const v = (k: string) => ctx[k]?.value ?? '';
  const noStock = v('stock') === 'no';
  const noLoan = v('loan') === 'none';
  const keys: OwnKey[] = [];
  const add = (k: OwnKey) => {
    if (keys.includes(k)) return;
    if (noStock && (k === 'us_stock' || k === 'kr_stock')) return;
    if (noLoan && k === 'loan') return;
    keys.push(k);
  };
  for (const f of v('focus').split(',').filter(Boolean)) {
    if (f === 'us_stock') add('us_stock');
    else if (f === 'kr_stock') add('kr_stock');
    else if (f === 'loan') add(v('housing') === 'jeonse' ? 'jeonse' : 'loan');
    else if (f === 'fx') add('fx');
  }
  if (v('housing') === 'jeonse') add('jeonse');
  if (v('loan') === 'variable') add('loan');
  const market = v('stock_market');
  if (v('stock') === 'yes' || market) {
    if (market === 'us' || market === 'both') add('us_stock');
    if (market === 'kr' || market === 'both') add('kr_stock');
  }
  if (v('overseas_pay') === 'often' || v('overseas_pay') === 'sometimes') add('fx');
  return keys;
}

/** '전세·미국 주식으로 보면'(받침 없거나 ㄹ 받침이면 '로') */
export function ownTitle(cells: Pick<OwnCell, 'key'>[]): string {
  const names = cells.map((c) => OWN_NAME[c.key]);
  const last = names.at(-1) ?? '';
  const tail = last.at(-1) ?? '';
  const code = tail.charCodeAt(0);
  const rieul = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8;
  return `${names.join('·')}${hasBatchim(last) && !rieul ? '으로' : '로'} 보면`;
}

/** 일별 지표의 일주일 전 값(거래일 다섯 날 앞, 모자라면 첫 값) */
function weekBefore(points: MarketPoint[]): MarketPoint | null {
  if (points.length < 2) return null;
  return points[Math.max(0, points.length - 6)]!;
}

/** 'M월' 또는 'M월 D일' */
const monthOf = (date: string) => `${Number(date.slice(5, 7))}월`;

/** 마이너스는 글자 폭이 맞는 '−' */
export const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/** 한 달 이자 차이를 큰 숫자로: 만 원 넘으면 '+16.5' '만 원'(소수 한 자리, .0은 뗀다), 아니면 '+6,300' '원'(100원 단위) */
function wonCell(delta: number): { value: string; unit: string } {
  if (Math.abs(delta) >= 10_000) {
    const man = Math.round(delta / 1_000) / 10;
    return { value: signed(man, Number.isInteger(man) ? 0 : 1), unit: '만 원' };
  }
  return { value: signed(Math.round(delta / 100) * 100, 0), unit: '원' };
}

/**
 * 사정 칸 계산(AI 없이). 금리 칸은 '한 달 이자, 3억 원 기준'(이자 계산기와 같은 예시 금액), 미국 주식 칸은 주가가 그대로일 때 원화로 본 값의 일주일 변화,
 * 국내 주식 칸은 코스피 일주일, 해외 결제 칸은 달러로 100만 원어치 결제한 값의 일주일 변화. 지표가 없거나 움직임이 0이면 그 칸은 없다.
 * 화면에 '대출'이라는 말은 쓰지 않는다(2026-12-01 사용자)
 * 아래 줄(note)은 끝난 문장으로 쓴다: '주가가 그대로면 원화로 본 값, 일주일.'처럼 쉼표로 이은 조각은 무슨 숫자인지 두 번 읽어야 했다(2026-12-19 브리핑·리포트 점검)
 */
export function ownCells(keys: OwnKey[], markets: readonly InsightMarket[]): OwnCell[] {
  const out: OwnCell[] = [];
  for (const key of keys) {
    if (out.length >= OWN_MAX) break;
    const m = markets.find((x) => x.key === OWN_MARKET[key]);
    const last = m?.points.at(-1);
    if (!m || !last) continue;
    if (key === 'jeonse' || key === 'loan') {
      const from = m.points[0]!;
      const diff = Math.round((last.value - from.value) * 100) / 100;
      if (!diff || from === last) continue;
      const delta = (MONEY_EXAMPLE.loan * diff) / 100 / 12;
      const rate = key === 'jeonse' ? '금리' : '주택담보 금리';
      out.push({
        key,
        label: key === 'jeonse' ? '전세라면' : '변동금리라면',
        ...wonCell(delta),
        dir: diff > 0 ? 'up' : 'down',
        note: `${amountText(MONEY_EXAMPLE.loan)} 기준 한 달 이자 변화. ${rate} ${monthOf(from.date)}보다 ${Math.abs(diff).toFixed(2)}%p ${diff > 0 ? '상승' : '하락'}`,
        market: m.key,
      });
      continue;
    }
    const before = weekBefore(m.points);
    if (!before || !before.value) continue;
    const pct = ((last.value - before.value) / before.value) * 100;
    const won = last.value - before.value;
    if (Number(pct.toFixed(1)) === 0) continue;
    // 계산 줄은 존댓말 없이 짧게(2026-12-19 사용자 '존댓말 안써도 되는 부분은 줄여서 써')
    const fxLine = `원·달러 ${Math.abs(won).toFixed(1)}원 ${won > 0 ? '상승' : '하락'}`;
    if (key === 'us_stock') {
      out.push({ key, label: '미국 주식이라면', value: signed(pct), unit: '%', dir: pct > 0 ? 'up' : 'down', note: `주가 그대로일 때 원화 값 일주일 변화. ${fxLine}`, market: m.key });
    } else if (key === 'fx') {
      out.push({ key, label: '해외 결제라면', ...wonCell((MONEY_EXAMPLE.fx * pct) / 100), dir: pct > 0 ? 'up' : 'down', note: `달러로 ${amountText(MONEY_EXAMPLE.fx)}어치 결제 때 일주일 변화. ${fxLine}`, market: m.key });
    } else {
      const high = Math.max(...m.points.map((p) => p.value));
      const gap = ((high - last.value) / last.value) * 100;
      const tail = gap < 0.05 ? '한 달 최고' : `한 달 고점까지 ${gap.toFixed(1)}% 남음`;
      out.push({ key, label: '국내 주식이라면', value: signed(pct), unit: '%', dir: pct > 0 ? 'up' : 'down', note: `${MARKET_SERIES.kospi.name} 일주일 변화. ${tail}`, market: m.key });
    }
  }
  return out;
}

// ── 그래프(머리 근거 그래프·숫자판 칸의 작은 선) ──────────────────────

/** 값들을 너비·높이 안의 꺾은선 path로(위아래 pad만큼 띄운다). 값이 둘보다 적으면 null */
export function linePath(values: readonly number[], w: number, h: number, pad = 4): { d: string; end: { x: number; y: number } } | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (values.length - 1);
  const y = (v: number) => pad + (1 - (v - min) / span) * (h - pad * 2);
  const d = `M${values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' L')}`;
  return { d, end: { x: x(values.length - 1), y: y(values.at(-1)!) } };
}

/** 한 달 흐름의 판단 글('한 달 최고'·'한 달 최저', 2026-12-19 존댓말 없이 짧게), 아니면 null */
export function monthEdge(points: readonly MarketPoint[]): string | null {
  if (points.length < 5) return null;
  const vals = points.map((p) => p.value);
  const last = vals.at(-1)!;
  if (last >= Math.max(...vals)) return '한 달 최고';
  if (last <= Math.min(...vals)) return '한 달 최저';
  return null;
}

// ── AI에 먼저 주는 시장 숫자(2026-12-04 품질 점검: 원인이 없는 속보는 분석이 비었다 → 직전 흐름을 근거로 쓰게) ──

const dayLabel = (date: string) => (date.length === 7 ? `${Number(date.slice(5, 7))}월` : `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`);

/**
 * 등락 글(금리 %p, 환율 원, 지수 %): '12.3% 높음'. AI에 주는 사실이라 ▲▼ 대신 낱말로 쓴다
 * (2026-12-04 사용자 '▲▼ 너무 촌스러워, 모두 다른 걸로': 사실 줄의 ▲를 AI가 글에 그대로 옮겨 적었다)
 */
function moveWord(key: MarketKey, from: number, to: number, pctDigits = 1): string {
  const unit = MARKET_SERIES[key].unit;
  const diff = to - from;
  if (Math.abs(diff) < 1e-9) return '변동 없음';
  // 개조식(2026-12-19 사용자 '개조식으로 하면 좋을 부분들은 다 수정해'): AI가 이 말투를 근거 줄에 그대로 옮긴다
  const word = diff > 0 ? '높음' : '낮음';
  if (unit === '%') return `${Math.abs(diff).toFixed(2)}%p ${word}`;
  if (unit === '원') return `${Math.abs(diff).toFixed(1)}원 ${word}`;
  return `${Math.abs((diff / from) * 100).toFixed(pctDigits)}% ${word}`;
}

const fmt = (key: MarketKey, v: number) => {
  const s = MARKET_SERIES[key];
  return `${v.toLocaleString('ko-KR', { minimumFractionDigits: s.digits, maximumFractionDigits: s.digits })}${s.unit}`;
};

/**
 * 지표 하나를 AI에 주는 사실 한 줄: '코스피(한국은행 ECOS, 그날 마감 값): 12월 3일 5,518.27, 전 거래일(12월 2일)보다 1.24% 높아요. 일주일 전(11월 26일) 4,903.12보다 12.5% 높아요. 한 달 중 가장 높아요.'
 * 전 거래일 대비는 2026-12-13 큰 제목 점검에서 더했다: 12-11 코스피 −5.36% 마감 날 퇴근길 큰 제목 36개 중 30개가 소식 요약의 '장중 4%'를 썼고
 * 마감 숫자는 0개였다(사실 줄에 일주일 대비만 있어 그날 등락률을 쓸 수 없었고, 숫자 확인도 막았다). 지수 등락은 기사처럼 소수 둘째 자리까지(5.36%).
 * 월별은 전달과, 일곱 달 처음과 견준다. 값이 둘보다 적으면 null
 */
export function marketFactLine(m: InsightMarket): string | null {
  const last = m.points.at(-1);
  if (!last || m.points.length < 2) return null;
  const name = MARKET_SERIES[m.key].name;
  if (MARKET_SERIES[m.key].cycle === 'M') {
    const prev = m.points.at(-2)!;
    const first = m.points[0]!;
    return `${name}(한국은행 ECOS, 월별): ${dayLabel(last.date)} ${fmt(m.key, last.value)}. 전달보다 ${moveWord(m.key, prev.value, last.value)}, ${dayLabel(first.date)}(${fmt(m.key, first.value)})보다 ${moveWord(m.key, first.value, last.value)}.`;
  }
  const prev = m.points.at(-2)!;
  const before = m.points[Math.max(0, m.points.length - 6)]!;
  const edge = monthEdge(m.points);
  // 달러 말고는 종가 통계가 없다. 매매기준율을 '그날 마감'이라고 하지 않는다
  const basis = AVERAGE_FX.has(m.key) ? '매매기준율, 앞 거래일 거래의 평균이라 그날 마감 값이 아님' : m.key === 'usdkrw' ? '오후 3시 30분 마감 값' : '그날 마감 값';
  return `${name}(한국은행 ECOS, ${basis}): ${dayLabel(last.date)} ${fmt(m.key, last.value)}, 전 거래일(${dayLabel(prev.date)})보다 ${moveWord(m.key, prev.value, last.value, 2)}. 일주일 전(${dayLabel(before.date)}) ${fmt(m.key, before.value)}보다 ${moveWord(m.key, before.value, last.value)}.${edge ? ` ${edge}.` : ''}`;
}
