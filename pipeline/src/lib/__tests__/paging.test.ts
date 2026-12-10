import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectAfterId } from '../paging';

test('id 차례로 끝까지: 마지막 id 다음부터 받고, 한 쪽보다 적게 오면 멈춘다', async () => {
  const all = Array.from({ length: 7 }, (_, k) => ({ id: (k + 1) * 10 }));
  const asked: number[] = [];
  const rows = await selectAfterId<{ id: number }>(async (after, limit) => {
    asked.push(after);
    return { data: all.filter((r) => r.id > after).slice(0, limit), error: null };
  }, 3);
  assert.deepEqual(rows.map((r) => r.id), [10, 20, 30, 40, 50, 60, 70]);
  assert.deepEqual(asked, [0, 30, 60]);
  await assert.rejects(selectAfterId(async () => ({ data: null, error: { message: '실패' } })), /실패/);
});

test('start를 주면 그 id 다음부터 받는다', async () => {
  const all = Array.from({ length: 7 }, (_, k) => ({ id: (k + 1) * 10 }));
  const asked: number[] = [];
  const rows = await selectAfterId<{ id: number }>(
    async (after, limit) => {
      asked.push(after);
      return { data: all.filter((r) => r.id > after).slice(0, limit), error: null };
    },
    3,
    39,
  );
  assert.deepEqual(rows.map((r) => r.id), [40, 50, 60, 70]);
  assert.deepEqual(asked, [39, 60]);
});
