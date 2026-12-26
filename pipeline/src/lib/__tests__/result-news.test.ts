import assert from 'node:assert/strict';
import test from 'node:test';
import { overnightResults, tellsResult } from '../result-news';

test('출근길이 전할 밤사이 결과: 전날 17:10 뒤에 나온 것만', () => {
  const o = {
    events: [{ title: '미국 소매판매' }, { title: '일본은행' }],
    results: { '0': { at: '2026-12-16T14:30:00Z', sources: [{ url: 'u1' }] }, '1': { at: '2026-12-16T03:30:00Z', sources: [] } },
    resultWatch: { '0': { keywords: ['소매판매'], extra: ['美 소매판매'], seen: [], checkedAt: '' } },
  } as never;
  const list = overnightResults([o], '2026-12-17', new Date('2026-12-16T22:10:00Z'));
  assert.deepEqual(list, [{ title: '미국 소매판매', urls: ['u1'], keywords: ['소매판매', '美 소매판매'] }]);
  assert.equal(tellsResult(list[0]!, '미국 11월 소매판매 보합 기록', 8), true);
  assert.equal(tellsResult(list[0]!, '미국 11월 소매판매 보합 기록', 30), false);
  assert.equal(tellsResult(list[0]!, '삼성전자 신제품 공개', 3), false);
  assert.equal(tellsResult(list[0]!, '뉴욕증시 마감, 소매판매 안도에 3대 지수 상승', 3), false); // 줄기 첫 자리(뉴욕 마감)를 빼지 않게
});
