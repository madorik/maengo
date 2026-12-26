import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UPDATE_NEWS_ITEMS, updateNewsDue } from '../update-news';

const at = (s: string) => Date.parse(s);
const OLD = at('2026-12-20T09:00:00+09:00');

test('업데이트 소식: 개편 전 가입자에게 월요일 아침 브리핑부터', () => {
  assert.equal(updateNewsDue({ createdAt: OLD, demo: false, now: at('2026-12-28T07:10:00+09:00') }), true);
  assert.equal(updateNewsDue({ createdAt: OLD, demo: false, now: at('2027-01-20T12:00:00+09:00') }), true);
  // 새 순서 브리핑이 나오기 전·기간이 지난 뒤
  assert.equal(updateNewsDue({ createdAt: OLD, demo: false, now: at('2026-12-28T07:09:59+09:00') }), false);
  assert.equal(updateNewsDue({ createdAt: OLD, demo: false, now: at('2027-02-01T00:00:00+09:00') }), false);
});

test('업데이트 소식: 개편 뒤 가입자·데모·가입 시각을 모르는 회원에겐 띄우지 않는다', () => {
  const now = at('2026-12-29T08:00:00+09:00');
  assert.equal(updateNewsDue({ createdAt: at('2026-12-26T14:00:00+09:00'), demo: false, now }), false);
  assert.equal(updateNewsDue({ createdAt: at('2026-12-28T10:00:00+09:00'), demo: false, now }), false);
  assert.equal(updateNewsDue({ createdAt: OLD, demo: true, now }), false);
  assert.equal(updateNewsDue({ createdAt: NaN, demo: false, now }), false);
});

test('업데이트 소식 문구: 아래 메뉴 이름 셋, 쓰지 않기로 한 말은 없다', () => {
  assert.deepEqual(UPDATE_NEWS_ITEMS.map((i) => i.menu), ['브리핑', '증시', '일정']);
  const all = UPDATE_NEWS_ITEMS.flatMap((i) => [i.title, ...i.lines]).join(' ');
  assert.doesNotMatch(all, /돈|맹고|…/);
});
