import assert from 'node:assert/strict';
import { test } from 'node:test';

/** 브라우저 저장소 흉내(글자만 담는다) */
const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
};
const local = store();
const session = store();
Object.assign(globalThis, { window: globalThis, localStorage: local, sessionStorage: session });

test('안내에서 들은 사람은 앱을 닫았다 다시 열어도 들은 것으로 시작한다(2026-12-28: 알림 묻기가 다시 맨 끝으로 밀렸다)', async () => {
  const t = await import('../feature-tour-state');
  t.startTour();
  assert.deepEqual(t.tourState(), { step: 0 }, '아직 안 들었으면 맨 끝에서 묻는다');
  t.setTour({ step: 1, heard: true, listening: true });
  // 앱을 닫으면 진행 상태만 지워진다
  t.setTour(null);
  session.clear();
  t.startTour();
  assert.deepEqual(t.tourState(), { step: 0, heard: true });
  // 안내를 끝낸 기기에서는 다시 시작하지 않는다
  t.endTour();
  t.startTour();
  assert.equal(t.tourState(), null);
});
