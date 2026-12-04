import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillerSentence, tidySummary } from '../feed/tidy';

test('요약 다듬기: 제도 풀이·막연한 끝맺음 문장을 뺀다(2026-12-04 코스피 속보)', () => {
  const out = tidySummary({
    short: '4일 오후 2시 15분경 코스피 지수가 4.8% 급락하며 매도 사이드카가 발동됐어요. 사이드카는 급격한 가격 변동 시 시장 충격을 완화하기 위해 프로그램 매매 호가를 5분간 제한하는 제도예요.',
    body: [
      '4일 오후 2시 15분, 코스피 지수가 4.8% 하락하며 매도 사이드카가 발동됐어요. 이번 조치로 인해 프로그램 매매 호가 효력이 5분 동안 일시적으로 정지됐어요.',
      '사이드카는 시장 상황이 급변할 때 프로그램 매매를 제한해 시장의 충격을 완화하고 안정을 찾기 위해 운용돼요. 앞으로 지수 회복 여부와 시장의 변동성이 어떻게 이어질지 확인이 필요해요.',
    ],
  });
  assert.equal(out.short, '4일 오후 2시 15분경 코스피 지수가 4.8% 급락하며 매도 사이드카가 발동됐어요.');
  assert.equal(out.body.length, 1);
  assert.match(out.body[0]!, /5분 동안 일시적으로 정지됐어요\.$/);
});

test('사실 문장은 남기고, 다 빠지면 원래대로', () => {
  assert.equal(fillerSentence('외국인이 반도체주를 1조 원 넘게 순매도했어요.'), false);
  assert.equal(fillerSentence('시장의 이목이 쏠리고 있어요.'), true);
  const only = { short: '사이드카는 매매를 잠시 멈추는 장치예요.', body: ['앞으로 어떻게 이어질지 확인이 필요해요.'] };
  assert.deepEqual(tidySummary(only), only);
});
