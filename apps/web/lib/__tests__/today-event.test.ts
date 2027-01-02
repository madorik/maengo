import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WeekEvent } from '../issue-view';
import { eventClock, justOutLine, justOutSince, nextEvent, showJustOut, todayAgenda, todayEvents, watchClock } from '../today-event';

const ev = (o: Partial<WeekEvent> & { index: number }): WeekEvent => ({ start: '2026-12-14', date: '2026-12-19', title: '일정', on: false, open: true, ...o });
const todayEvent = (list: WeekEvent[], now: Date) => todayEvents(list, now)[0] ?? null;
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

test('오늘 일정: 배당락은 맨 위, 덧붙임은 따로, 달력은 오늘 날짜(2026-12-29 사용자 "오늘 있는 일정은 위에 표시해줘")', () => {
  const now = kst('2026-12-29', '08:00');
  const a = todayAgenda([ev({ index: 0, date: '2026-12-29', title: '미국 주택가격지수', clock: { text: '23:00', min: 1380 }, expect: '1.2%', expectPrev: '1.3%' })], now)!;
  assert.equal(a.day, '2026-12-29');
  assert.equal(a.isToday, true);
  assert.deepEqual(a.rows.map((r) => [r.kind, r.title, r.note]), [
    ['ops', '오늘 배당락', '오늘 산 주식부터 올해 결산배당 제외'],
    ['event', '미국 주택가격지수', '시장 예상 1.2%'],
  ]);
});

test('오늘 일정: 오늘 것이 있으면 퇴근길에도 오늘 날짜, 내일 이야기는 뒤로, 셋까지', () => {
  const pm = todayAgenda([ev({ index: 0, date: '2026-12-29', title: '가' }), ev({ index: 1, date: '2026-12-29', title: '나' })], kst('2026-12-29', '17:20'))!;
  assert.deepEqual(pm.rows.map((r) => r.title), ['오늘 배당락일', '가', '나']);
  assert.equal(pm.day, '2026-12-29');
  const only = todayAgenda([], kst('2026-12-29', '17:20'))!;
  assert.deepEqual(only.rows.map((r) => [r.title, r.date]), [['오늘 배당락일', '2026-12-29'], ['내일 올해 마지막 거래일', '2026-12-30']]);
});

test('오늘 일정: 앞일만 있으면 그날 날짜 달력, 아침 7시 10분 전엔 어제 퇴근길 말("내일")이 아니라 오늘 말', () => {
  const eve = todayAgenda([], kst('2026-12-28', '18:00'))!;
  assert.deepEqual([eve.day, eve.isToday, eve.rows[0]!.title], ['2026-12-29', false, '내일 배당락']);
  assert.equal(todayAgenda([], kst('2026-12-29', '06:30'))!.rows[0]!.title, '오늘 배당락');
  // 금요일 퇴근길의 '월요일 휴장'은 월요일 날짜
  assert.equal(todayAgenda([], kst('2027-02-26', '18:00'))!.day, '2027-03-01');
});

test('오늘 일정: 오늘 것이 없으면 다음 일정 하나, 막 나온 결과가 있으면 다음 일정은 빼고, 아무것도 없으면 null', () => {
  const now = kst('2027-01-12', '08:00');
  const next = ev({ index: 4, date: '2027-01-14', title: '한국은행 기준금리 결정', clock: { text: '오전', min: 600 } });
  const a = todayAgenda([next], now)!;
  assert.deepEqual([a.day, a.isToday, a.rows[0]!.note], ['2027-01-14', false, '목요일']);
  // 리포트 제목의 앞마디가 이름, 뒷마디는 덧붙임(시장 예상이 있으면 그것)
  const long = { ...next, title: '한국 12월 수출, 100.2% 웃돌면 반도체 기대' };
  const row = todayAgenda([long], now)!.rows[0]!;
  assert.deepEqual([row.title, row.note], ['한국 12월 수출', '목요일, 100.2% 웃돌면 반도체 기대']);
  assert.equal(todayAgenda([{ ...long, expect: '95%' }], now)!.rows[0]!.note, '목요일, 시장 예상 95%');
  assert.equal(todayAgenda([next], now, true), null);
  assert.equal(todayAgenda([], now), null);
});

test('오늘 일정: 리포트 일정에 같은 배당락·휴장이 있어도 한 줄만', () => {
  const a = todayAgenda([ev({ index: 0, date: '2026-12-29', title: '12월 결산법인 배당락일' })], kst('2026-12-29', '08:00'))!;
  assert.deepEqual(a.rows.map((r) => r.title), ['오늘 배당락']);
});

test('막 나온 결과 줄(2027-01-02): 오늘 일정이 남은 날에도 이번 브리핑 차례에 나온 결과는 같이 보인다(아침 알림 제목이 그 결과일 수 있다)', () => {
  const left = [ev({ index: 1, date: '2026-12-31', clock: { text: '22:30', min: 1350 } })];
  const out = (at: Date) => ({ start: '2026-12-28', index: 0, title: 'FOMC 의사록', short: '거의 전원이 추가 인상 지지', at: at.getTime() });
  const night = out(kst('2026-12-31', '04:25'));
  assert.equal(showJustOut(left, night, kst('2026-12-31', '07:10')), true);
  assert.equal(showJustOut(left, night, kst('2026-12-31', '17:09')), true);
  // 퇴근길부터는 오늘 나온 것만
  assert.equal(showJustOut(left, night, kst('2026-12-31', '17:10')), false);
  assert.equal(showJustOut(left, out(kst('2026-12-31', '08:05')), kst('2026-12-31', '17:10')), true);
  // 어제 퇴근길이 다룬 결과는 남은 일정이 먼저
  assert.equal(showJustOut(left, out(kst('2026-12-30', '15:00')), kst('2026-12-31', '07:10')), false);
  // 오늘 볼 일정이 없으면 전처럼 늘
  assert.equal(showJustOut([], out(kst('2026-12-30', '15:00')), kst('2026-12-31', '07:10')), true);
  assert.equal(showJustOut([], null, kst('2026-12-31', '07:10')), false);
  // 쉬는 날 뒤 첫 아침: 마지막 알림 저녁(12-31 17:10) 뒤에 나온 것까지. 1-4 아침 알림 제목이 1-1 수출일 수 있다(2027-01-02 검토)
  const holiday = out(kst('2027-01-01', '09:20'));
  const leftOn = (date: string) => [ev({ index: 1, date, clock: { text: '22:30', min: 1350 } })];
  assert.equal(showJustOut(leftOn('2027-01-04'), holiday, kst('2027-01-04', '07:10')), true);
  assert.equal(showJustOut(leftOn('2027-01-05'), holiday, kst('2027-01-05', '07:10')), false);
});

test('막 나온 결과 줄: 위에 보인 일정 이름을 되풀이하지 않는다', () => {
  assert.equal(justOutLine('FOMC 의사록', 'FOMC 의사록, 거의 전원이 추가 인상 지지…0.5%p 인상 언급'), '거의 전원이 추가 인상 지지');
  assert.equal(justOutLine('한국 소비자물가', '2.9% 상승, 11월보다 소폭 반등'), '2.9% 상승, 11월보다 소폭 반등');
});

test('막 나온 결과로 볼 시작 시각: 보통 20시간, 쉬는 날 뒤 첫날은 마지막 알림 저녁까지(2027-01-02)', () => {
  const since = (d: string, t: string) => justOutSince(kst(d, t));
  assert.equal(since('2027-01-04', '07:10'), kst('2026-12-31', '17:10').getTime());
  assert.equal(since('2027-01-06', '07:10'), kst('2027-01-05', '11:10').getTime());
  assert.equal(since('2027-01-02', '07:10'), kst('2027-01-01', '11:10').getTime()); // 토요일은 알림이 없다
});
