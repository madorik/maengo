import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotName } from '../sections';
import { isMarketClosedDate, isPushDay, lastTradingDay, nextPushDay } from '../util/kst';

test('브리핑 이름: 평일은 출근길·퇴근길, 주말(토·일)은 오전·오후', () => {
  assert.equal(slotName('am', '2026-12-04'), '출근길'); // 금
  assert.equal(slotName('pm', '2026-12-04'), '퇴근길');
  assert.equal(slotName('am', '2026-12-05'), '오전'); // 토
  assert.equal(slotName('pm', '2026-12-06'), '오후'); // 일
  assert.equal(slotName('am', '2026-12-07'), '출근길'); // 월
  // 평일 공휴일도 오전·오후, 거래소만 쉬는 연말 휴장은 출근길(2026-12-27)
  assert.equal(slotName('am', '2027-01-01'), '오전');
  assert.equal(slotName('pm', '2027-02-09'), '오후');
  assert.equal(slotName('am', '2026-12-31'), '출근길');
});

test('브리핑 알림은 평일에만, 금·토에 묻는 다음 알림 날은 월요일(2026-12-13)', () => {
  assert.equal(isPushDay('2026-12-11'), true); // 금
  assert.equal(isPushDay('2026-12-12'), false); // 토
  assert.equal(isPushDay('2026-12-13'), false); // 일
  assert.equal(isPushDay('2026-12-14'), true); // 월
  assert.deepEqual(nextPushDay('2026-12-10'), { date: '2026-12-11', label: '내일' }); // 목 → 금
  assert.deepEqual(nextPushDay('2026-12-11'), { date: '2026-12-14', label: '월요일' }); // 금 → 월
  assert.deepEqual(nextPushDay('2026-12-12'), { date: '2026-12-14', label: '월요일' }); // 토 → 월
  assert.deepEqual(nextPushDay('2026-12-13'), { date: '2026-12-14', label: '내일' }); // 일 → 월
});

test('평일 공휴일도 알림을 쉬고, 연말 휴장(12-31)은 보낸다(2026-12-25)', () => {
  assert.equal(isPushDay('2026-12-25'), false); // 금 성탄절
  assert.equal(isPushDay('2027-01-01'), false); // 금 신정
  assert.equal(isPushDay('2026-12-31'), true); // 목 연말 휴장: 거래소만 쉼
  assert.equal(isPushDay('2027-02-09'), false); // 화 설 대체 공휴일
  assert.deepEqual(nextPushDay('2026-12-24'), { date: '2026-12-28', label: '월요일' }); // 목 → (성탄절·주말) → 월
  assert.deepEqual(nextPushDay('2026-12-31'), { date: '2027-01-04', label: '월요일' }); // 목 → (신정·주말) → 월
  assert.deepEqual(nextPushDay('2027-02-05'), { date: '2027-02-10', label: '수요일' }); // 금 → (주말·설 연휴) → 수
  assert.deepEqual(nextPushDay('2027-03-01'), { date: '2027-03-02', label: '내일' }); // 월 삼일절 → 화
});

test('국내 증시 쉬는 날: 토·일·휴장일, 마지막 거래일은 그 앞 연 날(2026-12-13)', () => {
  assert.equal(isMarketClosedDate('2026-12-24'), false); // 목
  assert.equal(isMarketClosedDate('2026-12-25'), true); // 금 성탄절
  assert.equal(isMarketClosedDate('2026-12-31'), true); // 목 연말 휴장
  assert.equal(isMarketClosedDate('2026-12-13'), true); // 일
  assert.equal(lastTradingDay('2026-12-14'), '2026-12-11'); // 월 → 금
  assert.equal(lastTradingDay('2026-12-28'), '2026-12-24'); // 월 → 성탄절·주말 건너 목
  assert.equal(lastTradingDay('2027-01-04'), '2026-12-30'); // 월 → 신정·연말 휴장 건너 수
});
