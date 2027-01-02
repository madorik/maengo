import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noticesOf, UPDATE_NEWS_ITEMS, updateNewsItems, updateNewsKinds, updateNewsPick } from '../update-news';

const at = (s: string) => Date.parse(s);
const OLD = at('2026-12-20T09:00:00+09:00');
const NEW = at('2026-12-28T10:00:00+09:00');
const NOW = at('2027-01-05T08:00:00+09:00');
const kinds = (o: Partial<Parameters<typeof updateNewsKinds>[0]>) => updateNewsKinds({ createdAt: OLD, demo: false, premium: false, now: NOW, ...o });
const pick = (o: Parameters<typeof kinds>[0], ...seen: string[]) => updateNewsPick(kinds(o), new Set(seen));

test('업데이트 소식: 12-26 것을 못 본 기존 회원에게 전체 판, 이미 봤거나 그 뒤 가입한 Free에게 짧은 판', () => {
  assert.equal(pick({}), 'full');
  assert.equal(pick({}, '2026-12-26'), 'open');
  assert.equal(pick({ createdAt: NEW }), 'open');
  // 한 사람에게 하나만: 전체 판을 보면 짧은 판도 본 것으로 적는다
  assert.equal(pick({}, ...noticesOf('full')), null);
  assert.equal(pick({ createdAt: NEW }, ...noticesOf('open')), null);
});

test('업데이트 소식: Premium에겐 열린 것만 알리는 짧은 판을 띄우지 않는다', () => {
  assert.equal(pick({ premium: true }), 'full');
  assert.equal(pick({ premium: true }, '2026-12-26'), null);
  assert.equal(pick({ premium: true, createdAt: NEW }), null);
});

test('업데이트 소식: 연 뒤에 가입한 사람·데모·가입 시각을 모르는 회원, 기간 밖에는 띄우지 않는다', () => {
  assert.deepEqual(kinds({ createdAt: at('2027-01-02T13:30:00+09:00') }), []);
  assert.deepEqual(kinds({ demo: true }), []);
  assert.deepEqual(kinds({ createdAt: NaN }), []);
  assert.deepEqual(kinds({ now: at('2026-12-28T07:09:59+09:00') }), []);
  assert.deepEqual(kinds({ now: at('2027-02-01T00:00:00+09:00') }), []);
});

test('업데이트 소식 문구: 메뉴 이름은 아래 메뉴와 같고, 쓰지 않기로 한 말은 없다', () => {
  assert.deepEqual(UPDATE_NEWS_ITEMS.full.map((i) => i.menu), ['브리핑', '증시', '일정']);
  assert.deepEqual(UPDATE_NEWS_ITEMS.open.map((i) => i.menu), ['브리핑', '증시', '일정']);
  const all = Object.values(UPDATE_NEWS_ITEMS).flat().flatMap((i) => [i.title, ...i.lines]).join(' ');
  assert.doesNotMatch(all, /돈|맹고|…|Premium/);
  // 결제한 사람에게 'Free로 볼 수 있어요'라고 하지 않는다
  const text = (premium: boolean) => updateNewsItems('full', premium).flatMap((i) => i.lines).join(' ');
  assert.match(text(false), /기사 분석과 급등락 이유도 Free로 볼 수 있어요/);
  assert.match(text(true), /기사 분석과 급등락 이유도 볼 수 있어요/);
  assert.doesNotMatch(text(true), /Free/);
  assert.ok(updateNewsItems('full', true).every((i) => i.lines.length >= 2));
});
