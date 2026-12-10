import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phrases } from '../phrase';

const cut = (s: string) => phrases(s).map((p) => p.text);

// 2026-12-10 사용자 '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로 해야해'
test('제목 줄바꿈 덩어리: 쉼표·때 말·조사 뒤에서만 끊고 이름·숫자·꾸미는 말은 붙인다', () => {
  assert.deepEqual(cut('연준 0.25%p 인상, 오늘 밤 미국 물가가 남은 관문'), ['연준 0.25%p 인상,', '오늘 밤', '미국 물가가', '남은 관문']);
  assert.deepEqual(cut('비트코인 5만 달러 탈환, 코인 투자 숨통'), ['비트코인 5만 달러 탈환,', '코인 투자 숨통']);
  assert.deepEqual(cut('수출은 사상 최대인데 소비는 뒷걸음, 내수 업종엔 찬바람'), ['수출은 사상 최대인데', '소비는 뒷걸음,', '내수 업종엔', '찬바람']);
  assert.deepEqual(cut('5,000선 뚫었다, 남은 관문은 오늘 밤 미국 고용'), ['5,000선 뚫었다,', '남은 관문은', '오늘 밤', '미국 고용']);
  assert.deepEqual(cut('금리 인상 확률 95%, 긴축 공포 속 운명의 한 주'), ['금리 인상 확률 95%,', '긴축 공포 속 운명의 한 주']);
});

test('제목 줄바꿈 덩어리: 말줄임표 뒤는 띄어쓰기 없이도 끊는다', () => {
  const p = phrases('코스피 5000선 붕괴…개미 패닉');
  assert.deepEqual(p, [{ sep: '', text: '코스피 5000선 붕괴…' }, { sep: '', text: '개미 패닉' }]);
  assert.deepEqual(cut('연준 또 0.25%p 인상… 대출 이자 내릴 날 멀어져'), ['연준 또 0.25%p 인상…', '대출 이자 내릴 날 멀어져']);
});
