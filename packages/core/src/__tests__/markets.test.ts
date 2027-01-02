import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatChange, formatMarket, marketChange, marketPromptLine, MARKET_SERIES, parseEcos, parseFxClose, weekPoints, type ReportMarket } from '../markets';

test('ECOS 응답 읽기: 날짜·값만, 숫자가 아니면 버리고 날짜 순으로', () => {
  const json = {
    StatisticSearch: {
      list_total_count: 3,
      row: [
        { TIME: '20261117', DATA_VALUE: '4968.48' },
        { TIME: '20261116', DATA_VALUE: '5100.5' },
        { TIME: '2026111', DATA_VALUE: '1' },
        { TIME: '20261118', DATA_VALUE: '-' },
      ],
    },
  };
  assert.deepEqual(parseEcos(json), [{ date: '2026-11-16', value: 5100.5 }, { date: '2026-11-17', value: 4968.48 }]);
  assert.deepEqual(parseEcos({ RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } }), []);
  assert.deepEqual(parseEcos(null), []);
});

const kospi: ReportMarket = {
  key: 'kospi', name: '코스피', unit: '',
  points: [
    { date: '2026-11-13', value: 5290.53 },
    { date: '2026-11-16', value: 5100.5 },
    { date: '2026-11-17', value: 4968.48 },
    { date: '2026-11-20', value: 4869.96 },
    { date: '2026-11-23', value: 4708.54 },
  ],
};

test('한 주 등락: 앞 주 마지막 거래일 → 그 주 마지막 거래일', () => {
  assert.deepEqual(weekPoints(kospi, '2026-11-16').map((p) => p.date), ['2026-11-16', '2026-11-17', '2026-11-20']);
  const c = marketChange(kospi, '2026-11-16')!;
  assert.equal(c.from, 5290.53);
  assert.equal(c.to, 4869.96);
  assert.equal(formatChange('kospi', c).text, '▼ 7.9%');
  assert.equal(marketPromptLine(kospi, '2026-11-16'), '- kospi 코스피: 5,290.53 → 4,869.96 (7.9% 내렸어요)');
  // 앞 주 값이 없으면 그 주 첫 거래일과 견준다, 그 주 값이 없으면 null
  assert.equal(marketChange({ ...kospi, points: kospi.points.slice(1) }, '2026-11-16')!.from, 5100.5);
  assert.equal(marketChange(kospi, '2026-11-30'), null);
});

test('값·등락 글: 환율은 원, 금리는 %p, 바뀐 게 없으면 보합', () => {
  assert.equal(formatMarket('usdkrw', 1402.3), '1,402.3원');
  assert.equal(formatMarket('ktb3y', 3.05), '3.05%');
  assert.deepEqual(formatChange('ktb3y', { from: 2.97, to: 3.05, diff: 0.08, pct: 2.7 }), { arrow: '▲', text: '▲ 0.08%p', spoken: '0.08%p 올랐어요' });
  assert.equal(formatChange('usdkrw', { from: 1400, to: 1400.2, diff: 0.2, pct: 0.014 }).text, '보합');
});

test('이슈 글에서 지표 찾기: 앞에 나온 차례로 두 개까지', async () => {
  const { marketKeysFor } = await import('../markets');
  assert.deepEqual(marketKeysFor('코스닥 8% 급등, 코스피도 4.3% 올라'), ['kosdaq', 'kospi']);
  assert.deepEqual(marketKeysFor('원·달러 환율 1,340원대로 내려'), ['usdkrw']);
  assert.deepEqual(marketKeysFor('엔화 약세에 원·엔 환율 하락'), ['jpykrw']);
  assert.deepEqual(marketKeysFor('엔화 약세, 달러 강세에 환율 올라'), ['jpykrw', 'usdkrw']);
  assert.deepEqual(marketKeysFor('한국은행 기준금리 0.25%p 인상'), ['base']);
  assert.deepEqual(marketKeysFor('미국 연준 기준금리 동결'), []);
  assert.deepEqual(marketKeysFor('국고채 10년물 금리 급등'), ['ktb10y']);
  assert.deepEqual(marketKeysFor('국고채 금리 오르며 대출 금리 부담'), ['ktb3y', 'mortgage']);
  assert.deepEqual(marketKeysFor('전세대출 금리 인상'), ['jeonse']);
  assert.deepEqual(marketKeysFor('AI 데이터센터 착공'), []);
  // 미국 국채 금리에 우리 국고채 그래프를 달지 않는다(2027-01-01 '미 10년물' 이슈에 국고채 10년 그래프가 붙었다)
  assert.deepEqual(marketKeysFor('미 10년물 금리 5.07%로 상승, 10년물이 오르자 기술주 부담'), []);
  assert.deepEqual(marketKeysFor('미국 국채 금리 상승에 나스닥 하락'), []);
  assert.deepEqual(marketKeysFor('미국채 10년물 금리 급등에 원·달러 환율 올라'), ['usdkrw']);
  assert.deepEqual(marketKeysFor('미 국채 금리 급등에 국고채 3년물도 올라'), ['ktb3y']);
  assert.deepEqual(marketKeysFor('미국 10년물 따라 국고채 10년물도 상승'), ['ktb10y']);
  assert.deepEqual(marketKeysFor('10년물 금리 상승에 대출 금리 부담'), ['ktb10y', 'mortgage']);
});

test('이슈 분석 등락: 일별은 직전 거래일, 기준금리는 한 달 전, 월별은 전달과', async () => {
  const { insightChange, marketDateLabel } = await import('../markets');
  const kosdaq = { key: 'kosdaq' as const, points: [{ date: '2026-11-26', value: 655.71 }, { date: '2026-11-27', value: 708.99 }] };
  const c = insightChange(kosdaq)!;
  assert.equal(c.versus, '직전 거래일보다');
  assert.equal(c.pct.toFixed(2), '8.13');
  assert.equal(marketDateLabel(kosdaq), '11월 27일');
  const base = { key: 'base' as const, points: [{ date: '2026-10-28', value: 3 }, { date: '2026-11-26', value: 3.25 }, { date: '2026-11-27', value: 3.25 }] };
  assert.equal(insightChange(base)!.diff, 0.25);
  assert.equal(insightChange(base)!.versus, '한 달 전보다');
  const mortgage = { key: 'mortgage' as const, points: [{ date: '2026-09', value: 4.1 }, { date: '2026-10', value: 4.25 }] };
  assert.equal(insightChange(mortgage)!.versus, '전달보다');
  assert.equal(marketDateLabel(mortgage), '10월');
  assert.equal(insightChange({ key: 'kospi', points: [{ date: '2026-11-27', value: 1 }] }), null);
});

test('ECOS 월별 응답: YYYYMM → YYYY-MM', () => {
  assert.deepEqual(parseEcos({ StatisticSearch: { row: [{ TIME: '202610', DATA_VALUE: '4.25' }, { TIME: '202609', DATA_VALUE: '4.1' }] } }), [
    { date: '2026-09', value: 4.1 },
    { date: '2026-10', value: 4.25 },
  ]);
});

test('원/달러는 오후 3시 30분 종가 통계로, 마감 속보 제목도 같은 값으로 읽는다', () => {
  // 매매기준율(731Y001)은 앞 거래일 평균이라 '그날 마감'으로 쓰면 방향까지 뒤집힌다(2026-12-24)
  assert.equal(`${MARKET_SERIES.usdkrw.stat}/${MARKET_SERIES.usdkrw.item}`, '731Y003/0000003');
  assert.deepEqual(parseFxClose('[외환] 원/달러 환율 3.5원 내린 1,335.4원(15:30 기준가)'), { value: 1335.4, change: -3.5 });
  assert.deepEqual(parseFxClose('[외환] 원/달러 환율 22.1원 오른 1,344.4원(15:30 기준가)'), { value: 1344.4, change: 22.1 });
  assert.deepEqual(parseFxClose('[외환] 원/달러 환율 1,334.1원 보합(15:30 기준가)'), { value: 1334.1, change: 0 });
  for (const t of ['[외환] 원/달러 환율 1.2원 오른 1,340.1원(9:10 기준가)', '원/달러 환율 1,335.4원(15:30 기준가)', '원/달러 환율 300원 내린 1,335.4원(15:30 기준가)']) assert.equal(parseFxClose(t), null, t);
});

test('한국은행 분기 통계는 분기 이름 그대로 읽는다', () => {
  assert.deepEqual(parseEcos({ StatisticSearch: { row: [{ TIME: '2026Q3', DATA_VALUE: '1.1' }, { TIME: '2026Q2', DATA_VALUE: '0.6' }] } }), [{ date: '2026Q2', value: 0.6 }, { date: '2026Q3', value: 1.1 }]);
});
