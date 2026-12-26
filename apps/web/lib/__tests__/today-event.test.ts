import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WeekEvent } from '../issue-view';
import { eventClock, nextEvent, todayEvent, watchClock } from '../today-event';

const ev = (o: Partial<WeekEvent> & { index: number }): WeekEvent => ({ start: '2026-12-14', date: '2026-12-19', title: '일정', on: false, open: true, ...o });
/** KST 날짜·시각 → Date */
const kst = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);

test('발표 시각: 발표 일정 표에서 온 일정만 안다, 겨울은 밤 10:30·새벽 4시, 서머타임엔 한 시간 당겨진다', () => {
  assert.deepEqual(eventClock({ date: '2026-12-19', title: '미국 소비자물가(CPI)', source: 'calendar' }), { text: '22:30', min: 1350 });
  assert.deepEqual(eventClock({ date: '2026-12-11', title: '미국 FOMC 기준금리 결정', source: 'calendar' }), { text: '04:00', min: 240 });
  assert.deepEqual(eventClock({ date: '2026-07-14', title: '미국 소비자물가(CPI)', source: 'calendar' }), { text: '21:30', min: 1290 });
  assert.deepEqual(eventClock({ date: '2026-07-30', title: '미국 FOMC 기준금리 결정', source: 'calendar' }), { text: '03:00', min: 180 });
  assert.deepEqual(eventClock({ date: '2026-12-19', title: '한국은행 기준금리 결정', source: 'calendar' }), { text: '오전', min: 600 });
  // 소식·브리핑 확인거리에서 온 일정은 시각을 모른다(제목에 CPI가 있어도)
  assert.equal(eventClock({ date: '2026-12-19', title: '미국 소비자물가(CPI)', source: 'news' }), undefined);
  assert.equal(eventClock({ date: '2026-12-19', title: '일본은행 금리 결정', source: 'calendar' }), undefined);
});

test('서머타임 경계: 3월 둘째 일요일(2026-03-08)부터, 11월 첫째 일요일(2026-11-01) 전까지', () => {
  const jobs = (date: string) => eventClock({ date, title: '미국 고용보고서', source: 'calendar' })?.text;
  assert.equal(jobs('2026-03-06'), '22:30');
  assert.equal(jobs('2026-03-09'), '21:30');
  assert.equal(jobs('2026-10-30'), '21:30');
  assert.equal(jobs('2026-11-02'), '22:30');
});

test('오늘 일정: 오늘 결과가 아직인 일정만, 없으면 null', () => {
  const now = kst('2026-12-19', '08:00');
  assert.equal(todayEvent([], now), null);
  // 다른 날·결과 나온 일정(open false)은 뺀다
  assert.equal(todayEvent([ev({ index: 0, date: '2026-12-20' }), ev({ index: 1, open: false })], now), null);
  assert.equal(todayEvent([ev({ index: 2 })], now)?.index, 2);
});

test('오늘 일정: 여럿이면 앞으로 올 이른 시각 먼저, 시각을 모르는 일정은 그 뒤, 이미 지난 시각은 맨 뒤', () => {
  const morning = ev({ index: 0, clock: { text: '오전', min: 600 } });
  const night = ev({ index: 1, clock: { text: '22:30', min: 1350 } });
  const unknown = ev({ index: 2 });
  assert.equal(todayEvent([unknown, night, morning], kst('2026-12-19', '08:00'))?.index, 0);
  // 오전이 지났고(10:30) 밤 일정이 남았으면 밤 일정
  assert.equal(todayEvent([unknown, night, morning], kst('2026-12-19', '10:30'))?.index, 1);
  // 시각 아는 일정이 모두 지났으면 시각 모르는 일정, 그것도 없으면 지난 것 중 이른 것
  assert.equal(todayEvent([unknown, morning], kst('2026-12-19', '23:00'))?.index, 2);
  assert.equal(todayEvent([night, morning], kst('2026-12-19', '23:50'))?.index, 0);
});

test('오늘 일정: 날짜는 한국 날짜로(UTC로는 아직 어제인 새벽 1시)', () => {
  assert.equal(todayEvent([ev({ index: 3 })], kst('2026-12-19', '01:00'))?.index, 3);
  assert.equal(todayEvent([ev({ index: 3 })], kst('2026-12-18', '23:00')), null);
});

test('확인거리 발표 시각: 미국 지표는 같은 날 밤, 금통위는 오전, FOMC·한국 지표는 모른다(2026-12-26)', () => {
  assert.deepEqual(watchClock('미국 11월 소비자물가 발표', '2026-12-10'), { text: '22:30', min: 22 * 60 + 30 });
  assert.deepEqual(watchClock('美 신규 실업수당 청구', '2026-07-09'), { text: '21:30', min: 21 * 60 + 30 });
  assert.deepEqual(watchClock('한국은행 금통위 기준금리 결정', '2027-01-14'), { text: '오전', min: 600 });
  // FOMC는 확인거리 날짜가 미국 날짜라 한국 시각(다음 날 새벽)과 어긋난다
  assert.equal(watchClock('12월 9일 연준 기준금리 발표', '2026-12-09'), undefined);
  assert.equal(watchClock('11월 소비자물가 발표', '2026-12-02'), undefined);
});

test('다음 일정: 사흘 안 가장 가까운 것, 오늘 것과 결과 나온 것은 뺀다(2026-12-26)', () => {
  const now = kst('2026-12-28', '08:00');
  const list = [ev({ index: 0, date: '2026-12-31' }), ev({ index: 1, date: '2026-12-30' }), ev({ index: 2, date: '2026-12-29', open: false }), ev({ index: 3, date: '2027-01-01' })];
  assert.equal(nextEvent(list, now)?.index, 1);
  assert.equal(nextEvent([list[3]!], now), null);
});
