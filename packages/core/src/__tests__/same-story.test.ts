import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resultTitleName, sameStory } from '../same-story';

test('같은 일정: 이름이 달라도 같은 연준 금리 결정은 같다(2026-12-10 운영 한 사람에게 넷)', () => {
  const names = ['미국 FOMC, 최근 0.25%p 인상 뒤 선택', '다음 주 미 연준 금리 결정', '12월 9일 연준 기준금리 발표', '12월 9일 연준의 올해 마지막 기준금리 결정', '이번 주 연준 금리 결정과 점도표', '이번 주 미국 FOMC 회의'];
  for (const a of names) for (const b of names) assert.equal(sameStory(a, b), true, `${a} / ${b}`);
});

test('같은 일정: 결과 알림 제목끼리도', () => {
  assert.equal(sameStory('미국 FOMC, 예상대로 인상했어요', '다음 주 미 연준 금리 결정, 결과 나왔어요'), true);
  assert.equal(sameStory('12월 9일 연준의 올해 마지막 기준금리…, 결과 나왔어요', '미국 FOMC, 결과 나왔어요'), true);
});

test('같은 일정: 다른 일정은 다르다', () => {
  // 같은 날 FOMC와 CPI
  assert.equal(sameStory('미국 FOMC, 최근 0.25%p 인상 뒤 선택', '미국 CPI, 2.7%로 낮아진 물가 흐름 확인'), false);
  // 기관이 다르다
  assert.equal(sameStory('한은 금통위 기준금리 결정', '연준 기준금리 결정'), false);
  assert.equal(sameStory('ECB 금리 인상', '연준 금리 인상'), false);
  // '미국'·'11월'·'발표'만 겹친다
  assert.equal(sameStory('미국 11월 고용보고서 발표', '미국 11월 소비자물가 발표'), false);
  assert.equal(sameStory('엔비디아 보고서, 내부통제 결함 여파 가늠', '10일 하원 정보위원회 젠슨 황 출석'), false);
  assert.equal(sameStory('11일 엔키화이트햇 코스닥 거래 시작', '경상수지·GDP 발표, 사상 최대 수출과 성장 확인'), false);
  // 연준이지만 금리 결정이 아닌 일정
  assert.equal(sameStory('연준 의장 의회 발언', '연준 기준금리 결정'), false);
  assert.equal(sameStory('테슬라·스페이스X의 합병 재논의 여부', '테슬라 4분기 실적 발표'), false);
});

test('같은 일정: 알맹이 낱말 둘이 겹치면 같고, 빈 글은 같지 않다', () => {
  assert.equal(sameStory('삼성전자 모덱서스 인수 마무리', '삼성전자의 모덱서스 주총 승인'), true);
  assert.equal(sameStory('', '연준 금리'), false);
});

test('결과 알림 제목에서 한마디를 떼고 이름만', () => {
  assert.equal(resultTitleName('미국 FOMC, 예상대로 인상했어요'), '미국 FOMC');
  assert.equal(resultTitleName('12월 9일 연준의 올해 마지막 기준금리…, 결과 나왔어요'), '12월 9일 연준의 올해 마지막 기준금리');
  // 한마디는 일정마다 같은 말이라 이름만 견준다(CPI와 PPI가 둘 다 '예상보다 높게'여도 다른 결과)
  assert.equal(sameStory(resultTitleName('미국 CPI, 예상보다 높게 나왔어요'), resultTitleName('미국 PPI, 예상보다 높게 나왔어요')), false);
});
