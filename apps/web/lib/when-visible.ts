/** 화면이 보이면 바로, 꺼져 있거나 앱이 뒤에 있으면 다시 보일 때 한 번 부른다(안 보는 사이 핫부스터 타이머가 흐르지 않게) */
export function whenVisible(fn: () => void): void {
  if (document.visibilityState === "visible") return fn();
  const onShow = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", onShow);
    fn();
  };
  document.addEventListener("visibilitychange", onShow);
}
