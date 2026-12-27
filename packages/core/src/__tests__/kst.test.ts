import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, beforeNotify, dayPartOf, isPushTime, kstDate, kstDateLabel, kstDayLabel, kstGreetingDate, lastBriefingOpenMs, MARKET_HOLIDAYS, nextBriefingOpenMs, notifyTimeLabel, notifyTimeMs, publishedLabel, pushTimeOf } from '../util/kst';

test('KST 날짜는 UTC 15시에 넘어간다', () => {
  assert.equal(kstDate(new Date('2026-10-08T14:59:00Z')), '2026-10-08');
  assert.equal(kstDate(new Date('2026-10-08T15:00:00Z')), '2026-10-09');
});

test('인사 날짜와 알림 시각 표기', () => {
  assert.equal(kstGreetingDate(new Date('2026-10-08T22:30:00Z')), '10월 9일 금요일 아침');
  assert.equal(notifyTimeLabel('07:00'), '아침 7시');
  assert.equal(notifyTimeLabel('06:30'), '아침 6시 30분');
  assert.equal(notifyTimeLabel('12:00'), '낮 12시');
  assert.equal(notifyTimeLabel('13:30'), '오후 1시 30분');
  assert.equal(notifyTimeLabel('18:00'), '저녁 6시');
  assert.equal(notifyTimeLabel('23:30'), '밤 11시 30분');
  assert.equal(notifyTimeLabel('00:00'), '밤 12시');
  assert.equal(notifyTimeLabel('00:30'), '밤 12시 30분');
  assert.equal(notifyTimeLabel('05:10'), '새벽 5시 10분');
  assert.equal(notifyTimeLabel('07:05'), '아침 7시 5분');
});

test('작성 시각 표기: 방금 / 오늘 / 어제 / 날짜', () => {
  const now = new Date('2026-10-09T06:00:00Z'); // KST 15:00
  assert.equal(publishedLabel('2026-10-09T05:30:00Z', now), '방금');
  assert.equal(publishedLabel('2026-10-09T00:00:00Z', now), '오늘 오전 9시');
  assert.equal(publishedLabel('2026-10-08T06:00:00Z', now), '어제 오후 3시');
  assert.equal(publishedLabel('2026-10-08T14:00:00Z', now), '어제 오후 11시');
  assert.equal(publishedLabel('2026-10-06T03:00:00Z', now), '10월 6일');
  assert.equal(publishedLabel('2026-10-08T15:00:00Z', now), '오늘 밤 12시');
  assert.equal(publishedLabel('2026-10-09T03:00:00Z', now), '오늘 낮 12시');
});

test('피드 날짜 묶음 이름', () => {
  const now = new Date('2026-10-09T06:00:00Z');
  assert.equal(kstDayLabel('2026-10-09', now), '오늘');
  assert.equal(kstDayLabel('2026-10-08', now), '어제');
  assert.equal(kstDayLabel('2026-10-05', now), '10월 5일 월요일');
});

test('알림 시각 전인지는 KST로 본다', () => {
  // 2026-10-14 07:59 KST = 2026-10-13T22:59Z
  assert.equal(beforeNotify('08:00', new Date('2026-10-13T22:59:00Z')), true);
  assert.equal(beforeNotify('08:00', new Date('2026-10-13T23:00:00Z')), false);
  // 00시 1분(KST)은 아침 6시 전
  assert.equal(beforeNotify('06:00', new Date('2026-10-13T15:01:00Z')), true);
  assert.equal(beforeNotify('21:30', new Date('2026-10-14T12:30:00Z')), false);
});

test('배송을 기다리는 10분도 같은 KST 날짜의 알림 시각으로 본다(자정 직후)', () => {
  const grace = 10 * 60_000;
  // 2026-10-14 00:05 KST: 아침 8시 알림은 아직 전(예전엔 '어제 23:55'로 봐서 알림 뒤가 됐다)
  assert.equal(beforeNotify('08:00', new Date('2026-10-13T15:05:00Z'), grace), true);
  // 08:05는 배송을 기다리는 중, 08:10부터는 알림 뒤
  assert.equal(beforeNotify('08:00', new Date('2026-10-13T23:05:00Z'), grace), true);
  assert.equal(beforeNotify('08:00', new Date('2026-10-13T23:10:00Z'), grace), false);
  // 밤 11시 55분 알림: 23:58은 기다리는 중, 다음 날 00:03은 그날 알림 전
  assert.equal(beforeNotify('23:55', new Date('2026-10-14T14:58:00Z'), grace), true);
  assert.equal(beforeNotify('23:55', new Date('2026-10-14T15:03:00Z'), grace), true);
  // 자정 알림: 00:05는 기다리는 중, 00:10부터 알림 뒤
  assert.equal(beforeNotify('00:00', new Date('2026-10-13T15:05:00Z'), grace), true);
  assert.equal(beforeNotify('00:00', new Date('2026-10-13T15:10:00Z'), grace), false);
});

test('날짜 더하기는 월말·연말을 넘는다', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
});

test('오늘(KST) 알림 시각과 받은 날 이름(오늘 브리핑 전 지난 브리핑 보여 주기)', () => {
  // KST 12월 4일 07:30에 본 오늘 출근길 알림 시각은 12월 4일 08:10 KST(= 12월 3일 23:10 UTC)
  assert.equal(notifyTimeMs('08:10', new Date('2026-12-03T22:30:00Z')), Date.parse('2026-12-03T23:10:00Z'));
  // KST 00:05(UTC 전날 15:05)도 그 KST 날짜의 알림 시각
  assert.equal(notifyTimeMs('08:10', new Date('2026-12-03T15:05:00Z')), Date.parse('2026-12-03T23:10:00Z'));
  // 어제여도 '어제'로 바꾸지 않는다
  assert.equal(kstDateLabel('2026-12-03'), '12월 3일 목요일');
});

test('알림 시각은 브리핑 시각부터 10분 단위로만 고른다(2026-12-08)', () => {
  assert.equal(isPushTime('am', '07:10'), true);
  assert.equal(isPushTime('am', '09:50'), true);
  assert.equal(isPushTime('am', '07:00'), false); // 브리핑(7:10)보다 먼저
  // 2026-12-09 범위를 넓힘: 오전 12시까지, 오후 24시까지
  assert.equal(isPushTime('am', '12:00'), true);
  assert.equal(isPushTime('am', '12:10'), false);
  assert.equal(isPushTime('am', '08:45'), false); // 10분 단위가 아님
  assert.equal(isPushTime('pm', '17:10'), true);
  assert.equal(isPushTime('pm', '23:50'), true);
  assert.equal(isPushTime('pm', '24:00'), true);
  assert.equal(isPushTime('pm', '24:10'), false);
  assert.equal(isPushTime('pm', '00:00'), false);
  assert.equal(isPushTime('pm', '8:40'), false);
  assert.equal(isPushTime('am', 840), false);
  assert.equal(pushTimeOf('am', '08:40:00'), '08:40');
  assert.equal(pushTimeOf('pm', '06:00:00'), '17:10');
  assert.equal(pushTimeOf('am', null), '07:10');
  assert.equal(pushTimeOf('pm', '24:00:00'), '24:00');
});

test('24시 알림은 그날 밤 자정, 이름은 낮 12시·밤 12시(2026-12-09)', () => {
  // KST 12월 9일 23:00에 본 '24:00'은 12월 10일 0시 KST(= 12월 9일 15:00 UTC)
  assert.equal(notifyTimeMs('24:00', new Date('2026-12-09T14:00:00Z')), Date.parse('2026-12-09T15:00:00Z'));
  assert.equal(notifyTimeLabel('24:00'), '밤 12시');
  assert.equal(notifyTimeLabel('12:00'), '낮 12시');
  assert.equal(notifyTimeLabel('11:30'), '아침 11시 30분');
  assert.equal(notifyTimeLabel('22:10'), '밤 10시 10분');
  assert.equal(dayPartOf(24), '밤');
  assert.equal(dayPartOf(12), '낮');
});

test('브리핑이 열린 때·다음 열릴 때(07:10·17:10 KST)', () => {
  const at = (iso: string) => new Date(iso).toISOString();
  const last = (iso: string) => at(new Date(lastBriefingOpenMs(new Date(iso))).toISOString());
  const next = (iso: string) => at(new Date(nextBriefingOpenMs(new Date(iso))).toISOString());
  // 12-09 03:00 KST(12-08 18:00Z): 지난 건 12-08 17:10, 다음은 12-09 07:10
  assert.equal(last('2026-12-08T18:00:00Z'), '2026-12-08T08:10:00.000Z');
  assert.equal(next('2026-12-08T18:00:00Z'), '2026-12-08T22:10:00.000Z');
  // 12-09 07:10 KST 정각은 그 브리핑이 열린 것
  assert.equal(last('2026-12-08T22:10:00Z'), '2026-12-08T22:10:00.000Z');
  assert.equal(next('2026-12-08T22:10:00Z'), '2026-12-09T08:10:00.000Z');
  // 12-09 17:09 KST: 아직 출근길
  assert.equal(last('2026-12-09T08:09:00Z'), '2026-12-08T22:10:00.000Z');
  // 12-09 23:30 KST(14:30Z): 퇴근길, 다음은 12-10 07:10
  assert.equal(last('2026-12-09T14:30:00Z'), '2026-12-09T08:10:00.000Z');
  assert.equal(next('2026-12-09T14:30:00Z'), '2026-12-09T22:10:00.000Z');
  // 12-10 00:30 KST(12-09 15:30Z): 날이 바뀌어도 지난 건 12-09 17:10
  assert.equal(last('2026-12-09T15:30:00Z'), '2026-12-09T08:10:00.000Z');
});

test('휴장일 표: 날짜가 정해진 공휴일과 대체 공휴일이 빠지지 않았다(2026-12-27 점검: 2027년 노동절·제헌절 대체 휴일이 없었다)', () => {
  // 월-일, 일요일에만 겹쳐도 대체가 붙는지(true) / 대체가 없는 날(false: 신정·현충일)
  const FIXED: [string, boolean][] = [['01-01', false], ['03-01', true], ['05-01', true], ['05-05', true], ['06-06', false], ['07-17', true], ['08-15', true], ['10-03', true], ['10-09', true], ['12-25', true]];
  for (const year of [2027]) {
    const want = FIXED.flatMap(([md, sub]) => {
      const date = `${year}-${md}`;
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (day !== 0 && day !== 6) return [date];
      return sub ? [addDays(date, day === 6 ? 2 : 1)] : [];
    });
    for (const d of want) assert.ok(d in MARKET_HOLIDAYS, `${d} 빠짐`);
  }
  for (const d of Object.keys(MARKET_HOLIDAYS)) assert.ok(![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()), `${d}은 주말`);
});
