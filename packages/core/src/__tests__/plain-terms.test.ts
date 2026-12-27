import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueOf } from '../calendar';
import { plainBp, plainItem, streakEnd } from '../plain-terms';

test('bp는 %p로', () => {
  assert.equal(plainBp('미 10년물 국채금리 주간 5.25bp 상승'), '미 10년물 국채금리 주간 0.05%p 상승');
  assert.equal(plainBp('국고채 10년물은 0.6bp 내려 연 3.671%'), '국고채 10년물은 0.01%p 내려 연 3.671%');
  assert.equal(plainBp('0.3bp 하락'), '0.003%p 하락');
  assert.equal(plainBp('최소 25bp 인상 확률 82.7%'), '최소 0.25%p 인상 확률 82.7%');
  assert.equal(plainBp('100bps 인상'), '1%p 인상');
  assert.equal(plainBp('50 베이시스포인트 인하'), '0.5%p 인하');
  assert.equal(plainBp('0.25%포인트(25bp) 인상'), '0.25%포인트 인상');
  assert.equal(plainBp('주간 0.0525%p(5.25bp) 상승'), '주간 0.0525%p 상승');
  assert.equal(plainBp('+3.7bp, -1.2bp'), '+0.04%p, -0.01%p');
  for (const same of ['코스피 0.44% 상승', 'GBP 10', 'BP가 유전을 팔았어요']) assert.equal(plainBp(same), same);
});

test('재료로 넘기는 소식: 날짜와 표기를 함께', () => {
  const got = plainItem({ title: '국채금리 3bp 상승', short: '30일 공개될 12월 FOMC 의사록이 변수.', body: ['금리는 25bp 올랐어요.'] }, '2026-12-27');
  assert.deepEqual(got, { title: '국채금리 0.03%p 상승', short: '12월 31일 공개될 12월 FOMC 의사록이 변수.', body: ['금리는 0.25%p 올랐어요.'] });
});

test('확인거리에 해가 적혀 있으면 그 해의 날짜(2026-12-27 연습)', () => {
  assert.equal(dueOf('2027년 12월 31일 한국은행 외환스와프 계약 만료', '2026-12-25'), '2027-12-31');
  assert.equal(dueOf('내년 1월 10일 관세 유예 종료', '2026-12-25'), '2027-01-10');
  assert.equal(dueOf('내년 12월 31일 만료', '2026-12-25'), '2027-12-31');
  assert.equal(dueOf('1월 8일 미국 고용보고서', '2026-12-25'), '2027-01-08');
  assert.equal(dueOf('12월 31일 소비자물가', '2026-12-25'), '2026-12-31');
});

test('bp 범위는 두 숫자를 같이 바꾸고, 같은 값을 괄호로 되풀이하지 않는다(2026-12-27 검토)', () => {
  for (const [was, want] of [
    ['연준 25~50bp 인상 관측', '연준 0.25~0.5%p 인상 관측'],
    ['국고채 금리 3~5bp 상승', '국고채 금리 0.03~0.05%p 상승'],
    ['금리 +3~+5bp', '금리 +0.03~+0.05%p'],
    ['3년물 3bp(0.03%p) 상승', '3년물 0.03%p 상승'],
    ['0.25%p(25bp) 인상', '0.25%p 인상'],
  ] as const) assert.equal(plainBp(was), want);
});

test("'연속 상승 마감'이 끝났다는 뜻이면 '끝'으로, 다른 시장 이야기면 그대로(2026-12-27)", () => {
  assert.equal(streakEnd('나스닥 1.08%, S&P500 0.42% 하락하며 뉴욕증시 나흘 연속 상승 마감.'), '나스닥 1.08%, S&P500 0.42% 하락하며 뉴욕증시 나흘 연속 상승 끝.');
  assert.equal(streakEnd('코스피 0.8% 반등하며 사흘 연속 하락세 마감'), '코스피 0.8% 반등하며 사흘 연속 하락 끝');
  for (const t of ['코스닥은 하락하며 코스피는 사흘 연속 상승 마감', '코스닥 0.5% 하락, 코스피 사흘 연속 상승 마감', '코스피 5거래일 연속 상승 마감', '환율 하락에 코스피 사흘 연속 상승 마감']) assert.equal(streakEnd(t), t);
});
