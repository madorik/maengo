import { waitTips } from "./labels";

// 기다림 꿀팁 차례(2026-12-04 사용자 '차례대로해'): 기다릴 때마다 다음 팁, 끝까지 가면 처음으로. 이 기기에 플랜별로 기억한다.
// 저장소를 못 쓰면 늘 첫 팁(화면과 음성은 같은 번호를 쓰니 어긋나지 않는다)

const key = (premium: boolean) => `maengo_wait_tip_${premium ? "p" : "f"}`;

/** 다음 기다림에 들려줄 팁 번호(바꾸지 않는다, 미리 받아 둘 파일을 고를 때) */
export function peekWaitTip(premium: boolean): number {
  try {
    const n = Number(localStorage.getItem(key(premium)));
    return Number.isInteger(n) && n >= 0 ? n % waitTips(premium).length : 0;
  } catch {
    return 0;
  }
}

/** 다음 번호로 넘긴다(꿀팁을 들을 만큼 기다렸을 때, PlayerProvider stopWait) */
export function advanceWaitTip(premium: boolean): void {
  const n = peekWaitTip(premium);
  try {
    localStorage.setItem(key(premium), String((n + 1) % waitTips(premium).length));
  } catch {}
}
