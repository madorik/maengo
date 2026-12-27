import assert from 'node:assert/strict';
import { test } from 'node:test';
import { branchVerdict, parseIndexRows, reachSpots, reachText, printsOf, recordHow, recordLine, recordsOf, recordVerdict, sectorSpots, sideOf, splitMode, spotLines, type PathRecords, type SidedRelease, type Vintage } from '../event-record';
import { plusDays } from '../calendar';

const row = (date: string, from: string, value: number, to = '9999-12-31'): Vintage => ({ date, from, to, value });

test('갈래 기준: 직전 값이면 높고 낮음, 늘고 줄면 부호, 의사록은 금리, 시장 예상이 기준이면 기록 없음', () => {
  assert.equal(splitMode('kr_cpi', ['2.7%보다 높으면', '2.7%보다 낮으면'], [{ value: '2.7%' }]), 'versus');
  assert.equal(splitMode('us_cpi', ['예상 2.8%보다 높으면', '예상 2.8%보다 낮으면'], [{ value: '2.7%' }]), null);
  // 고용은 예상이라는 말 없이 예상치를 쓴다: 직전 값과 다르면 예상치다
  assert.equal(splitMode('us_jobs', ['5만 명보다 많으면', '5만 명보다 적으면'], [{ value: '11만 9,000명' }]), null);
  assert.equal(splitMode('us_jobs', ['11만 9,000명보다 많으면', '11만 9,000명보다 적으면'], [{ value: '11만 9,000명' }]), 'versus');
  assert.equal(splitMode('kr_activity', ['11월 생산이 다시 늘면', '두 달째 줄면'], [{ value: '2.1% 감소' }]), 'sign');
  assert.equal(splitMode('minutes', ['더 올리자는 뜻이 강하면', '멈추자는 뜻이 강하면'], undefined), 'rate');
  assert.equal(splitMode('fomc', undefined, undefined), null);
  assert.deepEqual([sideOf('versus', 2.8, 2.7), sideOf('versus', 2.6, 2.7), sideOf('versus', 2.7, 2.7), sideOf('sign', -0.3, 1), sideOf('sign', 0, 1)], [0, 1, null, 1, null]);
});

test('처음 발표된 값으로 가른다: 뒤에 고친 값은 쓰지 않고, 자료 맨 앞의 달은 뺀다', () => {
  const rows = [
    row('2026-01-01', '2026-02-01', 100), row('2026-02-01', '2026-02-01', 101),
    // 3월 값은 4월 5일에 103으로 나왔다가 5월에 101.5로 고쳐졌다
    row('2026-03-01', '2026-04-05', 103, '2026-05-04'), row('2026-03-01', '2026-05-05', 101.5),
    row('2026-04-01', '2026-05-05', 102),
  ];
  assert.deepEqual(printsOf(rows, 'diff'), [
    { on: '2026-04-05', value: 2, prev: 1 },
    { on: '2026-05-05', value: 0.5, prev: 0.5 },
  ]);
  assert.deepEqual(printsOf(rows, 'mom').map((p) => p.value), [2, 0.5]);
  assert.deepEqual(printsOf([], 'yoy'), []);
});

test('갈래별 지난 기록: 다음 장으로 세고, 여덟 번이 안 되면 없고, 그 주부터는 보지 않는다', () => {
  // 하루 걸러 오르고 내리는 장 200일
  const days = Array.from({ length: 200 }, (_, i) => ({ date: plusDays('2026-01-01', i), pct: i % 2 ? 1 : -1 }));
  const releases: SidedRelease[] = Array.from({ length: 20 }, (_, i) => ({ on: plusDays('2026-01-02', i * 6), side: i < 9 ? 0 : i < 16 ? 1 : null }));
  const rs = recordsOf(releases, true, days, days, '2026-07-01')!;
  // 1월 2일(뒤 1일) 다음 날은 1월 3일(내림)
  assert.deepEqual(rs[0], { of: 9, kospi: 0, mid: -1, semi: 0 });
  assert.equal(rs[1], null); // 일곱 번
  assert.deepEqual(recordsOf(releases, false, days, days, '2026-07-01')![0], { of: 9, kospi: 9, mid: 1, semi: 9 });
  // 반도체 자료가 그날들을 다 채우지 못하면 코스피만
  assert.equal(recordsOf(releases, true, days, days.slice(20), '2026-07-01')![0]!.semi, undefined);
  assert.equal(recordsOf(releases, true, days, days, '2026-01-20'), undefined);
});

test('기록 줄과 두 갈래 견줌: 비율이 30%p 넘게 벌어져야 다르다고 말한다', () => {
  const a = { of: 15, kospi: 11, mid: 0.4, semi: 10 };
  assert.equal(recordLine(a), '지난 3년 15번 중 코스피 11번, 반도체 10번 상승');
  assert.equal(recordLine({ of: 12, kospi: 7, mid: 0.1 }, recordHow('minutes', 1)), '지난 3년 금리가 내린 12번 중 코스피 7번 상승');
  assert.match(recordVerdict([a, { of: 14, kospi: 9, mid: 0.9 }] as PathRecords), /비슷함/);
  assert.match(recordVerdict([a, { of: 14, kospi: 4, mid: -0.5 }] as PathRecords), /^앞 갈래/);
  assert.match(recordVerdict([a, null]), /모자라/);
  assert.equal(branchVerdict({ of: 9, kospi: 8, mid: 0.6, semi: 9 }), '코스피는 대체로 올랐음, 반도체는 대체로 올랐음');
  assert.equal(branchVerdict({ of: 20, kospi: 12, mid: 0.2 }), '코스피는 오를 때도 내릴 때도 있었음');
  assert.match(reachText('us_cpi')!, /은행·보험은 덜 흔들린다/);
  assert.equal(reachText(null), undefined);
});

test('업종 위치: 공공데이터 답에서 세 날의 지수로', () => {
  const json = (v: number) => ({ response: { body: { items: { item: [{ basDt: '20261223', idxNm: 'KRX 반도체', clpr: String(v) }, { basDt: '20261223', idxNm: '알 수 없음', clpr: '0' }] } } } });
  const [now, m1, m3] = [parseIndexRows(json(90)), parseIndexRows(json(80)), parseIndexRows(json(120))];
  assert.equal(now[0]!.date, '2026-12-23');
  assert.deepEqual(sectorSpots(now, m1, m3), [{ name: '반도체', m1: 12.5, m3: -25 }]);
  assert.deepEqual(spotLines([{ name: '반도체', m1: 12.5, m3: -25 }]), ['반도체: 한 달 +13%, 석 달 −25%']);
  assert.deepEqual(parseIndexRows({}), []);
  assert.equal(reachSpots('kr_trade', [{ name: '반도체', m1: 12.5, m3: -25 }, { name: '은행', m1: 1, m3: 1 }]), '반도체: 한 달 +13%, 석 달 −25%');
  assert.equal(reachSpots('kr_trade', undefined), undefined);
});
