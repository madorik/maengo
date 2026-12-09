import { useSyncExternalStore } from "react";

// 오늘 플레이어가 지금 보여 주고 조작하는 쪽(2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로').
// - anchor: 앵커 브리핑(원고 하나를 앵커 목소리로, components/providers/AnchorProvider.tsx)
// - today: 오늘 소식(소식마다 이어 듣기, components/providers/PlayerProvider.tsx)
// 고른 적 없으면 앵커 브리핑이다. Free도 앵커 앞부분(20~30초)부터 듣고 오늘 소식으로 저절로 이어 간다
// (2026-12-09 사용자 '1, 4' — Premium 유도 검토 4번 '앵커를 Free가 맛보게': 12-06~12-09 앵커를 들은 Free가 6번뿐이었다. 그 전엔 Free 기본이 오늘 소식).
// 이 기기에 남기는 값은 둘이다:
// - 직접 고른 쪽(창의 탭, 이슈 분석 옆 앵커 버튼, 출퇴근 알림으로 들어옴): 'anchor'·'today', 바꿀 때까지 그대로
// - 그 브리핑에서만('today@2026-12-09:am'): 앵커를 다 듣고 오늘 소식으로 넘어갔거나 오늘 소식을 틀었을 때. 다음 브리핑이 오면 다시 앵커부터
//   (예전엔 이것도 계속 남아, 앵커를 한 번 듣고 넘어간 Premium도 다음 브리핑부터 오늘 소식이 먼저 보였다)
// 출퇴근 알림으로 들어오면 앵커 브리핑으로 바꾼다(lib/native/shell.ts go, components/AnalyticsSession.tsx)

export type Program = "anchor" | "today";

const KEY = "maengo_player_program";
let state: string | null | undefined;
const listeners = new Set<() => void>();

/** 브리핑 열쇠('2026-12-09:am'). 앵커 플레이어(AnchorProvider)와 같은 꼴 */
export const briefingKey = (date: string, slot: string | null | undefined) => `${date}:${slot ?? "am"}`;

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function snapshot(): string | null {
  if (state === undefined) state = read();
  return state;
}

function parse(v: string | null): { p: Program; briefing: string | null } | null {
  if (!v) return null;
  const at = v.indexOf("@");
  const p = at < 0 ? v : v.slice(0, at);
  return p === "anchor" || p === "today" ? { p, briefing: at < 0 ? null : v.slice(at + 1) } : null;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/**
 * 쪽을 바꿀 때 남길 값. briefing을 주면 그 브리핑에서만(다음 브리핑엔 기본으로).
 * 직접 고른 같은 쪽은 그 브리핑에서만으로 바꾸지 않는다(오늘 소식을 골라 둔 사람이 계속 오늘 소식부터 듣게)
 */
export function nextProgramValue(stored: string | null, p: Program, briefing?: string): string {
  const cur = parse(stored);
  if (briefing && cur && !cur.briefing && cur.p === p) return stored!;
  return briefing ? `${p}@${briefing}` : p;
}

/** 남긴 값으로 지금 브리핑에서 보여 줄 쪽. 고른 적 없거나 다른 브리핑에서만 고른 것이면 fallback */
export function programOf(stored: string | null, fallback: Program, briefing: string): Program {
  const v = parse(stored);
  return v && (!v.briefing || v.briefing === briefing) ? v.p : fallback;
}

/** 쪽을 바꾸고 이 기기에 남긴다(nextProgramValue) */
export function setProgram(p: Program, { briefing }: { briefing?: string } = {}) {
  const v = nextProgramValue(snapshot(), p, briefing);
  if (state === v) return;
  state = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {}
  listeners.forEach((l) => l());
}

/** 지금 브리핑(briefingKey)에서 보여 줄 쪽(programOf) */
export function useProgram(fallback: Program, briefing: string): Program {
  return programOf(useSyncExternalStore(subscribe, snapshot, () => null), fallback, briefing);
}
