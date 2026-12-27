// 2026-12-27 세 번째 검토에서 나온 것: 글 규칙이 너무 넓게 걸려 맞는 문장을 깨거나 지우던 것
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spokenDots } from '../ai/speech';
import { spokenRanges, tidyJoins, withoutHollow, withUsDay, SOURCE_TALK, spokenOps } from '../briefing-script';
import { dueOf, usReleaseFor } from '../calendar';
import { indicatorOf } from '../event-facts';
import { isOldDecision, isSideStory } from '../feed/lineup';
import { alignOfficialDates, branchOffTopic, rightAgency, tonightUs } from '../issue-watch';
import { briefingOps } from '../market-days';

test('뉴욕 장 요일은 하루 움직임을 말한 문장에만', () => {
  for (const s of ['올해 들어 나스닥은 크게 올랐습니다.', '최근 뉴욕 증시는 약세를 보였습니다.', '밤사이 중동에서 충돌이 이어져 뉴욕 증시가 하락했습니다.', '엔비디아가 밤사이 신제품을 공개하면서 나스닥이 올랐습니다.']) assert.deepEqual(withUsDay([s], '지난 목요일'), [s]);
  assert.deepEqual(withUsDay(['밤사이 뉴욕 증시는 상승 마감했습니다.'], '지난 목요일'), ['지난 목요일 뉴욕 증시는 상승 마감했습니다.']);
  // 긴 기간을 말한 문장이 앞에 있어도 하루 움직임 문장에는 붙는다
  assert.deepEqual(withUsDay(['올해 들어 나스닥은 크게 올랐습니다. 다우는 0.5% 상승했습니다.'], '지난 목요일'), ['올해 들어 나스닥은 크게 올랐습니다. 지난 목요일 다우는 0.5% 상승했습니다.']);
});

test('사실이 든 첫 문장은 다리 문장으로 보지 않는다', () => {
  for (const first of ['같은 기간 외국인은 코스닥에서도 순매도했습니다.', '같은 날 뉴욕 증시는 기술주 중심으로도 강세였습니다.', '이런 가운데 정부는 추가 대책에도 나섭니다.']) {
    const p = `${first} 기관은 1조 원 넘게 사들였습니다.`;
    assert.deepEqual(tidyJoins([p]), [p]);
  }
  assert.deepEqual(tidyJoins(['이런 부담은 자동차 가격에서도 나타납니다. 하이브리드차 값이 올랐습니다.']), ['하이브리드차 값이 올랐습니다.']);
});

test('내용 없는 끝맺음을 뺄 때 앞의 사실은 남긴다', () => {
  assert.equal(withoutHollow('국민연금의 매도 흐름이 이어지고 있어 수급을 점검할 필요가 있습니다.'), '국민연금의 매도 흐름이 이어지고 있습니다.');
  assert.equal(withoutHollow('미국 증시는 상승세를 보였는데, 흐름을 지켜볼 필요가 있습니다.'), '미국 증시는 상승세를 보였습니다.');
  for (const s of ['코스피가 하락했지만 외국인은 순매수를 이어가 그 흐름이 주목됩니다.', '내년부터 대출 한도가 줄어들게 돼, 대상자는 조건을 확인할 필요가 있습니다.']) assert.equal(withoutHollow(s), s);
  assert.equal(withoutHollow('정책 결정이 시장에 미칠 영향을 살펴볼 필요가 있습니다.'), '');
  assert.equal(withoutHollow('업종별로 영향이 다를 수 있어 결과를 지켜볼 필요가 있습니다.'), '');
});

test('달을 넘기는 날짜와 시각 범위도 말로', () => {
  assert.equal(spokenRanges('12월 30일~1월 2일 휴장입니다.'), '12월 30일부터 1월 2일까지 휴장입니다.');
  assert.equal(spokenRanges('국내 증시는 오전 10시~오후 3시 30분에 열립니다.'), '국내 증시는 오전 10시부터 오후 3시 30분까지 열립니다.');
  assert.equal(spokenRanges('12월 11~18일 동안'), '12월 11일부터 18일까지 동안');
});

test('자료의 기준을 설명하는 문장은 원고에서 뺀다', () => {
  assert.equal(SOURCE_TALK.test('미국 증시는 성탄절 휴장으로 뉴욕 마감 수치가 직전 거래일 기준인 점도 참고할 내용입니다.'), true);
  assert.equal(SOURCE_TALK.test('코스피는 5,246으로 마감했습니다.'), false);
});

test('다른 나라 성장률은 국내 성장률이 아니다', () => {
  for (const t of ['캐나다 3분기 GDP 발표', '인도 성장률 발표', '베트남 4분기 GDP 속보', '싱가포르 GDP 속보치', '유로존 GDP 속보']) assert.notEqual(indicatorOf(t), 'kr_gdp', t);
  assert.equal(indicatorOf('한국 4분기 GDP 속보'), 'kr_gdp');
});

test('결정 뒤에 새로 나온 이야기는 며칠 지난 결정으로 보지 않는다', () => {
  const now = new Date('2027-01-27T07:00:00+09:00');
  assert.equal(isOldDecision('은행들, 한은 금리 인상에 예금금리 올려', now), false);
  assert.equal(isOldDecision('한은, 기준금리 3.50%로 인상', now), true);
});

test('막말이 까닭이어도 시장 소식은 앞자리에 둔다', () => {
  assert.equal(isSideStory({ title: '트럼프 막말에 원화 급락', topics: [], category: 'economy' }), false);
  assert.equal(isSideStory({ title: 'GC녹십자 계열사 대표, 직원들에 폭언 논란', topics: [], category: 'economy' }), true);
});

test('회의의 달과 지표의 달을 가른다', () => {
  assert.equal(dueOf('1월 물가가 반영될 2월 금통위', '2026-12-28'), '2027-02-25');
  assert.equal(dueOf('12월 고용을 반영한 FOMC 결정', '2026-12-28'), '2027-01-28');
  assert.equal(dueOf('3월 FOMC 점도표', '2026-12-28'), '2027-03-18');
});

test("이미 나온 발표는 '오늘 밤'이 아니다", () => {
  const s = '오늘 미국에서 발표된 물가가 예상을 웃돌면서 추가 발표를 앞두고 있습니다.';
  assert.equal(tonightUs(s), s);
  assert.equal(tonightUs('오늘 미국에서 GDP가 발표됩니다.'), '오늘 밤 미국에서 GDP가 발표됩니다.');
});

test('의사록·금리 회의의 갈래를 물가 숫자로 나누지 않는다', () => {
  const by = (when: string) => [{ when, then: 'x' }, { when: '물가가 낮게 나오면', then: 'y' }];
  assert.match(branchOffTopic('12월 31일 미국 FOMC 의사록', by('물가가 높게 나오면')) ?? '', /의사록/);
  assert.equal(branchOffTopic('12월 31일 한국 12월 소비자물가', by('물가가 높게 나오면')), null);
  assert.equal(branchOffTopic('12월 31일 미국 FOMC 의사록', [{ when: '추가 인상 의견이 많으면', then: 'x' }, { when: '물가 부담 완화 쪽이면', then: 'y' }]), null);
});

test("'오는 30일에는' 의사록도 한국 날짜로", () => {
  assert.equal(alignOfficialDates('오는 30일에는 연방공개시장위원회 의사록이 공개됩니다.', '2026-12-21'), '12월 31일에는 연방공개시장위원회 의사록이 공개됩니다.');
});

test('물가·산업활동을 내는 곳은 국가데이터처', () => {
  assert.equal(rightAgency('한국은행은 12월 31일 12월 소비자물가를 발표합니다.'), '국가데이터처는 12월 31일 12월 소비자물가를 발표합니다.');
  assert.equal(rightAgency('한국은행이 내일 산업활동동향을 발표합니다.'), '국가데이터처가 내일 산업활동동향을 발표합니다.');
  for (const s of ['한국은행은 내년 소비자물가 전망을 발표합니다.', '한국은행이 생산자물가를 발표했습니다.', '한국은행은 소비자물가 상승률이 3%대라고 설명했습니다.']) assert.equal(rightAgency(s), s);
});

test('미국 휴장 안내에서 숫자판 설명은 원고에 넘기지 않는다', () => {
  assert.deepEqual(spokenOps(briefingOps('2026-12-26', 'am')), ['어젯밤 미국 증시 휴장(성탄절)']);
  assert.deepEqual(spokenOps(briefingOps('2026-12-28', 'am')), briefingOps('2026-12-28', 'am'));
});

test("'12월·연간'은 '12월과 연간'으로 읽는다", () => {
  assert.equal(spokenDots('31일에는 한국의 12월·연간 소비자물가가 나옵니다.'), '31일에는 한국의 12월과 연간 소비자물가가 나옵니다.');
  assert.equal(spokenDots('4분기·연간 성장률'), '4분기와 연간 성장률');
});

test("'11월 PCE'에 다음 달 치 발표일을 붙이지 않는다", () => {
  const table = [{ id: 54, date: '2027-01-28' }, { id: 10, date: '2027-01-13' }, { id: 10, date: '2027-02-10' }, { id: 50, date: '2027-01-08' }];
  assert.equal(usReleaseFor('11월 미국 근원 PCE 발표', table), null);
  assert.equal(usReleaseFor('12월 미국 근원 PCE 발표', table), '2027-01-28');
  assert.equal(usReleaseFor('미국 PCE 물가 발표', table), '2027-01-28');
  assert.equal(usReleaseFor('미국 12월 소비자물가', table), '2027-01-13');
  assert.equal(usReleaseFor('1월 미국 고용보고서', table), '2027-01-08');
  assert.equal(usReleaseFor('11월 물가보다 낮을지, 12월 미국 CPI', table), '2027-01-13');
});
