import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seenJobKeys, seenKey } from '../seen';

// 2026-12-09 아침: 브리핑은 07:10(22:10Z 전날)에 만들고 알림은 08:40(23:40Z 전날)에
const U = 'u1';
const D = '2026-12-09';
const late = { user_id: U, date: D, slot: 'am' as const, built_at: '2026-12-08T22:10:00Z', notify_at: '2026-12-08T23:40:00Z' };
const feeds = [
  { user_id: U, date: D, slot: 'am', cluster_id: 1 },
  { user_id: U, date: D, slot: 'pm', cluster_id: 2 },
];

test('알림 전에 앵커 브리핑을 들었으면 본 것(2026-12-08)', () => {
  assert.deepEqual([...seenJobKeys([late], [{ user_id: U, date: D, slot: 'am' }], feeds, [])], [seenKey(U, D, 'am')]);
  // 오후 브리핑을 들은 건 아침 알림과 상관없다
  assert.equal(seenJobKeys([late], [{ user_id: U, date: D, slot: 'pm' }], feeds, []).size, 0);
});

test('그때 받은 소식을 브리핑을 만든 뒤에 읽거나 들었으면 본 것', () => {
  const read = (at: string, slotCluster = 1) => [{ user_id: U, cluster_id: slotCluster, read_at: at, listened_at: null }];
  assert.equal(seenJobKeys([late], [], feeds, read('2026-12-08T22:30:00Z')).size, 1);
  // 만들기 전(어제 같은 소식을 읽음)은 치지 않는다
  assert.equal(seenJobKeys([late], [], feeds, read('2026-12-08T12:00:00Z')).size, 0);
  // 오후 브리핑 소식을 읽은 건 치지 않는다
  assert.equal(seenJobKeys([late], [], feeds, read('2026-12-08T22:30:00Z', 2)).size, 0);
  // 들은 때만 있어도 친다
  assert.equal(seenJobKeys([late], [], feeds, [{ user_id: U, cluster_id: 1, read_at: null, listened_at: '2026-12-08T22:31:00Z' }]).size, 1);
});

test('같은 소식이 아침·오후에 다 있으면 오후에 읽은 것도 오후 줄에 친다', () => {
  const pm = { user_id: U, date: D, slot: 'pm' as const, built_at: '2026-12-09T08:10:00Z', notify_at: '2026-12-09T10:00:00Z' };
  const both = [...feeds, { user_id: U, date: D, slot: 'pm', cluster_id: 1 }];
  const r = [{ user_id: U, cluster_id: 1, read_at: '2026-12-09T08:30:00Z', listened_at: null }];
  assert.deepEqual([...seenJobKeys([pm], [], both, r)], [seenKey(U, D, 'pm')]);
});

test('알림을 고르지 않아 만들자마자 보내는 줄은 볼 틈이 없어 보지 않는다', () => {
  const now = { ...late, notify_at: late.built_at };
  assert.equal(seenJobKeys([now], [{ user_id: U, date: D, slot: 'am' }], feeds, []).size, 0);
});
