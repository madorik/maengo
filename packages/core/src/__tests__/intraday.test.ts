import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withIntraday, withOutlookYear } from '../intraday';

const MU = '마이크론은 장중 10% 넘게 하락했어요. 미국의 수출 통제와 중국 수요 부진을 부담으로 지목했어요. 필라델피아 반도체지수는 한 주 11.20% 상승했어요.';

test('소식이 장중 값이라고만 한 등락률에 장중을 넣는다(12-19 연습)', () => {
  assert.equal(withIntraday('마이크론 10% 넘게 하락', MU), '마이크론 장중 10% 넘게 하락');
  assert.equal(withIntraday('마이크론은 10% 넘게 하락했습니다.', MU), '마이크론은 장중 10% 넘게 하락했습니다.');
  assert.equal(withIntraday('수출 통제 우려, 마이크론 10% 넘게 하락', MU), '수출 통제 우려, 마이크론 장중 10% 넘게 하락');
});

test('이미 밝혔거나 종가이거나 소식에 섞여 있으면 그대로', () => {
  const both = '앤트로픽 주가는 장중 11.9%까지 하락했고, 종가는 4.2% 내린 148.5달러예요.';
  for (const [t, s] of [
    ['마이크론 장중 10% 넘게 하락', MU],
    ['마이크론 한때 10% 넘게 하락', MU],
    ['필라델피아 반도체 한 주 11.20% 상승', MU],
    ['앤트로픽 4.2% 하락', both],
    ['마이크론 10% 넘게 하락', `${MU} 샌디스크도 10% 넘게 하락 마감했어요.`],
    ['마이크론 10% 넘게 상승', MU],
    ['마이크론 10%p 하락', MU],
    ['마이크론 10% 넘게 하락', '마이크론은 10% 넘게 하락했어요.'],
  ] as const) assert.equal(withIntraday(t, s), t, t);
  assert.equal(withIntraday('앤트로픽 11.9% 하락', both), '앤트로픽 장중 11.9% 하락');
});

test("그해 말 금리 전망을 '장기 금리 전망'이라 부르지 않는다(12-14 연습)", () => {
  const src = '연준은 2027년 말 기준금리 전망 중앙값을 4.6%로 제시했어요.';
  assert.equal(withOutlookYear('연준 위원들이 제시한 장기 금리 전망 중앙값은 4.6%로, 높은 금리가 이어질 가능성을 반영했습니다.', src), '연준 위원들이 제시한 2027년 말 금리 전망 중앙값은 4.6%로, 높은 금리가 이어질 가능성을 반영했습니다.');
  const long = '장기 금리 전망은 3.0%입니다.';
  assert.equal(withOutlookYear(long, `${src} 장기 금리 전망은 3.0%로 유지했어요.`), long);
  assert.equal(withOutlookYear(long, `${src} 2028년 말 금리는 4.1%로 봤어요.`), long);
});
