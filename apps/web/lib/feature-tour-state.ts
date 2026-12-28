import { useSyncExternalStore } from "react";

/**
 * 가입 직후 기능 안내(components/today/FeatureTour.tsx)의 진행 상태. 안내를 그리는 쪽 말고도 리포트 알림(ReportToast)·
 * 듣기 권유(ListenOffer)·웹 앱 권유 띠가 '안내 전·안내 중·막 끝남'을 본다(2026-12-19 온보딩 점검 '첫 3초 비우기'·'안내 직후 같은 말 되묻지 않기').
 * 컴포넌트 파일에 두면 TodayProvider → FeatureTour → AnchorProvider → TodayProvider로 돌아 이 모듈로 뗐다.
 * 화면을 옮겨도 이어지게 모듈에 두고, 새로 고침에 대비해 sessionStorage에도. 본 것은 이 기기(localStorage)에만 남긴다
 */

const TOUR_KEY = "maengo_feature_tour_seen";
const STATE_KEY = "maengo_feature_tour_state";
/**
 * 안내에서 '지금 들어 보기'를 누른 적이 있는지. 안내 도중 앱을 닫으면 진행 상태(sessionStorage)가 지워져, 이미 들은 사람도 다시 열었을 때 알림 묻기가 맨 끝으로 밀렸다
 * (2026-12-28 점검: 12-27 밤 가입한 사람이 듣고도 4장 중 3장째에서 나가 알림을 한 번도 못 물었다). 이 기기에 남겨 다음에 열어도 둘째 장에서 묻는다
 */
const HEARD_KEY = "maengo_feature_tour_heard";
const heardBefore = () => {
  try {
    return localStorage.getItem(HEARD_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * heard: 첫 카드에서 '지금 들어 보기'를 눌렀는지(눌렀으면 알림 묻기 카드가 그 바로 다음, 아니면 맨 끝, 2026-12-26). listening: 그걸 눌러 듣는 동안(안내를 접어 둔다)
 */
export type TourState = { step: number; heard?: boolean; listening?: boolean } | null;

const listeners = new Set<() => void>();
export const subscribeTour = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function load(): TourState {
  if (typeof window === "undefined") return null;
  try {
    // 듣던 중 새로 고침하면 소리가 끊기니 듣기 대기는 잇지 않는다(다음 단계부터)
    const v = JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "null") as { step?: unknown; heard?: unknown } | null;
    return v && typeof v.step === "number" ? { step: v.step, ...(v.heard === true ? { heard: true } : {}) } : null;
  } catch {
    return null;
  }
}
let state: TourState = load();
/** 이번에 앱을 연 동안 안내를 끝냈는지(끝낸 직후의 권유·리포트 알림을 거른다). 앱을 다시 열면 지워진다 */
let endedHere = false;

export const tourState = (): TourState => state;
export function setTour(next: TourState) {
  state = next;
  try {
    if (next?.heard) localStorage.setItem(HEARD_KEY, "1");
    if (next) sessionStorage.setItem(STATE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STATE_KEY);
  } catch {}
  listeners.forEach((l) => l());
}

export const tourSeenHere = () => {
  try {
    return localStorage.getItem(TOUR_KEY) === "1";
  } catch {
    return true; // 저장소를 못 쓰면 매번 뜨지 않게 본 것으로
  }
};

/** 안내를 끝냈다(끝까지·바로 써 보기·Esc). 이 기기에 '봤음'을 남기고 이번 실행에 '막 끝남'으로 둔다 */
export function endTour() {
  try {
    localStorage.setItem(TOUR_KEY, "1");
  } catch {}
  endedHere = true;
  setTour(null);
}

/**
 * 오늘 화면에 소식이 들어와 아래 막대가 그려지면(처음 온 회원) 부른다. 이미 봤거나 진행 중이면 아무것도 안 한다.
 * 2026-12-19 온보딩 점검 1번: 전엔 이슈 분석이 그려진 뒤에 시작해 새 회원은 가입 뒤 중앙값 33초(90%는 150초 안)를 기다렸고,
 * 그사이 나간 사람은 알림 묻기(2단계)를 한 번도 못 봤다. 첫 짚을 곳이 막대(재생 버튼)라 분석을 기다릴 까닭이 없다
 */
export function startTour() {
  if (state || tourSeenHere()) return;
  setTour({ step: 0, ...(heardBefore() ? { heard: true } : {}) });
}

/** 'ahead' 아직 안 봄(안내 전·안내 중) · 'ended' 이번 실행에서 막 끝냄 · 'seen' 전에 봄. 서버에서는 안 본 것으로 */
export type TourPhase = "ahead" | "ended" | "seen";
const phaseNow = (): TourPhase => (!tourSeenHere() ? "ahead" : endedHere ? "ended" : "seen");
export function useTourPhase(): TourPhase {
  return useSyncExternalStore(subscribeTour, phaseNow, () => "ahead");
}

/** 이 기기에서 기능 안내를 이미 봤는지(가입 축하 팝업은 그 뒤에 뜬다). 끝나는 순간 바뀐다. 서버에서는 안 본 것으로 */
export function useTourSeen(): boolean {
  return useTourPhase() !== "ahead";
}
