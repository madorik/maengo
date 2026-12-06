import { useSyncExternalStore } from "react";

// 오늘 플레이어가 지금 보여 주고 조작하는 쪽(2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로').
// - anchor: 앵커 브리핑(원고 하나를 앵커 목소리로, components/providers/AnchorProvider.tsx)
// - today: 오늘 소식(소식마다 이어 듣기, components/providers/PlayerProvider.tsx)
// 마지막에 고른 쪽을 이 기기에 남긴다. 고른 적 없으면 화면이 정한 기본(Premium 앵커 브리핑, Free 오늘 소식)을 쓴다.
// 출퇴근 알림으로 들어오면 앵커 브리핑으로 바꾼다(lib/native/shell.ts go, components/AnalyticsSession.tsx)

export type Program = "anchor" | "today";

const KEY = "maengo_player_program";
let state: Program | null | undefined;
const listeners = new Set<() => void>();

function read(): Program | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "anchor" || v === "today" ? v : null;
  } catch {
    return null;
  }
}

function snapshot(): Program | null {
  if (state === undefined) state = read();
  return state;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** 쪽을 바꾸고 이 기기에 남긴다 */
export function setProgram(p: Program) {
  state = p;
  try {
    localStorage.setItem(KEY, p);
  } catch {}
  listeners.forEach((l) => l());
}

/** 지금 쪽. 고른 적 없으면 fallback */
export function useProgram(fallback: Program): Program {
  return useSyncExternalStore(subscribe, snapshot, () => null) ?? fallback;
}
