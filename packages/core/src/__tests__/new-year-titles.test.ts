import assert from 'node:assert/strict';
import test from 'node:test';
import { expectBacked, fixExpectClaim } from '../expect-claim';
import { isKoreaMarketShock, isKrClose, isMacro, isOldDecision, isUsClose, isUsMarketShock, marketDriver } from '../feed';
import { toldResult } from '../same-story';
import { tidyAmount } from '../util/amount';

// 2027-01-02 점검('버그 더 찾아봐'): 해가 바뀌면 제목에 '올해 첫'·'새해 개장 첫날'이 붙는데, 그 말 때문에 급변과 마감으로 보지 않았다

test('해가 바뀐 뒤의 급변 제목도 급변이다', () => {
  for (const t of [
    '코스피, 올해 첫 매도 사이드카 발동',
    '[속보] 코스피 매도 사이드카 발동…올해 들어 처음',
    '코스닥, 올해 첫 서킷브레이커 발동',
    '코스피 4% 급락…연초부터 매도 사이드카',
    '코스피 3.5% 급락…상장사 시총 증발',
    '[속보] 코스피 서킷브레이커 발동…지난해 8월 이후 처음',
    '코스닥 매수 사이드카 발동…올해 들어 2번째',
  ])
    assert.equal(isKoreaMarketShock(t), true, t);
  assert.equal(isUsMarketShock('올해 첫 거래일 뉴욕증시 급락…나스닥 3.5%↓'), true);
});

test('기간 등락과 지난 일은 여전히 급변이 아니다', () => {
  for (const t of ['코스피, 올해 들어 10% 급등', '코스피 올해 첫 거래일 대비 25% 상승', '지난해 코스피 22.9% 상승', '연초 이후 코스닥 15% 급등', '새내기주 코스닥 상장 첫날 20% 급등', '올해 코스피 사이드카 발동 사례 12번'])
    assert.equal(isKoreaMarketShock(t), false, t);
  assert.equal(isUsMarketShock('나스닥, 지난해 20% 급등'), false);
});

test('새해 첫 거래일의 마감 기사는 마감이다', () => {
  const now = new Date('2027-01-04T16:50:00+09:00');
  for (const title of ['코스피, 새해 개장 첫날 2%대 상승 마감', '[마감시황] 코스피 개장 첫날 3% 급락', '새해 증시 개장일, 코스피 사상 최고 마감', '코스피 1.2% 상승 마감…상장사 시총 4,000조 돌파'])
    assert.equal(isKrClose({ title, ageHours: 0.9 }, '2027-01-04', now), true, title);
  assert.equal(isUsClose({ title: '[뉴욕증시] 2027년 첫 개장일 3대 지수 상승', ageHours: 1 }), true);
  for (const title of ['코스피, 새해 첫 거래일 상승 출발', '오전 10시 개장한 코스피 1% 상승', '개장 일제히 상승한 코스피'])
    assert.equal(isKrClose({ title, ageHours: 0.9 }, '2027-01-04', now), false, title);
});

test('미국 고용 발표는 큰 지표다', () => {
  for (const title of ['美 12월 고용 5만명 증가 그쳐', '美 12월 고용, 예상 밑돌아', '美 12월 일자리 25만개 늘었다', '미국 12월 신규 고용 예상 웃돌아']) {
    assert.equal(marketDriver(title), 'macro', title);
    assert.equal(isMacro({ title, topics: [] }), true, title);
  }
  assert.notEqual(marketDriver('현대차, 미국 일자리 1만개 창출'), 'macro');
});

test('지난 금통위 결정을 새 소식으로 보지 않는다', () => {
  assert.equal(isOldDecision('한은, 기준금리 2.50%로 동결', new Date('2027-01-02T07:00:00+09:00')), true);
  assert.equal(isOldDecision('한은, 기준금리 2.75%로 인상', new Date('2027-01-14T11:00:00+09:00')), false);
});

test('예상과 같게 나온 값은 시장 예상이라고 말해도 된다', () => {
  for (const source of ['12월 소비자물가는 2.8% 상승해 시장 예상에 부합했다.', '12월 소비자물가는 2.8%로 시장 예상대로였다.', '상승률은 2.8%로 시장 예상과 같았다.']) {
    assert.equal(expectBacked('2.8', source), true, source);
    assert.equal(fixExpectClaim('시장 예상 2.8%와 같은 수준이다.', source), null, source);
  }
  assert.equal(expectBacked('2', '시장 예상은 2.0%였다.'), true);
  assert.equal(expectBacked('2.0', '시장 예상은 2%였다.'), true);
  assert.equal(expectBacked('2', '시장 예상은 2.05%였다.'), false);
  // 견준 말은 그대로 예상이 아니다
  for (const source of ['수출은 103.5% 늘어 시장 예상을 웃돌았다.', '물가는 2.9%로 예상보다 높았다.', '물가는 2.9%로 예상과 달랐다.', '고용은 5만 명으로 예상에 못 미쳤다.'])
    assert.equal(expectBacked(/\d+(?:\.\d+)?/.exec(source)![0], source), false, source);
});

test('기업 실적 결과는 회사와 분기가 같으면 이미 전한 결과다', () => {
  assert.equal(toldResult('삼성전자, 4분기 영업이익 20조 원으로 예상 웃돌아', '삼성전자 4분기 잠정실적'), true);
  assert.equal(toldResult('삼성전자, 4분기 영업이익 20조 원으로 예상 웃돌아', 'SK하이닉스 4분기 실적'), false);
  assert.equal(toldResult('삼성전자, 3분기 영업이익 12조 원', '삼성전자 4분기 잠정실적'), false);
});

test('해 뒤에 붙은 개막·개최는 세는 말이 아니다', () => {
  assert.equal(tidyAmount('CES 2027개막'), 'CES 2027개막');
  assert.equal(tidyAmount('기업 2027개 참가'), '기업 2,027개 참가');
});
