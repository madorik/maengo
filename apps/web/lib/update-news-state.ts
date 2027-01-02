import { useSyncExternalStore } from "react";
import { noticesOf, UPDATE_NEWS_ID, type UpdateNewsKind } from "@/lib/update-news";

/**
 * '업데이트 소식' 팝업(components/app/UpdateNews.tsx)이 어디까지 왔는지. 앱을 열 때 묻는 것들(듣기 권유·알림 띠·리포트 알림·핫부스터·앱 받기)이 보고 쉰다:
 * 팝업을 닫자마자 줄줄이 묻지 않게. 컴포넌트 파일에 두면 서로 돌아 물려 이 모듈로 뗐다(lib/feature-tour-state.ts와 같은 까닭)
 */

const SEEN_KEY = "maengo_update_news_seen";
/** 닫은 뒤 이만큼은 쉰다. 앱을 끄지 않고 두는 사람도 저녁 브리핑에는 다시 묻는다 */
const QUIET_MS = 3 * 3600_000;

/** none 띄울 일 없음 · waiting 띄울 참 · open 떠 있음 · done 이번 실행에서 닫음 */
type Phase = "none" | "waiting" | "open" | "done";
let phase: Phase = "none";
let doneAt = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function setUpdateNewsPhase(next: Phase) {
  if (phase === next) return;
  phase = next;
  if (next === "done") doneAt = Date.now();
  listeners.forEach((l) => l());
}

/** 앱을 열 때 묻는 것들이 지금 쉬어야 하는지: 팝업을 띄울 참이거나 떠 있거나 막 닫았다 */
export const updateNewsQuiet = (): boolean => phase === "waiting" || phase === "open" || (phase === "done" && Date.now() - doneAt < QUIET_MS);
export const useUpdateNewsQuiet = () => useSyncExternalStore(subscribe, updateNewsQuiet, () => false);

/** 이 기기에서 본 판들(쉼표로 이은 ID). 저장소를 못 쓰면 빈 것 */
function seenHere(): string[] {
  try {
    return (localStorage.getItem(SEEN_KEY) ?? "").split(",").filter(Boolean);
  } catch {
    return [];
  }
}
/** 이 기기에서 이미 봤는지. 서버 기록이 실패했어도 같은 기기에서는 다시 뜨지 않게. 저장소를 못 쓰면 서버 기록만 믿는다 */
export const updateNewsSeenHere = (kind: UpdateNewsKind): boolean => seenHere().includes(UPDATE_NEWS_ID[kind]);
export function markUpdateNewsSeen(kind: UpdateNewsKind) {
  try {
    localStorage.setItem(SEEN_KEY, [...new Set([...seenHere(), ...noticesOf(kind)])].join(","));
  } catch {}
}
