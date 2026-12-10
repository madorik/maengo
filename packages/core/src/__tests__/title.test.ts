import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badTitle, nameFirst, tidyEllipsis } from '../util/title';

// 2026-12-10 사용자 '좋은글에 … 붙이니까 나쁜 의미같잖아' → '나쁜 소식에만 ... 붙여도 돼'
test('제목 말줄임표: 좋은 일·그저 알리는 일은 쉼표로', () => {
  assert.equal(tidyEllipsis('비트코인 5만 달러 탈환… 코인 투자 숨통'), '비트코인 5만 달러 탈환, 코인 투자 숨통');
  assert.equal(tidyEllipsis('비트코인 5만1000달러 회복…ETF에 6억달러 유입'), '비트코인 5만1000달러 회복, ETF에 6억달러 유입');
  assert.equal(tidyEllipsis('3분기 명목 GDP 29.7% 증가…47년 만에 최고'), '3분기 명목 GDP 29.7% 증가, 47년 만에 최고');
  assert.equal(tidyEllipsis('컴업 2026 개막…55개국·463개 기업 참가'), '컴업 2026 개막, 55개국·463개 기업 참가');
  // 부담이 줄어드는 일은 좋은 일
  assert.equal(tidyEllipsis('요양병원 간병비 건보 적용…환자 부담 뚝'), '요양병원 간병비 건보 적용, 환자 부담 뚝');
  // 엇갈리는 일(좋은 말이 하나라도 있으면)
  assert.equal(tidyEllipsis('수출은 사상 최대…소비는 뒷걸음'), '수출은 사상 최대, 소비는 뒷걸음');
});

test('제목 말줄임표: 나쁜 일은 붙여 남긴다', () => {
  assert.equal(tidyEllipsis('코스피 5000선 붕괴… 개미 패닉'), '코스피 5000선 붕괴…개미 패닉');
  assert.equal(tidyEllipsis('뉴욕증시 하락 ... 반도체지수 4% 내려요'), '뉴욕증시 하락…반도체지수 4% 내려요');
  assert.equal(tidyEllipsis('연준 또 인상…대출 이자 내릴 날 멀어져'), '연준 또 인상…대출 이자 내릴 날 멀어져');
  assert.ok(badTitle('테슬라 10% 급락, 합병 결렬 쇼크'));
  assert.ok(!badTitle('비트코인 5만 달러 탈환, 코인 투자 숨통'));
});

test('제목 말줄임표: 성격을 알면 그대로 따른다(좋은 말이 있으면 쉼표)', () => {
  assert.equal(tidyEllipsis('연준 0.25%p 인상…예금 금리 오를 듯', true), '연준 0.25%p 인상, 예금 금리 오를 듯');
  assert.equal(tidyEllipsis('미 연준 0.25%p 인상…내년 전망도 상향', true), '미 연준 0.25%p 인상…내년 전망도 상향');
  assert.equal(tidyEllipsis('코스피 5000선 붕괴…개미 패닉', false), '코스피 5000선 붕괴, 개미 패닉');
});

test('제목 말줄임표: 앞·끝은 떼고, 쉼표와 겹치면 하나만', () => {
  assert.equal(tidyEllipsis('금리 동결 안도…'), '금리 동결 안도');
  assert.equal(tidyEllipsis('…수출 사상 최대'), '수출 사상 최대');
  assert.equal(tidyEllipsis('수출 훨훨…, 내수는 찬바람'), '수출 훨훨, 내수는 찬바람');
  assert.equal(tidyEllipsis('수출 훨훨, …내수는 찬바람'), '수출 훨훨, 내수는 찬바람');
  assert.equal(tidyEllipsis('코스피 급락, …개미 패닉'), '코스피 급락…개미 패닉');
  // 소수점·쉼표 숫자는 그대로
  assert.equal(tidyEllipsis('금리 3.5%, 환율 1,480원'), '금리 3.5%, 환율 1,480원');
});

test('일정 제목: 첫 구분은 쉼표(일정 이름이 갈라지게)', () => {
  assert.equal(nameFirst('미국 FOMC…인상 확률 95%, 긴축 공포'), '미국 FOMC, 인상 확률 95%, 긴축 공포');
  assert.equal(nameFirst('미국 FOMC…긴축 공포'), '미국 FOMC, 긴축 공포');
  assert.equal(nameFirst('미국 FOMC, 인상 확률 95%…긴축 공포'), '미국 FOMC, 인상 확률 95%…긴축 공포');
  assert.equal(nameFirst('미국 CPI, 물가 시험대'), '미국 CPI, 물가 시험대');
});
