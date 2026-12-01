import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amountText, bigWonText, interestCalc, MONEY_EXAMPLE, moneyLines, parseManwon, rateMove, wonText } from '../money';

test('금액 글자', () => {
  assert.equal(amountText(300_000_000), '3억 원');
  assert.equal(amountText(150_000_000), '1억 5천만 원');
  assert.equal(amountText(1_000_000), '100만 원');
  assert.equal(amountText(25_300_000), '2,530만 원');
  assert.equal(wonText(62_500), '약 6만 2,500원');
  assert.equal(wonText(-9_840), '약 9,800원');
  assert.equal(wonText(50_000), '약 5만원');
});

test('금리: 잔액 × 금리 차 ÷ 12, 환율: 결제액 × 등락률', () => {
  const lines = moneyLines(
    [
      { key: 'kospi', points: [{ date: '2026-11-27', value: 4900 }, { date: '2026-11-30', value: 4915 }] },
      { key: 'base', points: [{ date: '2026-10-30', value: 3.0 }, { date: '2026-11-26', value: 3.25 }, { date: '2026-11-30', value: 3.25 }] },
      { key: 'usdkrw', points: [{ date: '2026-11-27', value: 1330.0 }, { date: '2026-11-30', value: 1342.7 }] },
    ],
    MONEY_EXAMPLE,
  );
  assert.equal(lines.length, 2);
  assert.equal(lines[0]!.text, '3억 원을 빌렸다면 한 달 이자가 약 6만 2,500원 늘어요'); // 3억 × 0.25% ÷ 12
  assert.match(lines[0]!.basis, /^한국은행 기준금리가 한 달 전보다 0\.25%p 올라/);
  assert.equal(lines[1]!.delta, 9500); // 100만 × (1342.7/1330 − 1) = 9,548 → 9,500
  assert.equal(lines[1]!.text, '달러로 한 달 100만 원어치 결제하면 약 9,500원 더 들어요');
  assert.match(lines[1]!.basis, /^원·달러 환율이 직전 거래일보다 1\.0% 올라/);
});

test('움직임이 없거나 금액이 0이면 그 줄은 없다', () => {
  const flat = [{ key: 'mortgage' as const, points: [{ date: '2026-09', value: 4.98 }, { date: '2026-10', value: 4.98 }] }];
  assert.deepEqual(moneyLines(flat, MONEY_EXAMPLE), []);
  const down = [{ key: 'mortgage' as const, points: [{ date: '2026-09', value: 4.98 }, { date: '2026-10', value: 4.88 }] }];
  assert.equal(moneyLines(down, { loan: 0, fx: 0 }).length, 0);
  assert.equal(moneyLines(down, { loan: 200_000_000, fx: 0 })[0]!.text, '2억 원을 빌렸다면 한 달 이자가 약 1만 6,700원 줄어요');
});

test('넣은 금액(만 원 단위) 다듬기', () => {
  assert.equal(parseManwon('30,000', 5e9), 300_000_000);
  assert.equal(parseManwon('100', 1e8), 1_000_000);
  assert.equal(parseManwon('-5', 1e8), 0);
  assert.equal(parseManwon('abc', 1e8), 0);
  assert.equal(parseManwon('9999999', 1e8), 1e8);
});

test('이자 계산기: 원리금 균등·원금 균등·만기 일시', () => {
  // 3억 원, 30년(360개월), 연 4.2%: 원리금 균등 한 달 약 146만 7,100원
  const level = interestCalc({ method: 'level', principal: 300_000_000, months: 360, grace: 0, ratePct: 4.2 })!;
  assert.equal(Math.round(level.monthly), 1_467_052);
  assert.equal(wonText(level.monthly), '약 146만 7,100원');
  assert.equal(bigWonText(level.totalInterest), '약 2억 2,814만 원');
  // 원금 균등: 첫 달 = 3억/360 + 3억×0.35% = 83만 3,333 + 105만
  const principal = interestCalc({ method: 'principal', principal: 300_000_000, months: 360, grace: 0, ratePct: 4.2 })!;
  assert.equal(Math.round(principal.monthly), 1_883_333);
  assert.equal(Math.round(principal.totalInterest), 189_525_000); // 3억 × 0.0035 × 361 / 2
  // 만기 일시: 매달 이자만, 거치 기간은 쓰지 않는다
  const bullet = interestCalc({ method: 'bullet', principal: 100_000_000, months: 24, grace: 6, ratePct: 6 })!;
  assert.equal(Math.round(bullet.monthly), 500_000);
  assert.equal(bullet.graceMonthly, null);
  assert.equal(Math.round(bullet.totalInterest), 12_000_000);
});

test('이자 계산기: 거치 기간·금리 0%·잘못된 값', () => {
  const g = interestCalc({ method: 'level', principal: 120_000_000, months: 120, grace: 12, ratePct: 5 })!;
  assert.equal(Math.round(g.graceMonthly!), 500_000); // 거치 기간엔 이자만
  const zero = interestCalc({ method: 'level', principal: 12_000_000, months: 12, grace: 0, ratePct: 0 })!;
  assert.equal(zero.monthly, 1_000_000);
  assert.equal(zero.totalInterest, 0);
  assert.equal(interestCalc({ method: 'level', principal: 0, months: 12, grace: 0, ratePct: 4 }), null);
  assert.equal(interestCalc({ method: 'level', principal: 1e8, months: 12, grace: 12, ratePct: 4 }), null);
  assert.equal(interestCalc({ method: 'level', principal: 1e8, months: 12, grace: 0, ratePct: 31 }), null);
  assert.equal(interestCalc({ method: 'level', principal: 1e8, months: 601, grace: 0, ratePct: 4 }), null);
});

test('움직인 금리: 기준금리는 미리 채우지 않는다', () => {
  const base = rateMove([{ key: 'base', points: [{ date: '2026-10-30', value: 3.0 }, { date: '2026-11-26', value: 3.25 }] }])!;
  assert.equal(base.diff, 0.25);
  assert.equal(base.lending, false);
  const mortgage = rateMove([{ key: 'mortgage', points: [{ date: '2026-09', value: 4.1 }, { date: '2026-10', value: 4.2 }] }])!;
  assert.equal(mortgage.lending, true);
  assert.equal(mortgage.now, 4.2);
  assert.equal(rateMove([{ key: 'kospi', points: [{ date: '2026-11-27', value: 4900 }, { date: '2026-11-30', value: 4915 }] }]), null);
});
