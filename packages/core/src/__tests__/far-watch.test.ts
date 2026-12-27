import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFarWatch } from '../calendar';

test('두 달 넘게 남은 일은 다음에 볼 것이 아니다(12-18 퇴근길 연습의 끝맺음)', () => {
  for (const t of ['2027년 3월 데이터센터 착공', '2029년 완공', '2028년 말까지 특례 적용', '내년 하반기 양산', '내후년 가동', '2027년 연말 완공 목표', '2027년 12월 31일 외환스와프 만료']) assert.equal(isFarWatch(t, '2026-12-18'), true, t);
});

test('다음 회의·다음 달 지표·날짜 없는 것은 그대로 둔다', () => {
  for (const t of ['2027년 1월 금통위', '1월 27~28일 FOMC', '내년 1월 수출입 동향', '12월 31일 한국 12월 소비자물가', '2027년 예산안 집행', '외국인 순매수 이어질지', '2026년 4분기 실적', '내년 1분기 메모리 가격', '1월 15일 금통위, 2028년 완공 공장 투자']) assert.equal(isFarWatch(t, '2026-12-18'), false, t);
});
