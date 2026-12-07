import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hapsyo, hapsyoWord } from '../ai/hapsyo';
import { templateScript } from '../ai/script';

test('합쇼체: 운영 요약에 많이 나온 끝맺음(2026-12-07 7일 1,546문장)', () => {
  const cases: [string, string][] = [
    ['있어요', '있습니다'],
    ['밝혔어요', '밝혔습니다'],
    ['계획이에요', '계획입니다'],
    ['규모예요', '규모입니다'],
    ['아니에요', '아닙니다'],
    ['않아요', '않습니다'],
    ['해요', '합니다'],
    ['해당해요', '해당합니다'],
    ['돼요', '됩니다'],
    ['나와요', '나옵니다'],
    ['봐요', '봅니다'],
    ['보여요', '보입니다'],
    ['꼽혀요', '꼽힙니다'],
    ['높아져요', '높아집니다'],
    ['나눠요', '나눕니다'],
    ['줘요', '줍니다'],
    ['바뀌어요', '바뀝니다'],
    ['열어요', '엽니다'],
    ['나타나요', '나타납니다'],
    ['커요', '큽니다'],
    ['%였어요', '%였습니다'],
    ['4.4%예요', '4.4%입니다'],
  ];
  for (const [from, to] of cases) assert.equal(hapsyoWord(from), to, from);
});

test('합쇼체: 불규칙 활용', () => {
  assert.equal(hapsyoWord('어려워요'), '어렵습니다'); // ㅂ
  assert.equal(hapsyoWord('가까워요'), '가깝습니다');
  assert.equal(hapsyoWord('자연스러워요'), '자연스럽습니다');
  assert.equal(hapsyoWord('키워요'), '키웁니다'); // 우다는 ㅂ 불규칙이 아니다
  assert.equal(hapsyoWord('올라요'), '오릅니다'); // 르
  assert.equal(hapsyoWord('달라요'), '다릅니다');
  assert.equal(hapsyoWord('따라요'), '따릅니다');
  assert.equal(hapsyoWord('만들어요'), '만듭니다'); // ㄹ 줄기
  assert.equal(hapsyoWord('이어요'), '잇습니다'); // ㅅ
  assert.equal(hapsyoWord('도와요'), '돕습니다');
  assert.equal(hapsyoWord('바빠요'), '바쁩니다'); // 으
});

test('합쇼체: 귀로 헷갈리는 꼴과 이다를 따로 본다', () => {
  assert.equal(hapsyoWord('줄어요'), '줄어듭니다');
  assert.equal(hapsyoWord('늘어요'), '늘어납니다');
  assert.equal(hapsyoWord('거예요'), '것입니다');
  assert.equal(hapsyoWord('근거예요'), '근거입니다');
});

test('합쇼체: 모르는 꼴·물음은 그대로', () => {
  assert.equal(hapsyo('수출이 늘어 보이고요.'), '수출이 늘어 보이고요.');
  assert.equal(hapsyo('금리를 내릴까요?'), '금리를 내릴까요?');
  assert.equal(hapsyo('금리를 내릴까요.'), '금리를 내릴까요.');
  assert.equal(hapsyo('확인해 보세요.'), '확인해 보세요.');
  assert.equal(hapsyo('수요가 몰렸는데요.'), '수요가 몰렸는데요.');
  assert.equal(hapsyo('삼성전자, 4분기 영업이익 10조 원'), '삼성전자, 4분기 영업이익 10조 원');
});

test('합쇼체: 문장 끝 서술어만 바꾸고 문장부호는 둔다', () => {
  assert.equal(hapsyo('코스피가 2% 올랐어요.'), '코스피가 2% 올랐습니다.');
  assert.equal(hapsyo("정부는 '올해 안에 하겠다'고 밝혔어요."), "정부는 '올해 안에 하겠다'고 밝혔습니다.");
  assert.equal(hapsyo('대출 금리가 오를 수 있어요!'), '대출 금리가 오를 수 있습니다!');
});

test('듣기 대본은 합쇼체로 읽는다(제목·문단 번호는 그대로)', () => {
  const lines = templateScript({ model: '', title: '코스피 급락에 사이드카', short: '', body: ['코스피가 4.8% 내렸어요. 매도 사이드카가 발동됐어요.', '이번 주 변동성이 클 전망이에요.'] });
  assert.deepEqual(lines, [
    { text: '코스피 급락에 사이드카.' },
    { text: '코스피가 4.8% 내렸습니다.', para: 0 },
    { text: '매도 사이드카가 발동됐습니다.', para: 0 },
    { text: '이번 주 변동성이 클 전망입니다.', para: 1 },
  ]);
});
