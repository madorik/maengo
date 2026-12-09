import { insightChange, MARKET_SERIES, type InsightMarket, type MarketKey } from './markets';
import { josa } from './util/josa';

// 내 돈으로 바꿔 알려 주기(2026-12-01 사용자: 결제할 이유 3번). 오늘의 이슈 분석 '숫자로 보면'에 나온 금리·환율 움직임을
// '대출 3억 원이면 한 달 이자가 약 6만 2,500원 늘어요'처럼 금액으로 바꾼다. 이자·환전만(주식 손익은 하지 않는다, 2026-11-28 결정).
// 처음엔 예시 금액(MONEY_EXAMPLE), 원하는 사람만 넣은 금액(Free·Premium 모두, 2026-12-01 사용자 'free도 열어줘', 그 기기에만 저장, 서버·AI로 보내지 않는다). 계산은 AI 없이.
// 금리는 '변동금리에 그대로 붙는다고 보면'처럼 가정을 함께 적는다(실제 이자는 대출마다 다르다).
// 화면(MoneyPart '이자 계산기', 2026-12-01 이름 바꿈)은 대출 이자 줄만 쓴다. 환율 줄 계산은 다시 쓸 때를 위해 남겨 둔다.

export const MONEY_LOAN_KEYS: readonly MarketKey[] = ['base', 'mortgage', 'jeonse', 'credit'];
export const MONEY_FX_KEYS: readonly MarketKey[] = ['usdkrw', 'jpykrw', 'eurkrw', 'cnykrw'];
/** 예시 금액(금액을 넣지 않았을 때): 빌린 금액 3억 원, 해외 결제 한 달 100만 원 */
export const MONEY_EXAMPLE = { loan: 300_000_000, fx: 1_000_000 } as const;
/** 넣을 수 있는 금액(원) */
export const MONEY_MAX = { loan: 5_000_000_000, fx: 100_000_000 } as const;

const FX_CURRENCY: Partial<Record<MarketKey, string>> = { usdkrw: '달러', jpykrw: '엔화', eurkrw: '유로', cnykrw: '위안화' };

export interface MoneyLine {
  kind: 'loan' | 'fx';
  key: MarketKey;
  /** 한 달에 늘거나 주는 돈(원, 100원 단위). 음수면 준다 */
  delta: number;
  text: string;
  /** 어떤 움직임을 어떤 가정으로 바꿨는지 */
  basis: string;
}

/** '3억 원', '1억 5천만 원', '100만 원', '5,000원' */
export function amountText(won: number): string {
  const n = Math.round(won);
  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  const rest = n % 1e4;
  if (!eok && !man) return `${rest.toLocaleString('ko-KR')}원`;
  const manText = man ? (man % 1000 === 0 ? `${man / 1000}천만` : `${man.toLocaleString('ko-KR')}만`) : '';
  return `${[eok ? `${eok}억` : '', manText].filter(Boolean).join(' ')} 원`;
}

/** '약 6만 2,500원', '약 9,800원' (100원 단위로 반올림) */
export function wonText(won: number): string {
  const n = Math.round(Math.abs(won) / 100) * 100;
  const man = Math.floor(n / 1e4);
  const rest = n % 1e4;
  if (!man) return `약 ${rest.toLocaleString('ko-KR')}원`;
  return `약 ${man.toLocaleString('ko-KR')}만${rest ? ` ${rest.toLocaleString('ko-KR')}` : ''}원`;
}

/**
 * 숫자로 보면 지표에서 금액 줄을 만든다: 금리 하나(대출 이자), 환율 하나(해외 결제). 움직임이 없거나 금액이 0이면 그 줄은 없다.
 * 금리는 한 달 이자 = 잔액 × 금리 차(%p) ÷ 100 ÷ 12, 환율은 한 달 결제액 × (지금 ÷ 견준 값 − 1)
 */
export function moneyLines(markets: readonly InsightMarket[], amounts: { loan: number; fx: number }): MoneyLine[] {
  const out: MoneyLine[] = [];
  const loan = markets.find((m) => MONEY_LOAN_KEYS.includes(m.key) && insightChange(m)?.diff);
  const lc = loan && insightChange(loan);
  if (loan && lc && amounts.loan > 0) {
    const delta = Math.round((amounts.loan * lc.diff) / 100 / 12 / 100) * 100;
    const name = MARKET_SERIES[loan.key].name;
    const up = lc.diff > 0;
    if (delta)
      out.push({
        kind: 'loan',
        key: loan.key,
        delta,
        // 화면에 '대출'이라는 말을 쓰지 않는다(사용자 2026-12-01) → '3억 원을 빌렸다면'
        text: `${amountText(amounts.loan)}을 빌렸다면 한 달 이자가 ${wonText(delta)} ${up ? '늘어요' : '줄어요'}`,
        basis: `${josa(name, '이', '가')} ${lc.versus} ${Math.abs(lc.diff).toFixed(2)}%p ${up ? '올라' : '내려'} 변동금리에 그대로 붙는다고 보면`,
      });
  }
  const fx = markets.find((m) => MONEY_FX_KEYS.includes(m.key) && insightChange(m)?.diff);
  const fc = fx && insightChange(fx);
  if (fx && fc && fc.from && amounts.fx > 0) {
    const delta = Math.round((amounts.fx * (fc.to / fc.from - 1)) / 100) * 100;
    const up = fc.diff > 0;
    const name = MARKET_SERIES[fx.key].name;
    if (delta)
      out.push({
        kind: 'fx',
        key: fx.key,
        delta,
        text: `${FX_CURRENCY[fx.key]}로 한 달 ${amountText(amounts.fx)}어치 결제하면 ${wonText(delta)} ${up ? '더 들어요' : '덜 들어요'}`,
        basis: `${josa(name, '이', '가')} ${fc.versus} ${Math.abs(fc.pct).toFixed(1)}% ${up ? '올라' : '내려'} 그대로 이어진다고 보면`,
      });
  }
  return out;
}

/** 앵커 원고 '자금 한 줄'의 최소 금액(원). 한 달 이만큼이 안 되는 움직임은 귀로 들어도 뜻이 없어 넣지 않는다 */
export const FUND_LINE_MIN = 10_000;

/** 귀로 듣는 금액(앵커 원고): 10만 원 아래는 천 원, 그 위는 만 원 단위로 반올림해 '약 6만 3,000원', '약 13만 원' */
export function spokenWon(won: number): string {
  const n = Math.abs(won);
  const r = n < 100_000 ? Math.round(n / 1000) * 1000 : Math.round(n / 10_000) * 10_000;
  const man = Math.floor(r / 1e4);
  const rest = r % 1e4;
  if (!man) return `약 ${rest.toLocaleString('ko-KR')}원`;
  return `약 ${man.toLocaleString('ko-KR')}만${rest ? ` ${rest.toLocaleString('ko-KR')}원` : ' 원'}`;
}

/**
 * 앵커 원고 '자금 한 줄'(2026-12-09 사용자 '자금 한 줄부터 넣어봐'): Premium 앵커 브리핑에서 금리·환율이 움직인 이슈 끝에 앵커가 읽는 합쇼체 한 문장.
 * Free는 무슨 일인지까지, Premium은 그게 내 자산에 무슨 뜻인지까지. 계산은 moneyLines와 같다(예시 금액 3억 원·100만 원, AI 없이).
 * 듣기 쉽게 금액을 반올림하고(spokenWon), '돈'·'대출'이라는 말은 쓰지 않는다(2026-12-09·2026-12-01 사용자).
 * 한 달 1만 원이 안 되면 없다. 금리와 환율이 함께 움직였으면 큰 쪽 하나만
 */
export function fundLine(markets: readonly InsightMarket[]): string | null {
  const top = moneyLines(markets, MONEY_EXAMPLE)
    .filter((l) => Math.abs(l.delta) >= FUND_LINE_MIN)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  if (!top) return null;
  const up = top.delta > 0;
  const won = spokenWon(top.delta);
  if (top.kind === 'loan') {
    // 기준금리는 한 달 전 값과 견준다(insightChange): 동결한 날에도 앞서 바뀐 몫이 남을 수 있어 '최근 한 달 사이'를 붙인다
    const lead = top.key === 'base' ? `최근 한 달 사이 기준금리 ${up ? '인상' : '인하'}분이 변동금리에 그대로 붙는다고 보면` : `전달보다 ${up ? '오른' : '내린'} 금리가 그대로 붙는다고 보면`;
    return `${lead}, ${amountText(MONEY_EXAMPLE.loan)}을 빌린 경우 한 달 이자가 ${won} ${up ? '늘어나는' : '줄어드는'} 셈입니다.`;
  }
  return `지금 환율이 이어진다면, ${FX_CURRENCY[top.key]}로 한 달에 ${amountText(MONEY_EXAMPLE.fx)}어치를 결제할 때 직전 거래일보다 ${won}을 ${up ? '더' : '덜'} 내는 셈입니다.`;
}
// ── 이자 계산기(2026-12-01 사용자: 보통 대출이자 계산기처럼 갚는 방법·금액·기간·거치 기간·금리 → 한 달 갚을 돈·총 이자.
// 저장하지 않고 계산만 한다. 화면 글자에 '대출'이라는 말은 쓰지 않는다) ──

/** 이슈 분석 '숫자로 보면'에서 움직인 금리 하나(이자 계산기의 '금리가 0.25%p 오르면'과 미리 채우는 금리에 쓴다) */
export interface RateMove {
  key: MarketKey;
  /** 금리 차(%p). 오르면 양수 */
  diff: number;
  /** 지금 금리(%) */
  now: number;
  /** 그 금리가 실제로 빌린 돈에 붙는 금리인지(주담대·전세·신용). 기준금리면 false라 계산기 금리를 미리 채우지 않는다 */
  lending: boolean;
}

export function rateMove(markets: readonly InsightMarket[]): RateMove | null {
  const m = markets.find((x) => MONEY_LOAN_KEYS.includes(x.key) && insightChange(x)?.diff);
  const c = m && insightChange(m);
  if (!m || !c) return null;
  return { key: m.key, diff: c.diff, now: c.to, lending: m.key !== 'base' };
}

export type RepayMethod = 'level' | 'principal' | 'bullet';

/** 갚는 방법(보통 계산기와 같은 세 가지). 설명은 고른 방법 아래 한 줄 */
export const REPAY_METHODS: readonly { key: RepayMethod; label: string; hint: string }[] = [
  { key: 'level', label: '원리금 균등', hint: '원금과 이자를 합쳐 매달 같은 돈을 갚아요' },
  { key: 'principal', label: '원금 균등', hint: '원금을 똑같이 나눠 갚아 처음에 더 내고 점점 줄어요' },
  { key: 'bullet', label: '만기 일시', hint: '매달 이자만 내고 끝에 원금을 한 번에 갚아요' },
];

/** 넣을 수 있는 범위: 기간 최대 50년, 금리 최대 연 30% */
export const CALC_MAX = { months: 600, ratePct: 30 } as const;

export interface InterestInput {
  method: RepayMethod;
  /** 빌린 금액(원) */
  principal: number;
  /** 전체 기간(개월, 거치 기간 포함) */
  months: number;
  /** 거치 기간(개월): 이자만 내는 처음 몇 달. 만기 일시에는 쓰지 않는다 */
  grace: number;
  /** 연 금리(%) */
  ratePct: number;
}

export interface InterestResult {
  /** 원금을 갚기 시작한 첫 달에 갚을 돈(원리금 균등은 매달 같고, 원금 균등은 첫 달이 가장 많고, 만기 일시는 매달 이자) */
  monthly: number;
  /** 거치 기간에 매달 내는 이자(거치 기간이 없으면 null) */
  graceMonthly: number | null;
  /** 기간 내내 낸 이자 합 */
  totalInterest: number;
}

/** 넣은 값이 계산할 수 있는 범위인지. 아니면 null */
export function interestCalc(i: InterestInput): InterestResult | null {
  const { method, principal: p, months, ratePct } = i;
  const grace = method === 'bullet' ? 0 : i.grace;
  if (!(p > 0) || !Number.isInteger(months) || months < 1 || months > CALC_MAX.months) return null;
  if (!Number.isInteger(grace) || grace < 0 || grace >= months) return null;
  if (!(ratePct >= 0) || ratePct > CALC_MAX.ratePct) return null;
  const r = ratePct / 100 / 12;
  if (method === 'bullet') return { monthly: p * r, graceMonthly: null, totalInterest: p * r * months };
  const n = months - grace;
  const graceInterest = p * r * grace;
  const graceMonthly = grace > 0 ? p * r : null;
  if (method === 'level') {
    const pay = r === 0 ? p / n : (p * r * (1 + r) ** n) / ((1 + r) ** n - 1);
    return { monthly: pay, graceMonthly, totalInterest: graceInterest + pay * n - p };
  }
  // 원금 균등: 매달 원금 p/n + 남은 원금의 이자. 이자 합 = p·r·(n+1)/2
  return { monthly: p / n + p * r, graceMonthly, totalInterest: graceInterest + (p * r * (n + 1)) / 2 };
}

/** 큰 금액: 1억 이상은 만 원 단위로 '약 2억 2,800만 원', 그 아래는 wonText('약 146만 7,000원') */
export function bigWonText(won: number): string {
  const n = Math.abs(won);
  if (n < 1e8) return wonText(n);
  const man = Math.round(n / 1e4);
  const eok = Math.floor(man / 1e4);
  const rest = man % 1e4;
  return `약 ${eok}억${rest ? ` ${rest.toLocaleString('ko-KR')}만` : ''} 원`;
}
