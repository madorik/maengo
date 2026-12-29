import { BRIEFING_TIMES } from "@maengo/core/kst";

// 이 기기에서 그 브리핑을 처음 여는지(2026-12-29 1안). 처음이면 '새로 도착'과 함께 남색 머리가 위에서 한 번 내려오고 제목 밑줄이 그어진다.
// '이번에 연 동안'은 앱을 뒤로 보내기 전까지: 다른 메뉴에 다녀와도 '새로 도착'이고, 앱을 다시 열면 '오전 7:10 도착'으로 바뀐다

/** 마지막으로 연 브리핑의 키(lib/briefing-when.ts briefingKey) */
export const OPENED_KEY = "maengo_briefing_opened";

const FRESH_ATTR = "data-fresh";
const COVER_ATTR = "data-cover";
/** 머리가 늦게 온다: 대체 머리가 이미 보였거나 다른 메뉴에서 왔다. 내려오는 움직임은 빼고 밑줄만 긋는다 */
const LATE_ATTR = "data-late";

/** 앱을 뒤로 보낼 때마다 하나씩 는다 */
let visit = 0;
let current: { key: string; visit: number; first: boolean } | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

function read(): string | null {
  try {
    return localStorage.getItem(OPENED_KEY);
  } catch {
    return null;
  }
}

/** 브리핑이 화면에 보였다고 적는다. 이 기기에서 처음이면 true */
export function noteBriefingOpened(key: string): boolean {
  if (current?.key === key) return current.first && current.visit === visit;
  let first = read() !== key;
  try {
    localStorage.setItem(OPENED_KEY, key);
  } catch {
    // 적을 수 없는 브라우저에선 열 때마다 새것이 되므로 새것이라 하지 않는다
    first = false;
  }
  current = { key, visit, first };
  watch();
  tell();
  return first;
}

/** 그 브리핑을 이번에 처음 열었는지. 아직 적기 전이면 null */
export function briefingOpened(key: string): "new" | "seen" | null {
  if (current?.key !== key) return null;
  return current.first && current.visit === visit ? "new" : "seen";
}

export function subscribeBriefingOpened(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

let watching = false;
/** 앱을 뒤로 보내는지 본다. 한 번 달면 떼지 않는다: 머리가 떠 있을 때만 보면 다른 메뉴에서 뒤로 보낸 것을 놓쳐 몇 시간 뒤에도 '새로 도착'이었다(2026-12-29) */
function watch() {
  if (watching) return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    visit++;
    tell();
  });
}

/** 다른 메뉴에서 오늘 화면으로 왔는데 처음 여는 브리핑이면 제목 밑줄을 긋는다. 앱을 새로 켠 때는 머리 스크립트(FRESH_SCRIPT)가 이미 정했다 */
export function startArrival(key: string) {
  const d = document.documentElement;
  if (d.hasAttribute(FRESH_ATTR) || current?.key === key || read() === key) return;
  d.setAttribute(FRESH_ATTR, key.slice(-2));
  d.setAttribute(LATE_ATTR, "1");
}

/**
 * 첫 그림 전에 도는 머리 스크립트(app/layout.tsx, 테마 스크립트 옆). 앱을 새로 켰을 때도 새 브리핑이면 남색 머리가 내려오게
 * <html data-fresh="am">을 달아 둔다. React가 붙은 뒤에 정하면 이미 보인 머리가 사라졌다 다시 내려온다.
 * 아침 브리핑 전이면 "wait"(뼈대 머리도 흰색으로). 움직임은 CSS(globals.css arrive-*)라 스크립트가 멈춰도 머리는 나온다.
 * 앱에서는 로딩 화면이 걷힐 때까지 움직임을 세워 둔다(data-cover, lib/native/shell.ts가 뗀다. 4초 지나면 저절로).
 * 0.9초가 지나도 머리가 안 왔으면(연결이 느린 날) data-late: 그때부터 대체 머리를 보이고, 머리가 오면 그 자리에서 바꾼다.
 * 그 전엔 대체 머리가 보였다가 사라지고 다시 내려와 깜박였다(2026-12-29)
 */
const LATE_MS = 900;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
export const FRESH_SCRIPT = `(function(){try{if(!/\\/today\\/?$/.test(location.pathname))return;var d=document.documentElement,k=new Date(Date.now()+324e5),m=k.getUTCHours()*60+k.getUTCMinutes();if(m<${minutes(BRIEFING_TIMES.am)}){d.setAttribute("${FRESH_ATTR}","wait");return}var s=m<${minutes(BRIEFING_TIMES.pm)}?"am":"pm";if(localStorage.getItem("${OPENED_KEY}")===k.toISOString().slice(0,10)+"|"+s)return;d.setAttribute("${FRESH_ATTR}",s);(function l(n){setTimeout(function(){if(!d.hasAttribute("${FRESH_ATTR}"))return;if(d.hasAttribute("${COVER_ATTR}"))return l(200);if(!document.querySelector("[data-arrive]"))d.setAttribute("${LATE_ATTR}","1")},n)})(${LATE_MS});if(/MaengoApp\\//.test(navigator.userAgent)){d.setAttribute("${COVER_ATTR}","1");setTimeout(function(){d.removeAttribute("${COVER_ATTR}")},4e3)}}catch(e){}})()`;

/** 앱의 로딩 화면이 걷혔다: 세워 둔 움직임을 시작한다 */
export const uncoverArrival = () => document.documentElement.removeAttribute(COVER_ATTR);

/** 움직임이 끝나는 때(ms). 머리가 내려오고(0.6초) 밑줄이 그어진다(globals.css arrive-*) */
export const ARRIVE_MS = 1600;

/** 표시를 뗀다: 다른 메뉴에 다녀와 머리가 다시 그려져도 또 움직이지 않게. 로딩 화면이 덮고 있으면 걷힌 뒤에 센다 */
export function settleArrival(now = false): () => void {
  const d = document.documentElement;
  const off = () => {
    d.removeAttribute(FRESH_ATTR);
    d.removeAttribute(LATE_ATTR);
  };
  if (now) {
    off();
    return () => {};
  }
  let left = ARRIVE_MS;
  const t = setInterval(() => {
    if (d.hasAttribute(COVER_ATTR)) return;
    left -= 200;
    if (left > 0) return;
    clearInterval(t);
    off();
  }, 200);
  return () => clearInterval(t);
}
