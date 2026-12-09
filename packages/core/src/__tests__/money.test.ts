import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amountText, bigWonText, fundLine, interestCalc, MONEY_EXAMPLE, moneyLines, rateMove, spokenWon, wonText } from '../money';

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

test('귀로 듣는 금액: 10만 원 아래는 천 원, 위는 만 원 단위(2026-12-09 자금 한 줄)', () => {
  assert.equal(spokenWon(62_500), '약 6만 3,000원');
  assert.equal(spokenWon(-9_500), '약 1만 원');
  assert.equal(spokenWon(125_000), '약 13만 원');
  assert.equal(spokenWon(10_400), '약 1만 원');
});

test("자금 한 줄: 앵커가 읽는 합쇼체 한 문장, '돈'·'대출' 없이, 한 달 1만 원 아래면 없다(2026-12-09)", () => {
  const base = [{ key: 'base' as const, points: [{ date: '2026-10-30', value: 3.0 }, { date: '2026-11-30', value: 3.25 }] }];
  assert.equal(fundLine(base), '최근 한 달 사이 기준금리 인상분이 변동금리에 그대로 붙는다고 보면, 3억 원을 빌린 경우 한 달 이자가 약 6만 3,000원 늘어나는 셈입니다.');
  const mortgage = [{ key: 'mortgage' as const, points: [{ date: '2026-09', value: 4.98 }, { date: '2026-10', value: 4.88 }] }];
  assert.equal(fundLine(mortgage), '전달보다 내린 금리가 그대로 붙는다고 보면, 3억 원을 빌린 경우 한 달 이자가 약 2만 5,000원 줄어드는 셈입니다.');
  // 원·달러 1.5% 올랐다: 100만 원 × 1.5% = 1만 5,000원
  const fx = [{ key: 'usdkrw' as const, points: [{ date: '2026-11-27', value: 1400 }, { date: '2026-11-30', value: 1421 }] }];
  assert.equal(fundLine(fx), '지금 환율이 이어진다면, 달러로 한 달에 100만 원어치를 결제할 때 직전 거래일보다 약 1만 5,000원을 더 내는 셈입니다.');
  // 금리·환율이 함께 움직였으면 큰 쪽 하나
  assert.match(fundLine([...fx, ...base])!, /^최근 한 달 사이 기준금리/);
  // 작은 움직임(환율 1.0% → 9,500원, 금리 0.03%p → 7,500원)·움직임 없음·주가 지수는 없다
  assert.equal(fundLine([{ key: 'usdkrw', points: [{ date: '2026-11-27', value: 1330.0 }, { date: '2026-11-30', value: 1342.7 }] }]), null);
  assert.equal(fundLine([{ key: 'mortgage', points: [{ date: '2026-09', value: 4.98 }, { date: '2026-10', value: 5.01 }] }]), null);
  assert.equal(fundLine([{ key: 'kospi', points: [{ date: '2026-11-27', value: 4900 }, { date: '2026-11-30', value: 4600 }] }]), null);
  for (const m of [base, mortgage, fx]) assert.doesNotMatch(fundLine(m)!, /돈|대출/);
});
