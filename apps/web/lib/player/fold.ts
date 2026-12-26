import { useSyncExternalStore } from "react";

// 아래 듣기 막대를 접어 두었는지(2026-12-26 사용자 '오늘 오전 브리핑 이거 열고 닫기 가능하게 해줘. 거슬린다').
// 접으면 오른쪽 아래 작은 앵커 얼굴만 남고, 누르면 다시 펴진다. 이 기기에 남겨 앱을 다시 열어도 접힌 채로 둔다.
// 저장소를 못 쓰면 이번 실행에서만 접는다

const KEY = "maengo_player_folded";
let state: boolean | undefined;
const listeners = new Set<() => void>();

function snapshot(): boolean {
  if (state === undefined) {
    try {
      state = localStorage.getItem(KEY) === "1";
    } catch {
      state = false;
    }
  }
  return state;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** 막대를 접거나 편다 */
export function setPlayerFolded(v: boolean) {
  state = v;
  try {
    if (v) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

/** 막대를 접어 두었는지. 서버 그림에서는 펴진 것으로 */
export const usePlayerFolded = () => useSyncExternalStore(subscribe, snapshot, () => false);

/**
 * 지금 접힌 모양으로 보일지. 접어 두었어도 기능 안내가 막대를 짚는 동안과, 브리핑 알림을 눌러 들어온 브리핑(들으러 온 것)에서는 편다.
 * 그 브리핑에서 다시 접으면(refolded) 접힌 채로
 */
export function showFolded(o: { folded: boolean; touring: boolean; fromPush: boolean; refolded: boolean }): boolean {
  return o.folded && !o.touring && (!o.fromPush || o.refolded);
}
