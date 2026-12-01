import { insightChange, MARKET_SERIES, type InsightMarket, type MarketKey } from './markets';
import { josa } from './util/josa';

// 내 돈으로 바꿔 알려 주기(2026-12-01 사용자: 결제할 이유 3번). 오늘의 이슈 분석 '숫자로 보면'에 나온 금리·환율 움직임을
// '대출 3억 원이면 한 달 이자가 약 6만 2,500원 늘어요'처럼 금액으로 바꾼다. 이자·환전만(주식 손익은 하지 않는다, 2026-11-28 결정).
// Free는 예시 금액(MONEY_EXAMPLE), Premium은 상세에서 원하는 사람만 넣은 내 금액(그 기기에만 저장, 서버·AI로 보내지 않는다). 계산은 AI 없이.
// 금리는 '변동금리에 그대로 붙는다고 보면'처럼 가정을 함께 적는다(실제 이자는 대출마다 다르다).

export const MONEY_LOAN_KEYS: readonly MarketKey[] = ['base', 'mortgage', 'jeonse', 'credit'];
export const MONEY_FX_KEYS: readonly MarketKey[] = ['usdkrw', 'jpykrw', 'eurkrw', 'cnykrw'];
/** Free 예시 금액: 대출 잔액 3억 원, 해외 결제 한 달 100만 원 */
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
        text: `대출 ${amountText(amounts.loan)}이면 한 달 이자가 ${wonText(delta)} ${up ? '늘어요' : '줄어요'}`,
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

/** 넣은 금액 다듬기: 만 원 단위 글을 원으로, 0~상한. 숫자가 아니면 0 */
export function parseManwon(input: string, max: number): number {
  const n = Number(input.replace(/[,\s]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.round(n) * 10_000);
}
