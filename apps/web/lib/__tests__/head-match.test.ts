import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grams, headText, pickHead } from '../head-match';

const photo = (i: { photo: boolean }) => i.photo;
const item = (clusterId: number, title: string, short = '', has = true) => ({ clusterId, title, short, photo: has });

test('조각: 낱말 안 두 글자, 숫자 조각과 흔한 말끝은 뺀다', () => {
  assert.deepEqual([...grams('비트코인 1,470원 올랐어요')].sort(), ['랐어', '비트', '올랐', '코인', '트코'].sort());
  assert.equal(headText('하시는 국내·미국 주식, AI주 저평가', '국내·미국 주식'), '하시는  , AI주 저평가');
});

test('제목이 다른 흐름 얘기면 그 흐름과 그 흐름 사진으로(2026-12-04 비트코인 제목에 정비사업 사진)', () => {
  const flows = [
    { title: '정비사업 공사비 갈등', ids: [1, 2], fact: '정비사업 공사비가 3년 새 40% 올랐어요' },
    { title: '비트코인 보안 우려', ids: [3], fact: '양자컴퓨터 보안 우려로 비트코인이 반등분을 반납했어요' },
  ];
  const items = [
    item(1, '재건축·재개발 공사비 갈등 확산…조합·시공사 분쟁 늘어'),
    item(2, '서울 정비사업 착공 지연, 공사비 검증 강화'),
    item(3, '비트코인, 양자컴퓨터 보안 우려에 반등분 반납'),
  ];
  assert.deepEqual(pickHead('비트코인 보안 우려가 회복세를 되돌렸어요', { flow: 0 }, flows, items, photo), { flow: 1, photoId: 3 });
});

test('어디에나 있는 말(하락세) 하나로는 다른 흐름 소식 사진을 쓰지 않는다', () => {
  const flows = [{ title: '채권 수요가 몰렸어요', ids: [10] }, { title: '방어주', ids: [11] }];
  const items = [item(10, '우리투자증권 첫 공모채 수요예측 흥행', '', false), item(11, '국내 증시 하락세 속 음식료주 방어주로 주목', '증시 하락세')];
  assert.deepEqual(pickHead('시장금리 하락세가 부담을 덜어요', { flow: 0 }, flows, items, photo), { flow: 0, photoId: null });
});

test('제목과 맞는 흐름이 확실하지 않으면 원래 흐름 그대로, 그 흐름 사진도 제목과 겹칠 때만', () => {
  const flows = [{ title: '주담대 이자 부담 커져요', ids: [20] }, { title: '공공주택 공급', ids: [21] }];
  const items = [item(20, '주택담보대출 금리, 중소기업 대출보다 높아져…역대 최대 역전 폭'), item(21, 'LH, 수도권 공공주택 50만 가구 착공')];
  assert.deepEqual(pickHead('주담대 금리가 역대급으로 높아요', { flow: 0, about: '대출 이자' }, flows, items, photo), { flow: 0, photoId: 20 });
  // 흐름 소식이 제목과 하나도 안 겹치면 사진 없이
  assert.deepEqual(pickHead('연말 소비 심리가 살아나요', { flow: 1 }, flows, items, photo), { flow: 1, photoId: null });
});

test('고른 흐름에 사진이 없으면 제목 낱말이 둘 이상 든 다른 소식 사진', () => {
  const flows = [{ title: '증권사 개인정보 유출', ids: [30] }, { title: '금융권 보안에 경고등', ids: [31] }];
  const items = [item(30, '삼성증권 홈페이지 해킹', '', false), item(31, '금융보안원 점검 강화', '', false), item(32, '금융권 보안 총괄 금융보안원 해킹…개인정보 일부 유출')];
  assert.equal(pickHead('금융권 해킹 비상 걸린 아침', { flow: 1 }, flows, items, photo).photoId, 32);
});
