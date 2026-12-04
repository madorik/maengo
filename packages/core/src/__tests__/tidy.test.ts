import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillerSentence, haeyo, spaceAmount, tidySummary, unsourcedPeriod } from '../feed/tidy';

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

test('말투를 해요체로(2026-12-04: 요약 문장 15%가 ~습니다)', () => {
  const cases: [string, string][] = [
    ['시장 신뢰가 흔들리고 있습니다.', '시장 신뢰가 흔들리고 있어요.'],
    ['코스피가 4.8% 급락했습니다.', '코스피가 4.8% 급락했어요.'],
    ['지수가 5,000선 위로 올랐습니다.', '지수가 5,000선 위로 올랐어요.'],
    ['정부는 시장 안정에 나서겠습니다.', '정부는 시장 안정에 나서겠어요.'],
    ['금융당국이 주의를 당부했답니다.', '금융당국이 주의를 당부했대요.'],
    ['내년에도 이어질 전망입니다.', '내년에도 이어질 전망이에요.'],
    ['가장 큰 회사입니다.', '가장 큰 회사예요.'],
    ['거래량이 크게 늘어납니다.', '거래량이 크게 늘어나요.'],
    ['부담이 줄어듭니다.', '부담이 줄어들어요.'],
    ['금리를 내립니다.', '금리를 내려요.'],
    ['효과가 커집니다.', '효과가 커져요.'],
    ['영향을 미칩니다.', '영향을 미쳐요.'],
    ['수요가 많습니다.', '수요가 많아요.'],
    ['변화가 크지 않습니다.', '변화가 크지 않아요.'],
    ['회복세가 보입니다.', '회복세가 보여요.'],
    ['정부가 발표합니다.', '정부가 발표해요.'],
    ['금리는 3.5%입니다.', '금리는 3.5%입니다.'],
    ['이미 해요체예요.', '이미 해요체예요.'],
    ['가격이 어렵습니다.', '가격이 어렵습니다.'],
  ];
  for (const [a, b] of cases) assert.equal(haeyo(a), b, a);
});

test('원문에 없는 기간 숫자 문장은 뺀다(95주 vs 96주)', () => {
  const src = '서울 아파트값이 95주 만에 하락 전환했다. 2024년 3월 이후 처음이다.';
  assert.equal(unsourcedPeriod('서울 아파트값이 약 96주 만에 하락했어요.', src), true);
  assert.equal(unsourcedPeriod('서울 아파트값이 95주 만에 하락했어요.', src), false);
  assert.equal(unsourcedPeriod('서울 아파트값이 96주 만에 하락했어요.', ''), false);
  const out = tidySummary({ short: '서울 아파트값이 95주 만에 하락 전환했어요.', body: ['서울 아파트값이 하락 전환했어요. 약 96주 만의 일이에요.', '거래도 줄었습니다.'] }, src);
  assert.deepEqual(out.body, ['서울 아파트값이 하락 전환했어요.', '거래도 줄었어요.']);
  assert.equal(fillerSentence('시장의 관심이 쏠리고 있어요.'), true);
  assert.equal(fillerSentence('금리 결정이 중요한 과제가 될 전망이에요.'), true);
  assert.equal(fillerSentence('12월 금리 결정이 주요 변수가 될 전망이에요.'), false);
});

test('리뷰 사례(2026-12-04): 규모입니다·숫자 든 막연한 문장·기간 숫자 경계', () => {
  assert.equal(haeyo('서울시의 내년 예산안을 웃도는 규모입니다.'), '서울시의 내년 예산안을 웃도는 규모예요.');
  assert.equal(haeyo('재원 확보입니다.'), '재원 확보예요.');
  assert.equal(haeyo('비용을 줄입니다.'), '비용을 줄여요.');
  assert.equal(fillerSentence('코스피가 4.8% 급락해 이목이 쏠리고 있어요.'), false);
  assert.equal(fillerSentence('정부가 DSR 규제를 강화해 가계대출을 연 2%로 묶는 조치예요.'), false);
  assert.equal(unsourcedPeriod('5주 만에 하락했어요.', '서울 아파트값이 95주 만에 하락'), true);
  assert.equal(unsourcedPeriod('3달 연속 올랐어요.', '3개월 연속 상승'), false);
  assert.equal(unsourcedPeriod('1000일째 이어졌어요.', '1,000일째 이어진'), false);
});

test('금액 띄어쓰기(gpt-6-luna 요약이 붙여 썼다, 2026-12-04)', () => {
  assert.equal(spaceAmount('순이익은 2조619억원이에요.'), '순이익은 2조 619억 원이에요.');
  assert.equal(spaceAmount('103조6000억원을 투입해요.'), '103조 6,000억 원을 투입해요.');
  assert.equal(spaceAmount('1,300억 원에서 2,694억 원으로'), '1,300억 원에서 2,694억 원으로');
  assert.equal(spaceAmount('3조1,295억원'), '3조 1,295억 원');
});
