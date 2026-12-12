import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundFits, breakingTitle, marketOpen, nextOpen } from '../breaking-time';

test('장중 급변 알림: 장 시간(평일 09:00~15:40 KST)과 다음 장 시작', () => {
  assert.equal(marketOpen(new Date('2026-12-04T05:15:00Z')), true); // 금 14:15
  assert.equal(marketOpen(new Date('2026-12-04T06:45:00Z')), false); // 금 15:45
  assert.equal(marketOpen(new Date('2026-12-04T23:59:00Z')), false); // 토 08:59
  assert.equal(marketOpen(new Date('2026-12-05T02:00:00Z')), false); // 토 11:00
  assert.equal(nextOpen(new Date('2026-12-04T06:45:00Z')).toISOString(), '2026-12-07T00:00:00.000Z'); // 금 장 뒤 → 월 09:00
  assert.equal(nextOpen(new Date('2026-12-06T22:00:00Z')).toISOString(), '2026-12-07T00:00:00.000Z'); // 월 07:00 → 그날 09:00
  assert.equal(nextOpen(new Date('2026-12-07T01:00:00Z')).toISOString(), '2026-12-08T00:00:00.000Z'); // 월 장중 → 화 09:00(오늘 보낸 뒤)
});

test('장중 급변 알림 제목은 통신사 머리표를 뗀다', () => {
  assert.equal(breakingTitle('[속보] 코스피 4.8% 급락…매도 사이드카 발동'), '코스피 4.8% 급락…매도 사이드카 발동');
  assert.equal(breakingTitle('  코스닥  서킷브레이커 발동 '), '코스닥 서킷브레이커 발동');
});

test('밤사이 해외 소식([배경])은 오전 10시 전 급변에만 넘긴다', () => {
  assert.equal(backgroundFits(new Date('2026-12-11T00:02:00Z')), true); // 12-11 09:02 하락 출발
  assert.equal(backgroundFits(new Date('2026-12-10T23:55:00Z')), true); // 08:55
  assert.equal(backgroundFits(new Date('2026-12-11T00:59:00Z')), true); // 09:59
  assert.equal(backgroundFits(new Date('2026-12-11T01:00:00Z')), false); // 10:00
  assert.equal(backgroundFits(new Date('2026-12-04T05:15:00Z')), false); // 12-04 14:15 매도 사이드카
});
