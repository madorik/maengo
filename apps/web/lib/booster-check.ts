// 핫부스터 팝업(components/premium/BoosterPopup.tsx)에게 '지금 다시 물어봐'를 보내는 신호. 팝업은 원래 화면을 옮길 때마다 묻는다.
// 화면이 핫부스터 까닭을 막 남겼거나(리포트 방문·1분 긴급 브리핑 끝) 남겨 둔 까닭이 막 맞아떨어질 순간(오늘 소식을 끝까지 들음, 2026-12-12)에 보낸다.
// 플레이어처럼 큰 팝업을 들이지 않을 곳도 쓰게 팝업 파일 밖에 둔다.

export const BOOSTER_CHECK_EVENT = "maengo:booster-check";

/** 신호에 실어 보내는 것: 이번에 물어서 팝업이 떴는지 알려 줄 곳. 팝업이 받았으면 taken을 켠다(없으면 바로 false) */
export type BoosterCheckDetail = { done?: (opened: boolean) => void; taken?: boolean };

/** 팝업이 받고도 답이 늦을 때 기다리는 한도(ms). 다시 온 사람 권유는 2.5초 뒤에 띄우고 스토어도 불러야 한다 */
const ANSWER_MS = 8000;

/** 팝업이 다시 묻게 한다(답은 기다리지 않는다) */
export function askBoosterAgain(): void {
  window.dispatchEvent(new Event(BOOSTER_CHECK_EVENT));
}

/**
 * 팝업이 다시 묻고, 그래서 팝업이 떴는지 돌려준다. 별점 부탁처럼 같은 순간 다른 창을 띄울 곳이
 * 핫부스터가 뜨면 이번엔 물러서도록(두 창이 한꺼번에 뜨지 않게). 팝업이 없으면(Premium·웹) 바로 false.
 * waitMs: 이만큼 기다려도 답이 없으면 false(다른 띠가 닫히길 기다리는 중일 수 있다). 바로 다른 창을 열어야 하는 곳은 짧게 준다
 */
export function checkBooster(waitMs = ANSWER_MS): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (opened: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(opened);
    };
    const timer = window.setTimeout(() => done(false), waitMs);
    const detail: BoosterCheckDetail = { done };
    window.dispatchEvent(new CustomEvent<BoosterCheckDetail>(BOOSTER_CHECK_EVENT, { detail }));
    if (!detail.taken) done(false);
  });
}
