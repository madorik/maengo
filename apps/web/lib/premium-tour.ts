// Premium 혜택 보기(2026-12-03 사용자): 결제·체험을 마치면 고마워요 화면(PremiumWelcome)의 'Premium 혜택 보기'로 실제 화면을 차례로 돈다.
//   1 이번 주 일정: Free 때 왕관이 달려 있던 곳(딥리서치 자세히 보기·결과 알림 종)이 그 자리에서 풀린다. 일정 내용은 2027-01-02부터 Free도 다 본다
//   2 오늘 이슈 분석: '다음에 확인할 것' 종의 왕관이 풀리고, '네, 알려주세요'로 결과 알림을 켠다
//   3 알림 시각(설정 > 알림, 2026-12-09 사용자 '1,2,3 다 하고'): '브리핑 알림, 몇 시에 받을까요?' → 줄을 눌러 시각 바퀴로 고르거나 '이대로 받을게요'.
//     결제자 셋 중 퇴근길 시각을 직접 고른 한 명만 알림으로 이틀 내리 돌아왔고, 07:10·17:10 그대로인 둘은 결제 뒤 발길이 끊겼다
//   4 브리핑 듣기: '들어 보기'로 새 목소리 재생, 떠 있는 플레이어의 맹고가 금빛 맹고로 바뀐다(사용자: 이 애니메이션은 마지막에 브리핑 들을 때).
//     마지막 카드는 다음에 받을 결과 알림 한 줄('내일 미국 FOMC 결과가 나오면 바로 알려 드려요', 없으면 Premium 목소리 문장)
// 진행 단계는 sessionStorage에 두어 화면을 옮기거나 새로 고침해도 이어 간다. 화면의 풀리는 움직임은 <html data-unlock="1|2">일 때만
// 그리는 장식(globals.css 'Premium 혜택 보기')이라, 단계에 들어설 때 이 표시를 붙였다가 움직임이 끝나면 뗀다.

export type TourStep = 1 | 2 | 3 | 4;
/** 단계 수(카드의 'Premium 혜택 n/4') */
export const TOUR_STEPS = 4;

export interface TourState {
  step: TourStep;
  /** 풀리는 움직임을 이미 보여 준 단계(다시 오면 안내 카드만) */
  played: TourStep[];
  /** 2단계에서 다음에 확인할 것이 있는 이슈를 열어 줬다(다시 오면 또 열지 않는다) */
  insightOpened?: boolean;
  /** 2단계에서 '네, 알려주세요'를 눌렀다 */
  followed?: boolean;
  /** 3단계에서 알림 시각을 저장했다 */
  timed?: boolean;
  /** 4단계에서 '들어 보기'를 눌렀다 */
  listened?: boolean;
}

const KEY = "maengo_premium_tour";
const MORPH_KEY = "maengo_player_morph";
const EVENT = "maengo:premium-tour";

/** 단계마다 풀리는 움직임이 끝나는 때(ms). 이때 안내 카드를 올리고 data-unlock을 뗀다 */
export const UNLOCK_MS: Record<1 | 2, number> = { 1: 4000, 2: 2900 };

function read(): TourState | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as TourState;
    return v && [1, 2, 3, 4].includes(v.step) ? v : null;
  } catch {
    return null;
  }
}

let cached: TourState | null | undefined;

export function tourState(): TourState | null {
  if (cached === undefined) cached = typeof window === "undefined" ? null : read();
  return cached;
}

function emit() {
  window.dispatchEvent(new Event(EVENT));
}

export function setTourState(next: TourState | null) {
  cached = next;
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
    else sessionStorage.removeItem(KEY);
  } catch {}
  emit();
}

export function subscribeTour(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** 풀리는 움직임 표시. 화면을 옮기기 전에 붙여야 새 화면이 처음부터 잠긴 모습으로 그려진다 */
export function markUnlock(step: 1 | 2 | null) {
  const el = document.documentElement;
  if (step) el.dataset.unlock = String(step);
  else delete el.dataset.unlock;
}

/** 혜택 보기 시작(고마워요 화면·설정 > 플랜). replay면 움직임 없이 안내 카드만 따라간다(설정에서 다시 볼 때) */
export function startTour({ replay = false }: { replay?: boolean } = {}) {
  setTourState({ step: 1, played: replay ? [1, 2] : [] });
  if (!replay) markUnlock(1);
}

export function endTour() {
  markUnlock(null);
  setTourState(null);
}

// ---------- 플레이어 맹고가 금빛으로(3단계 '들어 보기') ----------

let morphCached: boolean | undefined;

export function playerMorphPending(): boolean {
  if (morphCached === undefined) {
    try {
      morphCached = typeof window !== "undefined" && sessionStorage.getItem(MORPH_KEY) === "1";
    } catch {
      morphCached = false;
    }
  }
  return morphCached;
}

export function setPlayerMorph(on: boolean) {
  morphCached = on;
  try {
    if (on) sessionStorage.setItem(MORPH_KEY, "1");
    else sessionStorage.removeItem(MORPH_KEY);
  } catch {}
  emit();
}

// ---------- 화면 사이 신호(안내 카드 → 오늘 이슈 분석) ----------

export const TOUR_FOLLOW_EVENT = "maengo:premium-tour-follow";
export const TOUR_CLOSE_INSIGHT_EVENT = "maengo:premium-tour-close-insight";
/** 설정 > 알림 시각을 저장했다(components/settings/PushTimeRows.tsx → 3단계 카드) */
export const TOUR_PUSH_TIME_EVENT = "maengo:push-time-saved";
