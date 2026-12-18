import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isIssueKind, linePath, monthEdge, ownCells, ownKeysOf, ownTitle } from '../issue';
import type { InsightMarket } from '../markets';
import type { UserContext } from '../context';

const ctx = (o: Record<string, string>): UserContext => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value, updatedAt: '2026-12-01' }]));

const jeonse: InsightMarket = {
  key: 'jeonse',
  points: [
    { date: '2026-04', value: 3.97 },
    { date: '2026-05', value: 4.05 },
    { date: '2026-10', value: 4.63 },
  ],
};
const usd: InsightMarket = {
  key: 'usdkrw',
  points: [1350, 1348, 1342.7, 1340, 1338, 1335, 1330, 1326.1].map((value, i) => ({ date: `2026-11-${String(20 + i).padStart(2, '0')}`, value })),
};
const kospi: InsightMarket = {
  key: 'kospi',
  points: [5683.8, 5300, 4915.68, 5000, 5200, 5300, 5400, 5518.27].map((value, i) => ({ date: `2026-11-${String(20 + i).padStart(2, '0')}`, value })),
};

test('사정 칸 고르는 차례: 신경 쓰는 부문 → 사는 집 → 대출 → 주식 시장', () => {
  assert.deepEqual(ownKeysOf(ctx({ focus: 'us_stock,loan', housing: 'jeonse' })), ['us_stock', 'jeonse']);
  assert.deepEqual(ownKeysOf(ctx({ housing: 'jeonse', loan: 'variable', stock: 'yes', stock_market: 'both' })), ['jeonse', 'loan', 'us_stock', 'kr_stock']);
  // 주식은 안 해요면 주식 칸 없음, 대출 없어요면 변동금리 칸 없음
  assert.deepEqual(ownKeysOf(ctx({ focus: 'kr_stock,loan', stock: 'no', loan: 'none' })), []);
  assert.deepEqual(ownKeysOf(ctx({ overseas_pay: 'often' })), ['fx']);
  assert.deepEqual(ownKeysOf({}), []);
});

test('전세 칸: 3억 원 기준 한 달 이자, 처음 달보다', () => {
  const [c] = ownCells(['jeonse'], [jeonse]);
  assert.equal(c?.label, '전세라면');
  assert.equal(c?.value, '+16.5');
  assert.equal(c?.unit, '만 원');
  assert.equal(c?.note, '3억 원 기준 한 달 이자 변화예요. 금리가 4월보다 0.66%p 올랐어요');
  assert.ok(!/대출/.test(`${c?.label}${c?.note}`));
});

test('미국 주식·국내 주식·해외 결제 칸은 일주일(거래일 다섯 날 앞)', () => {
  const cells = ownCells(['us_stock', 'kr_stock'], [usd, kospi]);
  assert.equal(cells[0]?.value, '−1.2');
  assert.equal(cells[0]?.unit, '%');
  assert.match(cells[0]!.note, /원·달러가 16\.6원 내렸어요$/);
  assert.equal(cells[1]?.label, '국내 주식이라면');
  assert.equal(cells[1]?.value, '+12.3');
  assert.match(cells[1]!.note, /한 달 고점까지 3\.0% 남았어요$/);
  const [fx] = ownCells(['fx'], [usd]);
  assert.equal(fx?.unit, '만 원');
  assert.equal(fx?.value, '−1.2');
});

test('칸은 두 개까지, 지표가 없으면 건너뛴다', () => {
  assert.equal(ownCells(['loan', 'us_stock', 'kr_stock'], [usd, kospi]).length, 2);
  assert.deepEqual(ownCells(['loan'], [usd]), []);
});

test('칸 제목 조사', () => {
  assert.equal(ownTitle([{ key: 'jeonse' }, { key: 'us_stock' }]), '전세·미국 주식으로 보면');
  assert.equal(ownTitle([{ key: 'jeonse' }]), '전세로 보면');
  assert.equal(ownTitle([{ key: 'loan' }]), '변동금리로 보면');
  assert.equal(ownTitle([{ key: 'fx' }]), '해외 결제로 보면');
});

test('유형·그래프 도우미', () => {
  assert.ok(isIssueKind('incident'));
  assert.ok(!isIssueKind('sports'));
  assert.equal(linePath([1], 10, 10), null);
  assert.equal(linePath([1, 2], 10, 10)?.d, 'M4.0 6.0 L6.0 4.0');
  assert.equal(monthEdge(kospi.points), null);
  assert.equal(monthEdge(usd.points), '한 달 중 가장 낮아요');
});

test('AI에 먼저 주는 시장 숫자 한 줄', async () => {
  const { marketFactLine } = await import('../issue');
  assert.equal(
    marketFactLine(kospi),
    '코스피(한국은행 ECOS, 그날 마감 값): 11월 27일 5,518.27, 전 거래일(11월 26일)보다 2.19% 높아요. 일주일 전(11월 22일) 4,915.68보다 12.3% 높아요.',
  );
  assert.equal(marketFactLine(jeonse), '은행 전세자금대출 금리(한국은행 ECOS, 월별): 10월 4.63%. 전달보다 0.58%p 높아요, 4월(3.97%)보다 0.66%p 높아요.');
  assert.equal(marketFactLine({ key: 'kospi', points: [{ date: '2026-12-01', value: 1 }] }), null);
});
