import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewAlerts } from '../review-notice';

const note = (action: string) => ({ key: '큰 제목', problem: '소식에 없는 까닭', before: '앞', after: action === 'fixed' ? '뒤' : null, action });
const review = (...actions: string[]) => ({ at: '2027-01-02T00:00:00Z', model: 'm', notes: actions.map(note) }) as never;

test('관리자 종: AI 재검토가 스스로 고치거나 뺀 것은 알리지 않는다(2027-01-02 사용자)', () => {
  assert.deepEqual(reviewAlerts(review('fixed', 'dropped'), '오늘 출근길 브리핑'), []);
  assert.deepEqual(reviewAlerts(review(), '오늘 출근길 브리핑'), []);
  assert.deepEqual(reviewAlerts(null, '오늘 출근길 브리핑'), []);
});

test('관리자 종: 못 고친 곳과 검수를 못 한 것은 그대로 알린다', () => {
  const [a, ...rest] = reviewAlerts(review('fixed', 'kept'), '오늘 출근길 브리핑');
  assert.equal(a!.title, '오늘 출근길 브리핑에 못 고친 곳이 1곳 있어요');
  assert.equal(a!.detail, "큰 제목 소식에 없는 까닭: '앞'");
  assert.equal(rest.length, 0);
  assert.match(reviewAlerts({ at: '', model: 'm', notes: [], error: '시간 초과' } as never, '오늘 출근길 브리핑')[0]!.title, /검수를 못 했어요/);
});
