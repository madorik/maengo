import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertSilence, pauseCenterMs } from '../audio/wav';

const RATE = 24000;

/** ['tone', ms] = 말소리 대신 사인파, ['rest', ms] = 무음. 16비트 모노 PCM */
function pcmOf(parts: ['tone' | 'rest', number][]): Uint8Array {
  const samples = parts.flatMap(([kind, ms]) => Array.from({ length: (RATE * ms) / 1000 }, (_, i) => (kind === 'tone' ? Math.round(8000 * Math.sin(i / 5)) : 0)));
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  samples.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
}
const msOf = (pcm: Uint8Array) => (pcm.byteLength / 2 / RATE) * 1000;

test('쉼 가운데: 가장 긴 조용한 구간의 가운데', () => {
  // 말 500 · 쉼 100 · 말 100 · 쉼 600(1200~1800) · 말 500
  const pcm = pcmOf([['tone', 500], ['rest', 100], ['tone', 600], ['rest', 600], ['tone', 500]]);
  const c = pauseCenterMs(pcm, RATE, 400, 1900)!;
  assert.ok(Math.abs(c - 1500) <= 10, `가운데 ${c}`);
  // 조용한 곳이 없으면 null
  assert.equal(pauseCenterMs(pcmOf([['tone', 300]]), RATE, 0, 300), null);
});

test('무음 끼우기: 자리마다 길이만큼 늘고 앞뒤 소리는 그대로', () => {
  const pcm = pcmOf([['tone', 200], ['rest', 200], ['tone', 200]]);
  const out = insertSilence(pcm, RATE, [300], 320);
  assert.equal(Math.round(msOf(out)), 600 + 320);
  // 끼운 자리 앞은 원래와 같고, 뒤는 320ms 밀려 같다
  const at = ((RATE * 300) / 1000) * 2;
  const gap = ((RATE * 320) / 1000) * 2;
  assert.deepEqual(out.subarray(0, at), pcm.subarray(0, at));
  assert.ok(out.subarray(at, at + gap).every((b) => b === 0));
  assert.deepEqual(out.subarray(at + gap), pcm.subarray(at));
  // 여러 자리(차례가 뒤섞여도)
  assert.equal(Math.round(msOf(insertSilence(pcm, RATE, [500, 100], 100))), 800);
  // 자리가 없으면 그대로
  assert.equal(insertSilence(pcm, RATE, [], 100), pcm);
});
