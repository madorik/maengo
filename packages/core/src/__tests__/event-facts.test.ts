import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bareCondition, eventWeight, indicatorOf, krGdpLast, krLast, lastText, moveLabel, pastReleases, reactionOf, reactsAt, splitFor, watchFits } from '../event-facts';
import { fredLast, rateMove, type FredObs } from '../expect-prev';

test('일정 이름에서 지표를 안다: 나라가 다르면 다른 지표, 쉼표 뒤 말은 보지 않는다', () => {
  assert.equal(indicatorOf('한국 산업활동동향, 소비 둔화에 회복 갈림길'), 'kr_activity');
  assert.equal(indicatorOf('한국 지난달 수출입 동향 발표(오전 9시)'), 'kr_trade');
  assert.equal(indicatorOf('미국 GDP·PCE 물가, 소비 버틸까'), 'us_gdp_pce');
  assert.equal(indicatorOf('미국 FOMC 의사록, 추가 인상 단서'), 'minutes');
  assert.equal(indicatorOf('중국 소비자물가, 수출 부담'), null);
  assert.equal(indicatorOf('정부 예산안, 수출 지원'), null);
});

test('승부처 무게: 금리 결정·미국 물가·고용이 앞, 국내 물가·산업활동은 뒤, 수출은 그 사이', () => {
  const w = (t: string) => eventWeight(t);
  assert.ok(w('FOMC 금리 결정') > w('미국 소비자물가(CPI) 발표'));
  assert.ok(w('미국 고용보고서 발표') > w('한국 지난달 수출입 동향 발표'));
  assert.ok(w('한국 지난달 수출입 동향 발표') > w('FOMC 의사록 공개') && w('FOMC 의사록 공개') > w('한국 소비자물가동향'));
  assert.ok(w('삼성전자 4분기 잠정 실적 발표') > w('정부 예산안 표결'));
});

test('국내 직전 값: 이번에 나오는 달의 앞 달만, 없으면 비운다', () => {
  const cpi = [{ date: '2025-11', value: 100 }, { date: '2026-11', value: 102.7 }];
  // 12/31 발표는 12월분 → 직전은 11월
  // 12-31 발표부터 2025년 기준 새 지수: 11월이 2.7%에서 2.8%로(옛 지수로 계산한 2.7%와 견주지 않는다)
  const cpiLast = krLast('kr_cpi', '2026-12-31', cpi)!;
  assert.deepEqual(cpiLast, { value: '2.8%', basis: '전년 대비', period: '11월', note: '새 지수 기준' });
  assert.equal(lastText(cpiLast), '11월 2.8%(전년 대비, 새 지수 기준)');
  assert.deepEqual(splitFor('kr_cpi', [cpiLast], { date: '2026-12-31' }), ['2.8%보다 높으면', '2.8%보다 낮으면']);
  // 2월 초 발표는 1월분 → 직전 12월 값이 없으면 묵은 값을 붙이지 않는다
  assert.equal(krLast('kr_cpi', '2027-02-02', cpi), undefined);
  const activity = krLast('kr_activity', '2026-12-30', [{ date: '2026-09', value: 100 }, { date: '2026-10', value: 97.9 }])!;
  assert.equal(lastText(activity), '10월 2.1% 감소(전월 대비)');
});

test('갈래의 기준 숫자: 직전 값, 같은 기준의 예상이 있으면 예상', () => {
  const cpi = [{ value: '2.7%', basis: '전년 대비', period: '11월' }];
  assert.deepEqual(splitFor('kr_cpi', cpi, { date: '2026-12-31' }), ['2.7%보다 높으면', '2.7%보다 낮으면']);
  assert.deepEqual(splitFor('us_cpi', cpi, { date: '2027-01-13', expect: '전년 대비 2.8% 상승' }), ['예상 2.8%보다 높으면', '예상 2.8%보다 낮으면']);
  // 전월 대비 예상을 전년 대비 직전 값과 섞지 않는다
  assert.deepEqual(splitFor('us_cpi', cpi, { date: '2027-01-13', expect: '전월 대비 0.2% 상승' }), ['2.7%보다 높으면', '2.7%보다 낮으면']);
  assert.deepEqual(splitFor('kr_activity', [{ value: '2.1% 감소', basis: '전월 대비', period: '10월' }], { date: '2026-12-30' }), ['11월 생산이 다시 늘면', '두 달째 줄면']);
  assert.deepEqual(splitFor('kr_trade', [{ value: '100.2% 증가', basis: '전년 대비' }], { date: '2027-01-01' }), ['증가율이 100.2%보다 높으면', '100.2%보다 낮으면']);
  assert.deepEqual(splitFor('minutes', undefined, { date: '2026-12-31', rateMove: 'up' }), ['더 올리자는 뜻이 강하면', '멈추자는 뜻이 강하면']);
  assert.deepEqual(splitFor('us_retail', [{ value: '0.0%', basis: '전월 대비' }], { date: '2027-01-15' }), ['소비가 다시 늘면', '줄어들면']);
  assert.deepEqual(splitFor('us_ppi', [{ value: '0.1% 하락', basis: '전월 대비' }], { date: '2027-01-14' }), ['물가가 다시 오르면', '또 내리면']);
  assert.equal(splitFor('bok', [{ name: '지금 금리', value: '3.25%' }], { date: '2027-01-14' }), undefined);
  assert.equal(splitFor(null, undefined, { date: '2027-01-14' }), undefined);
  for (const k of ['us_cpi', 'us_jobs', 'us_retail', 'kr_activity', 'kr_trade'] as const)
    for (const v of ['12.3%', '3.1% 감소', '11만 9,000명', '2만 명 감소']) for (const s of splitFor(k, [{ value: v }], { date: '2027-01-08' }) ?? []) assert.ok(s.length <= 20, s);
});

test('무엇보다인지 모르는 조건을 찾는다', () => {
  assert.ok(bareCondition('예상보다 강하면') && bareCondition('낮으면') && bareCondition('수출이 강하면'));
  assert.ok(!bareCondition('2.7%보다 높으면') && !bareCondition('집행안이 나오면'));
  assert.ok(!bareCondition('예상보다 높으면', '전년 대비 2.8% 상승'));
});

test('우리 증시에 반영되는 때: 장 전 발표는 그날, 휴장이면 다음 장(새해 첫 장은 10시), 밤 발표는 다음 날', () => {
  assert.deepEqual(reactsAt({ date: '2026-12-30', title: '한국 산업활동동향 발표(오전 8시)', source: 'calendar' }), { date: '2026-12-30', when: 'open', label: '오전 9시' });
  assert.deepEqual(reactsAt({ date: '2026-12-31', title: '한국 소비자물가동향 발표(오전 8시)', source: 'calendar' }), { date: '2027-01-04', when: 'open', label: '오전 10시' });
  assert.deepEqual(reactsAt({ date: '2027-01-01', title: '한국 지난달 수출입 동향 발표(오전 9시)', source: 'calendar' }), { date: '2027-01-04', when: 'open', label: '오전 10시' });
  assert.equal(reactsAt({ date: '2027-01-08', title: '미국 고용보고서 발표(한국 시간 밤 10시 30분)', source: 'calendar' })?.date, '2027-01-11');
});

test('지난 발표 뒤 코스피: 처음 열린 장의 등락 셋, 열두 번이 넘으면 크게 움직인 횟수도', () => {
  const moves = [{ date: '2026-10-01', pct: 1.95 }, { date: '2026-10-02', pct: 0.1 }, { date: '2026-11-02', pct: 2.24 }, { date: '2026-12-01', pct: 1.21 }];
  // 11/1은 일요일이라 다음 장
  const r = reactionOf(pastReleases('kr_trade', '2026-12-28'), moves, '2026-12-28')!;
  assert.deepEqual(r.days.map((d) => d.date), ['2026-12-01', '2026-11-02', '2026-10-01']);
  assert.equal(r.of, undefined);
  // 셋이 안 되면 보이지 않는다
  assert.equal(reactionOf(pastReleases('kr_trade', '2026-12-28'), moves.slice(2), '2026-12-28'), undefined);
  // 평소의 1.5배 넘게 움직인 횟수: 평소 0.5%씩 움직이다 매달 첫 거래일에만 1% 움직인 두 해
  const long = Array.from({ length: 730 }, (_, i) => new Date(Date.UTC(2024, 11, 1 + i)).toISOString().slice(0, 10)).map((date) => ({ date, pct: date.endsWith('-01') ? 1 : 0.5 }));
  const two = reactionOf(pastReleases('kr_trade', '2026-12-01'), long, '2026-12-01')!;
  assert.ok(two.of! >= 12 && two.big === two.of);
  // 미국 밤 발표는 그날이 아니라 다음 거래일부터
  assert.equal(pastReleases('us_cpi', '2026-12-28', ['2026-12-10']).after, true);
  assert.deepEqual([moveLabel(1.21), moveLabel(-0.44), moveLabel(0.02)], ['+1.2%', '−0.4%', '0.0%']);
});

test('볼 숫자는 그 일정의 지표만', () => {
  assert.ok(!watchFits('한국 산업활동동향, 회복', '소비자심리지수'));
  assert.ok(watchFits('한국 소비자물가, 생활비', '소비자물가 시장 예상'));
  assert.ok(watchFits('한국 산업활동동향, 회복', '국고채 3년'));
  assert.ok(watchFits('정부 예산안, 확장 재정', '수출'));
  assert.ok(!watchFits('미국 FOMC 의사록, 금리 부담', 'S&P500 지난주'));
});

test('미국 직전 값과 금리 방향: FRED 관측으로', async () => {
  const month = (n: number) => new Date(Date.UTC(2026, 10 - n, 1)).toISOString().slice(0, 10);
  const obs: FredObs[] = Array.from({ length: 14 }, (_, n) => ({ date: month(n), value: n === 0 ? 102.7 : 100 }));
  assert.deepEqual(await fredLast('cpi', async () => obs), { value: '2.7%', basis: '전년 대비', period: '11월' });
  assert.deepEqual(await fredLast('jobs', async () => [{ date: '2026-11-01', value: 1119 }, { date: '2026-10-01', value: 1000 }]), { value: '11만 9,000명', basis: '늘어난 일자리', period: '11월' });
  assert.equal(await fredLast('cpi', async () => []), undefined);
  assert.equal(rateMove([{ date: 'c', value: 4.25 }, { date: 'b', value: 4.25 }, { date: 'a', value: 4 }]), 'up');
  assert.equal(rateMove([{ date: 'b', value: 4 }, { date: 'a', value: 4 }]), undefined);
});

test('국내 성장률 속보: 이름을 알아보고, 직전 값은 바로 앞 분기의 전 분기 대비(2027-01-21부터)', () => {
  assert.equal(indicatorOf('한국 4분기·연간 성장률(GDP) 속보 발표(오전 8시)'), 'kr_gdp');
  assert.equal(indicatorOf('한국 GDP, 두 분기째 성장할까'), 'kr_gdp');
  for (const t of ['미국 GDP 속보', '한국은행 내년 성장률 전망 발표', '한국 1분기 GDP 잠정치 발표', '중국 4분기 성장률 발표']) assert.notEqual(indicatorOf(t), 'kr_gdp', t);
  const points = [{ date: '2026Q2', value: 0.6 }, { date: '2026Q3', value: 1.1 }];
  assert.deepEqual(krGdpLast('2027-01-21', points), { value: '1.1%', basis: '전 분기 대비', period: '3분기' });
  assert.equal(krGdpLast('2027-04-22', points), undefined);
  assert.deepEqual(krGdpLast('2027-04-22', [...points, { date: '2026Q4', value: -0.1 }]), { value: '0.1% 감소', basis: '전 분기 대비', period: '4분기' });
});

test('일본은행 지난 회의: 우리 장 가운데 나와 그날 장부터 본다, 앞으로의 날은 표가 지나면서 저절로', () => {
  const p = pastReleases('boj', '2027-01-22');
  assert.equal(p.after, false);
  assert.equal(p.dates.at(-1), '2026-12-18');
  assert.equal(p.dates.length, 24);
  assert.equal(pastReleases('boj', '2027-01-25').dates.at(-1), '2027-01-22');
});

test('‘한국 12월 수출 발표’도 수출 지표로 알아본다(12-27 오후 연습: 못 알아봐 휘발유값 이슈에 그대로 붙었다)', async () => {
  const { indicatorOf: of } = await import('../event-facts');
  for (const t of ['한국 12월 수출 발표', '12월 수출', '국내 수출 통계']) assert.equal(of(t), 'kr_trade', t);
  assert.notEqual(of('삼성전자 수출 발표'), 'kr_trade');
});
