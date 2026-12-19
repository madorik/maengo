import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainEnd, plainText } from '../util/josa';

// 알림에 쓰는 존댓말 끝을 평어로(2026-12-19 사용자 '존댓말은 빼고 기사 제목처럼')
test('평어: 틀림없이 바꿀 수 있는 끝만 바꾼다', () => {
  assert.equal(plainEnd('예상보다 높게 나왔어요'), '예상보다 높게 나왔다');
  assert.equal(plainEnd('예상대로 동결됐어요'), '예상대로 동결됐다');
  assert.equal(plainEnd('대출 이자 부담이 커질 수 있어요.'), '대출 이자 부담이 커질 수 있다.');
  assert.equal(plainEnd('수출이 많아요'), '수출이 많다');
  assert.equal(plainEnd('올해 세 번째 인상이에요'), '올해 세 번째 인상이다');
  assert.equal(plainEnd('세계 낙폭 1위예요'), '세계 낙폭 1위다');
  assert.equal(plainEnd('금리 부담이 커져요'), '금리 부담이 커진다');
  assert.equal(plainEnd('기준금리를 내려요'), '기준금리를 내린다');
  assert.equal(plainEnd('예산안이 통과돼요'), '예산안이 통과된다');
  assert.equal(plainEnd('결정을 내렸습니다'), '결정을 내렸다');
  assert.equal(plainEnd('첫 사례입니다'), '첫 사례이다');
  // 못 바꾸는 해요체·물음은 null, 존댓말 끝이 아니면 그대로
  assert.equal(plainEnd('청약 기준을 바꿔요'), null);
  assert.equal(plainEnd('셈법이 어려워요'), null);
  assert.equal(plainEnd('금리를 올릴까요?'), null);
  assert.equal(plainEnd('코스피 5000선 붕괴'), '코스피 5000선 붕괴');
});

test('평어: 여러 문장은 못 바꾸는 문장 앞까지, 끝 마침표는 뗀다', () => {
  assert.equal(plainText('코스피가 3% 내렸어요. 외국인이 2조 원 팔았어요.'), '코스피가 3% 내렸다. 외국인이 2조 원 팔았다');
  assert.equal(plainText('코스피가 3% 내렸어요. 내일 결과를 봐요.'), '코스피가 3% 내렸다');
  assert.equal(plainText('내일 결과를 봐요.'), '');
});

test('주말 원고: 출근길·퇴근길을 그 브리핑 이름으로(2026-12-19 사용자 "주말인데 무슨 출근길이야")', async () => {
  const { slotWords } = await import('../briefing-script');
  const p = ['12월 19일 토요일 출근길 경제 브리핑입니다. 출퇴근길에 듣기 좋은 소식입니다.', '지금까지 출근길 경제 브리핑이었습니다.'];
  assert.deepEqual(slotWords(p, '오전'), ['12월 19일 토요일 오전 경제 브리핑입니다. 출퇴근길에 듣기 좋은 소식입니다.', '지금까지 오전 경제 브리핑이었습니다.']);
  assert.deepEqual(slotWords(['지금까지 퇴근길 경제 브리핑이었습니다.'], '오후'), ['지금까지 오후 경제 브리핑이었습니다.']);
  assert.deepEqual(slotWords(p, '출근길'), p);
});
