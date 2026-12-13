import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterKrxClose, closeFirst } from '../close-first';

const at = (hhmm: string, day = '2026-12-11') => new Date(`${day}T${hhmm}:00+09:00`).toISOString();
const art = (title: string, hhmm: string, day?: string) => ({ kind: 'article', title, published_at: at(hhmm, day) });

test('장 마감 뒤 글: 15:30부터 다음 날 9시 전까지(2026-12-13)', () => {
  assert.equal(afterKrxClose(at('15:29')), false);
  assert.equal(afterKrxClose(at('15:32')), true);
  assert.equal(afterKrxClose(at('08:59', '2026-12-12')), true);
  assert.equal(afterKrxClose(at('09:00', '2026-12-12')), false);
  assert.equal(afterKrxClose(null), false);
});

test('국내 증시 묶음은 가장 늦은 마감 뒤 글을 맨 앞에, 나머지 차례는 그대로(12-11 코스피 −5.36% 날)', () => {
  const rep = art('코스피 4%·나스닥3% 급락, 비트코인 4.7만달러 후퇴', '14:58');
  const a = art("코스피 '검은 금요일'···5% 급락해 5000선 '위태'", '15:47');
  const b = art("코스피 다시 5100선 아래로 '털썩'", '16:22');
  const c = art('반도체 장비 수주 늘어', '16:30');
  assert.deepEqual(closeFirst([rep, a, b, c]), [b, rep, a, c]);
  // 맨 앞이 이미 마감 뒤 글이거나, 국내 증시 이야기가 아니거나, 마감 뒤 글이 없으면 그대로
  assert.deepEqual(closeFirst([a, rep]), [a, rep]);
  const us = art('뉴욕증시 급락에 엔비디아 7% 추락', '10:00');
  assert.deepEqual(closeFirst([us, b]), [us, b]);
  const early = art('코스피 장중 2% 하락', '11:00');
  assert.deepEqual(closeFirst([rep, early]), [rep, early]);
  // 영상은 맨 앞으로 올리지 않는다
  const video = { ...b, kind: 'video' };
  assert.deepEqual(closeFirst([rep, video]), [rep, video]);
});
