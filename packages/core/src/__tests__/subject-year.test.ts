import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSubjectYear } from '../subject-year';

// 2026-12-27 일요일 오후 브리핑에 나간 글과 그 소식
const BOK =
  '한국은행은 2027년 통화신용정책 운영방향을 공개하고, 물가와 성장 흐름을 고려해 기준금리를 결정하겠다고 밝혔어요. 6개월 후 조건부 금리전망 운영 성과를 점검하고, 2029년 경제전망은 기존 계획보다 앞당겨 2027년 8월에 공개해요. 프로젝트 한강 후속 실거래는 2027년 2월부터 진행해요.';

test('해가 엉뚱한 말에 붙었으면 소식의 해로 바꾸고, 해 없는 달에는 원래 해를 옮겨 단다', () => {
  assert.equal(withSubjectYear('2027년 경제전망 8월 공개 계획', BOK), '2029년 경제전망 2027년 8월 공개 계획');
  assert.equal(withSubjectYear('2027년 경제전망 공개', BOK), '2029년 경제전망 공개');
  assert.equal(withSubjectYear('한국은행은 2027년 경제전망을 앞당겨 공개합니다.', BOK), '한국은행은 2029년 경제전망을 앞당겨 공개합니다.');
});

test('맞는 글은 그대로 둔다', () => {
  for (const t of [
    '2029년 경제전망 2027년 8월 공개',
    '2027년 8월 한국은행 경제전망 공개',
    '2027년 통화신용정책 운영방향 공개',
    '프로젝트 한강 후속 실거래 2027년 2월 예정',
    '2027년 상반기 금리전망 점검',
    '한은, 2027년 말까지 금리 유지',
  ]) assert.equal(withSubjectYear(t, BOK), t, t);
});

test('소식이 그 말에 여러 해를 붙였거나, 올해·내년으로 돌려 말했거나, 글의 해가 소식에 없으면 고치지 않는다', () => {
  const two = '2026년 영업이익은 10조 원, 2027년 영업이익은 12조 원으로 전망됐어요.';
  assert.equal(withSubjectYear('2027년 영업이익 12조 원 전망', two), '2027년 영업이익 12조 원 전망');
  const next = '2027년 1월에 발표해요. 내년 경제전망은 2.1%이고 2029년 경제전망도 담겨요.';
  assert.equal(withSubjectYear('2027년 경제전망 2.1%', next), '2027년 경제전망 2.1%');
  assert.equal(withSubjectYear('지난 2020년 대선 당시 후보 28명', '2028년 대선 후보 경선은 2027년 6월에 시작해요.'), '지난 2020년 대선 당시 후보 28명');
  assert.equal(withSubjectYear('해가 없는 글', BOK), '해가 없는 글');
});
