import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefingOps, dayMoves, hasPast, lastUsSession, marketDayLines, marketDays, openingLabel, pastDays } from '../market-days';
import { krReleasesOn, withKnownReleases } from '../calendar';

const names = (start: string) => marketDays(start).map((d) => `${d.date.slice(5)} ${d.name}`);

test('투자자 날짜: 2026년 마지막 주는 배당 막차 → 배당락 → 마지막 거래일 → 휴장', () => {
  const days = marketDays('2026-12-28');
  assert.deepEqual(days.filter((d) => !d.follow).map((d) => `${d.date.slice(5)} ${d.name}`), ['12-28 배당 막차', '12-29 배당락', '12-30 마지막 거래일', '12-31 휴장']);
  // 신정은 연말 휴장에서 이어지는 날: 발표 일정이 있을 때 한 줄로만
  const second = days.find((d) => d.date === '2027-01-01')!;
  assert.equal(second.follow, true);
  assert.match(second.line, /신정 휴장, 다음 장은 1\/4 월 오전 10시/);
  // 다음 장은 새해 첫 거래일이라 10시
  assert.match(days.find((d) => d.kind === 'year_last')!.text[0]!, /1\/4 월 오전 10시/);
  // 사라·팔라는 말은 없다
  for (const d of days) assert.ok(!/사세요|파세요|매수 추천|추천/.test(d.text.join(' ')), d.name);
  // 대주주 기준은 확인한 해에만
  assert.ok(days[0]!.text.some((t) => t.includes('50억 원')));
});

test('투자자 날짜: 새해 첫 장, 석 달에 한 번 동시 만기, 미국 휴장과 서머타임', () => {
  assert.deepEqual(names('2027-01-04'), ['01-04 새해 첫 장']);
  assert.equal(openingLabel('2027-01-04'), '오전 10시');
  assert.equal(openingLabel('2027-01-05'), '오전 9시');
  assert.ok(names('2027-03-08').includes('03-11 동시 만기'));
  assert.ok(names('2027-03-15').includes('03-15 서머타임'));
  assert.ok(names('2027-01-18').some((n) => n.includes('미국 휴장')));
  // 아무것도 없는 주
  assert.deepEqual(names('2027-01-11'), []);
  // 국내도 쉬는 날의 미국 휴장은 두 번 말하지 않는다(신정)
  assert.ok(!marketDays('2026-12-28').some((d) => d.kind === 'us_closed'));
  assert.match(marketDayLines(marketDays('2027-01-04'))[0]!, /^1월 4일\(월\) 새해 첫 거래일, 오전 10시 개장$/);
});

test('지난 세 번 그날 코스피: 배당락·마지막 거래일·첫 거래일을 실제 거래일로 찾는다', () => {
  // 2024·2025년 끝 거래일만 있는 작은 자료
  const points = [
    ['2024-12-24', 100], ['2024-12-26', 100], ['2024-12-27', 99], ['2024-12-30', 98.01],
    ['2025-01-02', 98.01], ['2025-01-03', 100],
    ['2025-12-26', 100], ['2025-12-29', 102], ['2025-12-30', 101.8],
    ['2026-01-02', 104], ['2026-01-05', 105],
  ].map(([date, value]) => ({ date: date as string, value: value as number }));
  const moves = dayMoves(points);
  assert.deepEqual(pastDays('ex_dividend', moves, '2026-12-28').map((d) => d.date), ['2025-12-29', '2024-12-27']);
  assert.deepEqual(pastDays('year_last', moves, '2026-12-28').map((d) => d.date), ['2025-12-30', '2024-12-30']);
  assert.deepEqual(pastDays('year_first', moves, '2027-01-04').map((d) => d.date), ['2026-01-02', '2025-01-02']);
  assert.equal(pastDays('ex_dividend', moves, '2026-12-28')[0]!.pct.toFixed(1), '2.0');
  assert.ok(hasPast('ex_dividend') && !hasPast('dividend') && !hasPast('closed'));
});

test('미국 발표 일정: FRED에 아직 없는 2027년 날짜를 공식 일정으로 채우고, FRED에 있으면 그쪽을 믿는다', () => {
  assert.deepEqual(withKnownReleases([], '2027-01-04', 6), [{ id: 50, date: '2027-01-08' }]);
  assert.deepEqual(withKnownReleases([{ id: 50, date: '2027-01-13' }], '2027-01-04', 9).filter((r) => r.id === 50), [{ id: 50, date: '2027-01-13' }]);
  const list = withKnownReleases([{ id: 34, date: '2027-01-14' }], '2027-01-11', 6);
  assert.deepEqual(list.map((r) => r.date), [...list.map((r) => r.date)].sort());
  assert.deepEqual(list.map((r) => r.id).sort((a, b) => a - b), [9, 10, 34, 46]);
  assert.deepEqual(withKnownReleases([], '2026-12-07', 6), []);
  // 수출입 동향은 몇 월 것인지 이름에
  assert.equal(krReleasesOn('2027-01-01')[0]!.label, '한국 12월 수출입 동향');
});

test('브리핑 시장 운영 줄: 배당 막차·배당락·연말 휴장과 연휴를 앞둔 날', () => {
  assert.deepEqual(briefingOps('2026-12-27', 'pm'), ['올해 결산배당은 내일 산 주식까지(배당 기준일이 12월 말인 회사)']);
  assert.deepEqual(briefingOps('2026-12-28', 'am'), ['올해 결산배당은 오늘 산 주식까지(배당 기준일이 12월 말인 회사)']);
  assert.deepEqual(briefingOps('2026-12-29', 'am'), ['오늘 배당락, 오늘 산 주식부터 올해 결산배당 제외']);
  assert.deepEqual(briefingOps('2026-12-30', 'am'), ['올해 마지막 거래일, 다음 장은 1월 4일 월요일 오전 10시']);
  // 새해 첫 장 늦은 개장은 휴장 줄에 이미 있으니 한 번만
  assert.deepEqual(briefingOps('2026-12-30', 'pm'), ['내일 국내 증시 휴장(연말), 다음 장은 1월 4일 월요일 오전 10시']);
  assert.deepEqual(briefingOps('2026-12-31', 'am'), ['오늘 국내 증시 휴장(연말), 다음 장은 1월 4일 월요일 오전 10시']);
  assert.deepEqual(briefingOps('2027-02-05', 'pm'), ['월요일 국내 증시 휴장(설 연휴), 다음 장은 2월 10일 수요일 오전 9시']);
  assert.deepEqual(briefingOps('2027-01-05', 'am'), []);
});

test('출근길에도 내일 휴장을 알린다. 마지막 거래일·주말 앞날에는 되풀이하지 않는다(2026-12-27)', () => {
  assert.deepEqual(briefingOps('2026-12-24', 'am'), ['내일 국내 증시 휴장(성탄절), 다음 장은 12월 28일 월요일 오전 9시']);
  assert.equal(briefingOps('2026-12-30', 'am').filter((x) => /다음 장은/.test(x)).length, 1);
  assert.deepEqual(briefingOps('2027-01-08', 'am'), []);
  assert.ok(briefingOps('2027-05-12', 'am').some((x) => /내일 국내 증시 휴장\(부처님 오신 날\)/.test(x)));
});

test('출근길의 마지막 뉴욕 장: 밤사이면 없음, 월요일·미국 휴장 다음 날이면 그 요일(12-14 출근길 연습)', () => {
  assert.equal(lastUsSession('2026-12-15'), null);
  assert.equal(lastUsSession('2026-12-14'), '지난 금요일');
  // 12-25(금)는 미국도 쉬어 목요일 장이 마지막
  assert.equal(lastUsSession('2026-12-28'), '지난 목요일');
  assert.equal(lastUsSession('2027-01-04'), '지난 목요일');
});
