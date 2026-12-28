"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { kstDate, nextPushDay } from "@maengo/core/kst";
import { setPushEnabled } from "@/app/actions";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { isAppUserAgent } from "@/lib/app-client";
import { withBase } from "@/lib/base-path";
import { endTour, setTour, subscribeTour as subscribe, tourState } from "@/lib/feature-tour-state";
import { nextOfferRecord, OFFER_KEY, parseOfferRecord, recentlyAsked } from "@/lib/push-offer";
import type { TourLog } from "@/lib/tour-log";
import { registerThisBrowser } from "@/lib/web-push";

/**
 * 처음 온 회원(가입 선물이 있는 7일)에게 실제 화면을 옮겨 다니며 한 단계씩 짚어 준다(2026-11-06 처음, 2026-12-06 사용자 '페이지 이동하면서 알려 주는 방식으로' → 시안 6단계 '진행해').
 * 2026-12-25 온보딩 점검(사용자 '모두 다 해. 그리고 출석체크 능력치 같은 강점과 거리가 먼 건 제거해')으로 6단계를 넷까지로 줄였다:
 *   1 브리핑: 아래 고정 막대의 망고 재생 버튼('지금 들어 보기')
 *   2 알림 묻기: '지금 들어 보기'로 들은 사람에게(들어 본 뒤에 물어야 '네'가 나온다. 12-19~24 안내를 지난 Android 5명 가운데 4명이 '나중에').
 *     안 들은 사람에게는 맨 끝(리포트 다음)에 한 번(2026-12-26). 알림을 이미 켰거나 물을 수 없는 기기는 이 단계 없음
 *   3 1분 긴급 브리핑: 장이 크게 흔들리면 무슨 일인지(Free)·왜 그런지까지(Premium). 짚을 곳 없이 화면 가운데에 실제 12-11 예시
 *   4 리포트: 이번 주 증시를 움직일 일정(Free 글에 결과 알림을 약속하지 않는다. 결과 알림은 Premium)
 *   뺀 것: 이슈 시트 '다음에 확인할 것'(예시가 약했고 Free는 왕관만 봤다), 플레이어 막대(카드 1과 같은 곳), 출석체크·능력치(기능을 없앴다)
 * 2026-12-10 알림 묻기를 맨 끝(6)에서 2로 당겼다(사용자 '지금 고쳐도 되는 거 다 수정해' — 가입 흐름 점검): 끝까지 가기 전에 앱을 닫으면 휴대폰 권한 창을 한 번도 못 봤다.
 * 12-08~12-10 가입 6명 중 알림을 켠 사람은 1명, 끝난 가입일 39명 중 다음 날 들은 사람은 알림 켬 14명 중 7명·끔 25명 중 1명. 온보딩에서 바로 묻던 11-29 전엔 8명 중 6명이 켰다.
 * 같은 날 사용자 '온보딩 닫고 바로 써보기 버튼도 넣어줘, 온보딩 패스하게': 카드마다 '바로 써 보기'(예전 '건너뛰기'는 알림 묻기로 갔다)로 안내를 바로 닫는다.
 * 닫으면 미뤄 둔 플레이어가 바로 펼쳐지고(ListenWidget), 알림은 오늘 화면 위 띠(AppPushOffer)가 묻는다.
 * 화면을 옮길 때는 그 화면으로 가서 짚을 곳이 그려질 때까지 기다린다.
 * 그리기는 맨 위에 열린 <dialog>(이슈 시트) 안, 없으면 body(혜택 보기 components/premium/PremiumTour.tsx와 같다): 나중에 열린 시트에 가리지 않게.
 * 시작은 오늘 화면(TodayList startTour: 소식이 들어와 아래 막대가 그려진 뒤, 2026-12-19부터 이슈 분석을 기다리지 않는다), 그리기는 (app) 레이아웃의 TourHost라 화면을 옮겨도 이어진다.
 * 진행 상태는 lib/feature-tour-state.ts(본 것은 이 기기에만, 진행 단계는 sessionStorage).
 * 끝나면 가입 축하(7일 무료 체험) 팝업은 그날이 아니라 다음 날, 또는 첫 브리핑을 다 들은 뒤에 뜬다(components/today/TodayList.tsx).
 * 가입하고 첫 브리핑이 만들어지면 플레이어가 스스로 펴지던 것은 안내가 끝난 뒤로 미룬다(components/listen/ListenWidget.tsx).
 * 2026-12-08 갤럭시 S24+ 사용자 '1번 2번 페이지 나올 때에도, 3번→4번 넘어갈 때처럼 빈 화면만 나오다가 팝업이 뜨길래 뭐지': 안내가 이슈 분석보다 먼저 시작해
 * 짚을 곳 없이 4초씩 어두운 화면만 있었고(그 위로 스스로 펴진 플레이어), 새로 온 회원은 이번 주 리포트가 아직 없어 8초를 기다렸다. 그래서
 *   - 첫 카드 전에는 화면을 덮지 않고, 다음 단계를 기다리는 동안은 앞 카드를 그 자리에 두고 '다음'에 도는 고리를 단다
 *   - 짚을 곳이 다른 창(듣던 플레이어 등)에 가렸으면 첫 카드는 그 창이 닫힐 때까지 기다린다
 *   - 다음에 확인할 것이 있는 이슈가 없으면 이슈 시트 단계를 뺀다. 리포트가 없으면 '지금 만들 수 있어요' 칸을 짚는다
 * 2026-12-17 개선 점검(사용자 '전부 다 해줘' 6번): 첫 카드에 '지금 들어 보기'. 누르면 안내를 잠시 접고 앵커 브리핑을 틀고, 다 듣거나(Free는 앞부분)
 * 멈추면 2단계(알림 묻기)부터 잇는다. 설명보다 들어 본 경험이 먼저다: 가입 24시간 안 알림 켬이 다음 날 다시 옴을 가르는데(켬 12/15 대 끔 5/29),
 * 알림은 들어 본 뒤에 물어야 '네'가 나온다. 안내 6단계 차례는 그대로다
 * 2026-12-19 온보딩 점검(사용자 '온보딩도 개선해봐'):
 *   - 이슈 분석이 그려지기 전에도 시작한다. 이슈 시트 단계는 그 단계에 닿을 때 분석이 있으면 하고, 없으면 건너뛴다
 *   - 알림 묻기는 '내일 출근길에 알려 드릴까요?'(토·일·금요일 저녁엔 '월요일 출근길에')와 시각으로 언제 무엇이 오는지 말한다
 *   - 끝나면(어느 길이든) 그 브리핑의 듣기 권유는 건너뛰고(카드 1이 같은 말을 했다), 리포트 알림은 이번 실행엔 띄우지 않는다
 * 2026-12-26 사용자 모으기 전에(사용자 '진행해'): 안 들은 사람은 안내에서 알림을 한 번도 못 받아 봤다(12-25부터). 11-29 뒤 가입자 가운데 24시간 안에 알림을 켠 12명은 7명이,
 * 안 켠 39명은 6명이 7일 뒤에도 왔다. 최근 안내 기록 7명 가운데 '바로 써 보기'로 닫은 사람은 없고 4명이 끝까지 봐서 맨 끝에 둔다. '바로 써 보기'는 그대로 묻지 않고 닫는다
 */

type Page = "today" | "report";
type Step = { page: Page; target: string | null; title: string; body: string; ask?: true; question?: string; listen?: true; urgent?: true };

/** 들은 사람의 알림 묻기 자리: 첫 카드(막대의 재생 버튼) 바로 다음(2026-12-10, 맨 끝이던 것을 당겼다). 안 들은 사람은 맨 끝(2026-12-26) */
const ASK_AT = 1;

/**
 * 알림 묻기 카드 글(2026-12-19 온보딩 점검 5번): '브리핑이 오면…'에는 언제 무엇이 오는지가 없었다. 앱 안 들은 직후 띠(AppPushOffer)처럼 다음 출근길을 짚는다.
 * 토·일·공휴일엔 알림이 없어(2026-12-13·12-25) 그 전날엔 '월요일 출근길에'처럼 다음 알림 날(nextPushDay).
 * 본문은 받으면 무엇이 오는지(2026-12-25 방향 '국장 열기 전 밤사이 미장·오늘 장을 3분에 귀로'): '새 브리핑이 오면'은 무엇을 받는지 말하지 않았다.
 * 2026-12-28(사용자 '남은 것도 개선해봐'): 물어본 새 회원 6명 중 5명이 '나중에'였다(4명은 12-24까지의 옛 안내, 새 안내로 물은 사람은 아직 1명). 말로만 '들려 드려요'라 하고, 마지막 줄이 '설정에서 언제든 끌 수 있어요'라 끄는 이야기로 끝났다.
 * 그래서 실제로 나간 아침 알림을 그대로 보여 준다(아래 ASK_SAMPLE, 1분 긴급 브리핑 카드와 같은 꼴).
 * 같은 날 사용자가 글을 고름: 시각('7시 10분')과 '평일 두 번'은 빼고, 받으면 무엇이 좋은지를 맨 위 제목으로('이득이 될만한걸 맨 위에 알려줘야지. 그리고 그게 나한테 무슨 이득을 주는지 모르잖아'):
 * '먼저 알 수 있어요'는 그래서 무엇이 좋은지가 없었다. 안 해도 되는 일(아침마다 뉴스 찾기)과 걸리는 시간(3분)으로 말하고, 묻는 말은 단추 바로 위에 둔다
 */
function askCopy(): { title: string; body: string; question: string } {
  const next = nextPushDay(kstDate());
  return {
    title: "아침마다 뉴스를 찾아보지 않아도 돼요",
    body: "밤사이 미국 증시와 오늘 경제 핵심을 브리핑해\u00a0드려요.",
    question: `${next.label} 출근길에 알려 드릴까요?`,
  };
}
/** 실제로 나간 아침 알림(2026-12-24 출근길, 글자 그대로) */
const ASK_SAMPLE = { when: "12월 24일 오전", title: "다우 5만선 회복, 뉴욕증시 동반 상승", note: "엔비디아 3%·브로드컴 약 2% 반등" };

/** 묻기 카드 제목: 안 해도 되는 일에 형광펜 */
function AskTitle({ text }: { text: string }) {
  const at = text.indexOf("찾아보지");
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="outcome-mark whitespace-nowrap">{text.slice(at)}</span>
    </>
  );
}

/** ask: 알림 묻기 카드 자리('heard' '지금 들어 보기'로 들은 사람은 그 바로 다음, 'end' 안 들은 사람은 맨 끝, null 이 기기에서 물을 수 없음) */
function steps(audio: boolean, ask: "heard" | "end" | null, anchorPreview: boolean): Step[] {
  const list: Step[] = [
    {
      page: "today",
      target: '[data-tour="anchor"]',
      listen: true,
      title: "오늘 핵심을 앵커가 들려줘요",
      // Free도 출근길은 끝까지 듣는다(2026-12-25 core/briefing-script anchorFull). 퇴근길만 앞부분(가입 첫날은 퇴근길도 끝까지)
      body: anchorPreview ? "아래 막대의 재생 버튼을 누르면 앵커가 오늘 이슈를 이어서 전해요. 앞부분은 무료로 들어 볼 수 있어요." : "아래 막대의 재생 버튼을 누르면 앵커가 밤사이 미국 증시와 오늘 이슈를 3분 안에 전해요.",
    },
    {
      page: "today",
      target: null,
      urgent: true,
      title: "장이 크게 흔들리면 1분 안에 알려 드려요",
      body: audio
        ? "코스피·코스닥이 급락·급등하거나 사이드카가 걸리면 앵커가 무슨 일인지와 왜 그런지까지 1분으로 전해요."
        : "코스피·코스닥이 급락·급등하거나 사이드카가 걸리면 앵커가 무슨 일인지 1분으로 전해요. 왜 그런지까지는 Premium에서 들어요.",
    },
    {
      page: "report",
      target: '[data-tour="report-week"]',
      title: "이번 주 증시를 움직일 일정",
      body: audio
        ? "'일정'에서 이번 주 주요 발표와 결과에 따라 무엇이 달라지는지 미리 보고, 결과가 나오는 순간 알려 드려요."
        : "'일정'에서 이번 주 주요 발표와 결과에 따라 무엇이 달라지는지 미리 봐요. 결과가 나오는 순간 알림은 Premium에서 받아요.",
    },
  ];
  if (ask === "heard") list.splice(ASK_AT, 0, { page: "today", target: null, ask: true, ...askCopy() });
  // 맨 끝은 리포트 화면 그대로 묻는다(오늘 화면으로 되돌아가느라 기다리지 않게. 답하면 finish가 오늘 화면으로 보낸다)
  if (ask === "end") list.push({ page: "report", target: null, ask: true, ...askCopy() });
  return list;
}

/** 진행 상태(lib/feature-tour-state.ts)를 이 파일에서 부르던 곳을 위해 그대로 내보낸다 */
export { startTour, useTourSeen } from "@/lib/feature-tour-state";

// ---------- 그리기 ----------

/** 화면에 보이는 첫 짚을 곳(넓은 화면과 좁은 화면에 같은 버튼이 둘 있을 수 있다) */
function findTarget(selector: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** 스크롤해도 제자리인 곳(위 막대·떠 있는 버튼)인지 */
function isPinned(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const pos = getComputedStyle(n).position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  return false;
}

/** 그릴 곳: 맨 위에 열린 <dialog>(이슈 시트), 없으면 body */
function topLayer(): HTMLElement {
  const open = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  return open.length ? open[open.length - 1]! : document.body;
}

/** 짚을 곳이 그 위에 열린 다른 창(앱의 플레이어 시트 등)에 가렸는지 */
function isCovered(el: HTMLElement): boolean {
  const top = topLayer();
  return top !== document.body && !top.contains(el);
}
function useLayer(): HTMLElement | null {
  const sub = useCallback((cb: () => void) => {
    const mo = new MutationObserver(cb);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"], childList: true });
    return () => mo.disconnect();
  }, []);
  return useSyncExternalStore(sub, topLayer, () => null);
}

/** 알림 묻기를 '나중에'로 넘겼으면 오늘 화면 알림 띠(AppPushOffer)도 물은 것으로 친다(바로 또 묻지 않게, 다시 묻기는 3일 뒤) */
function markPushAsked() {
  try {
    localStorage.setItem(OFFER_KEY, JSON.stringify(nextOfferRecord(parseOfferRecord(localStorage.getItem(OFFER_KEY)) ?? null, Date.now())));
  } catch {}
}

/** 이 기기에서 방금(30분 안) 물었는지: 답하고 안내 도중 앱을 닫았다가 다시 열면 안내가 처음부터라 같은 것을 또 물었다(2026-12-28) */
const askedJustNow = (): boolean => {
  try {
    return recentlyAsked(parseOfferRecord(localStorage.getItem(OFFER_KEY)), Date.now());
  } catch {
    return false;
  }
};

/** 이 기기에서 알림을 물을 수 있는지(이미 켜고 이 기기도 받는 중이거나, 거절했거나, 못 받는 기기면 false. 앱은 거절했어도 1.4.4부터 맹고 알림 설정 화면을 열어 켠다) */
async function canAskPush(pushOn: boolean): Promise<boolean> {
  if (isAppUserAgent(navigator.userAgent)) {
    const m = await import("@/lib/native/push");
    return (!pushOn || !m.thisDeviceRegistered()) && (await m.canAskPush());
  }
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  if (Notification.permission === "denied") return false;
  return !(pushOn && Notification.permission === "granted");
}

/**
 * 안내 기록을 서버에도 남긴다(app/api/tour → tour_logs, 2026-12-19 사용자 '안내 기록 DB에 남기는 것도 진행해'). GA4와 같은 때에 보내고, 실패해도 안내는 그대로.
 * keepalive: 끝내자마자 화면을 옮겨도 간다
 */
function logTour(log: TourLog) {
  try {
    void fetch(withBase("/api/tour"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(log), keepalive: true }).catch(() => {});
  } catch {}
}

const PATHS: Record<Page, string> = { today: "/today", report: "/report" };

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;
const EDGE = 6;

/** 안내 카드 자리: 짚은 곳이 화면 위쪽이면 그 아래, 아래쪽이면 그 위. 짚을 곳이 없으면(알림 묻기) 화면 가운데 */
function cardPosOf(rect: Rect | null, target: string | null): React.CSSProperties {
  if (!rect || !target) return { top: "50%", transform: "translateY(-50%)" };
  const vh = window.innerHeight;
  return rect.top + rect.height / 2 < vh * 0.55 ? { top: Math.min(rect.top + rect.height + 12, vh - 260) } : { bottom: Math.max(vh - rect.top + 12, 16) };
}

/** (app) 레이아웃에 하나. 진행 중인 기능 안내를 어느 화면에서든 그린다 */
export function TourHost({ pushOn }: { pushOn: boolean }) {
  const { audio } = useProfile();
  const anchor = useAnchor();
  const tour = useSyncExternalStore(
    subscribe,
    tourState,
    () => null,
  );
  const router = useRouter();
  const pathname = usePathname();
  const layer = useLayer();
  const toast = useToast();
  /** 알림을 물을 수 있는지(모르는 동안은 묻는 단계를 둔다) */
  const [askable, setAskable] = useState<boolean | null>(null);
  const heard = !!tour?.heard;
  const list = useMemo(() => steps(audio, askable === false ? null : heard ? "heard" : "end", anchor.preview), [audio, heard, askable, anchor.preview]);
  const [rect, setRect] = useState<Rect | null>(null);
  // 짚을 곳을 찾고 자리를 잡은 단계(그 전에는 카드를 숨기고 화면만 어둡게)
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const navigatedFor = useRef<number | null>(null);
  /** 이번 안내에서 카드를 한 번이라도 보였는지(그 전에는 화면을 덮지 않는다) */
  const started = useRef(false);
  /** GA4·서버에 센 마지막 카드 */
  const counted = useRef<number | null>(null);
  /** 다음 단계를 기다리는 동안 그 자리에 두는 앞 카드(빈 화면이 아니게 '다음'에 도는 고리를 단다) */
  const [held, setHeld] = useState<{ step: number; pos: React.CSSProperties } | null>(null);

  const step = tour ? Math.min(tour.step, list.length - 1) : 0;
  const s = tour ? list[step] : null;
  const want = s ? PATHS[s.page] : null;
  const here = want !== null && pathname === want;
  const key = tour && s ? `${step}:${pathname}` : null;

  // 안내가 시작되면 이 기기에서 알림을 물을 수 있는지 한 번 본다
  useEffect(() => {
    if (!tour || askable !== null) return;
    let alive = true;
    canAskPush(pushOn)
      .then((v) => v && !askedJustNow())
      .catch(() => false)
      .then((v) => {
        if (!alive) return;
        // 알림 묻기 단계가 빠지면 그 뒤 단계 번호가 하나씩 당겨진다. 이미 그 뒤로 넘어갔으면(답이 늦게 온 기기) 보던 단계를 그대로 잇게 번호를 맞춘다
        const cur = tourState();
        if (!v && cur?.heard && cur.step > ASK_AT) setTour({ ...cur, step: cur.step - 1 });
        setAskable(v);
      });
    return () => {
      alive = false;
    };
  }, [tour, askable, pushOn]);
  /** 안내 중에 알림을 켰으면 끝날 때 화면을 새로 읽는다(중간에 읽으면 열어 둔 이슈 시트가 다시 그려진다) */
  const refreshOnEnd = useRef(false);

  // '지금 들어 보기'로 듣는 동안: 다 듣거나(Free는 앞부분까지) 멈추거나 못 틀면 다음 단계(알림 묻기)부터 잇는다.
  // 멈춤은 잠깐 손을 뗀 것일 수 있어 2초, 불러오기가 길어지면(첫 브리핑 음성을 만드는 중) 20초 뒤에 잇는다
  const listening = !!tour?.listening;
  const anchorStatus = anchor.status;
  useEffect(() => {
    if (!listening) return;
    const resume = () => {
      const cur = tourState();
      if (cur?.listening) setTour({ ...cur, listening: false });
    };
    if (anchorStatus === "done" || anchorStatus === "error") return void resume();
    const wait = anchorStatus === "paused" ? 2000 : anchorStatus === "playing" ? null : 20000;
    if (wait === null) return;
    const t = setTimeout(resume, wait);
    return () => clearTimeout(t);
  }, [listening, anchorStatus]);

  // 단계마다: 그 화면으로 옮기고, 짚을 곳이 그려질 때까지 기다렸다가 위쪽으로 스크롤하고 자리를 따라간다
  useEffect(() => {
    if (!tour || tour.listening || !s || !want || !key) return;
    if (!here) {
      // 첫 카드를 보이기 전에 다른 화면으로 옮겼으면 이번엔 접는다(끌고 오지 않게). 오늘 화면 이슈 분석이 다시 그려지면 처음부터
      if (step === 0 && !started.current) return setTour(null);
      if (navigatedFor.current !== step) {
        navigatedFor.current = step;
        // 리포트는 아래 메뉴가 오늘 화면을 열 때 미리 받아 둔 것(5분 기억)이 가입 직후 만든 리포트보다 먼저일 수 있어 새 주소로 받는다(2026-12-25 첫 리포트 미리 만들기)
        router.push(s.page === "report" ? `${want}?tour=1` : want);
      } else setHeld(null); // 옮긴 뒤 뒤로 가기 등으로 다른 화면이면 앞 카드도 치운다(돌아오면 이어서)
      return;
    }
    // 카드마다 한 번(분석이 도착해 다시 그려져도 같은 카드를 두 번 세지 않게)
    if (counted.current !== step) {
      counted.current = step;
      track("tour_step", { step: step + 1 });
      logTour({ kind: "step", step: step + 1, steps: list.length });
    }
    let raf = 0;
    let el: HTMLElement | null = null;
    const measure = () => {
      if (!el) return setRect(null);
      // 화면 끝에 붙은 버튼도 테두리가 잘리지 않게 안쪽으로, 긴 묶음은 윗부분만
      const r = el.getBoundingClientRect();
      const left = Math.max(EDGE, r.left - PAD);
      const top = Math.max(EDGE, r.top - PAD);
      const right = Math.min(window.innerWidth - EDGE, r.right + PAD);
      const bottom = Math.min(window.innerHeight - EDGE, r.bottom + PAD, top + window.innerHeight * 0.42);
      setRect({ top, left, width: right - left, height: Math.max(0, bottom - top) });
    };
    const follow = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    let tries = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    // 리포트는 늦게 뜰 수 있어 넉넉히(8초), 나머지는 4초 기다린다. 못 찾으면 짚지 않고 카드만
    const poll = setInterval(() => {
      const found = s.target ? findTarget(s.target) : null;
      const covered = !!found && isCovered(found);
      // 첫 카드 전에는 짚을 곳을 덮은 창(듣던 플레이어 등)이 닫힐 때까지 조용히 기다린다(그동안 화면을 덮지 않는다)
      if (covered && !started.current) return;
      el = covered ? null : found;
      if (s.target && !el && ++tries < (s.page === "report" ? 80 : 40)) return;
      clearInterval(poll);
      if (el && !isPinned(el)) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      follow();
      settle = setTimeout(() => {
        // 다음 프레임(follow)을 기다리지 않고 바로 잰다: 기다리면 시트가 올라오던 때 잰 자리로 먼저 그려 테두리가 아래에서 올라왔다(2026-12-08)
        cancelAnimationFrame(raf);
        measure();
        started.current = true;
        setReadyFor(key);
        setHeld(null);
        nextRef.current?.focus();
      }, 400);
    }, 100);
    window.addEventListener("scroll", follow, { passive: true, capture: true });
    window.addEventListener("resize", follow);
    return () => {
      clearInterval(poll);
      clearTimeout(settle);
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
    // track·라우터는 단계가 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, s, want, here, key]);

  const finish = useCallback(
    (how: "done" | "skip") => {
      if (!tourState()) return;
      track("tour_end", { step: step + 1, action: how });
      logTour({ kind: "end", value: how, step: step + 1 });
      counted.current = null;
      if (refreshOnEnd.current) {
        refreshOnEnd.current = false;
        router.refresh();
      }
      endTour();
      navigatedFor.current = null;
      started.current = false;
      setHeld(null);
      setReadyFor(null);
      setError(null);
      if (pathname !== "/today") router.push("/today");
    },
    [step, pathname, router],
  );

  // Esc로 끝낸다(예전 <dialog>의 닫기와 같다)
  useEffect(() => {
    if (!tour) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish("skip");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tour, finish]);

  const go = (to: number) => {
    // 다음 카드가 준비될 때까지 지금 카드를 그 자리에 둔다
    setHeld({ step, pos: cardPosOf(rect, s?.target ?? null) });
    setTour({ ...tourState(), step: to });
  };
  const next = () => (step >= list.length - 1 ? finish("done") : go(step + 1));
  /** '지금 들어 보기': 안내를 접고 앵커 브리핑을 튼다. 다 들으면 위 효과가 다음 단계부터 잇는다 */
  const listenNow = () => {
    track("tour_step", { step: step + 1, action: "listen" });
    logTour({ kind: "listen" });
    setHeld(null);
    setReadyFor(null);
    setTour({ step: step + 1, heard: true, listening: true });
    anchor.start("feature_tour");
  };
  /** '바로 써 보기': 남은 안내 없이 바로 닫는다(2026-12-10 사용자 '온보딩 패스하게'). 알림은 오늘 화면 위 띠가 묻는다 */
  const skip = () => finish("skip");
  /** 알림 묻기에 답한 것(GA4 tour_step에 action으로, 끝은 아니라 tour_end로 남기지 않는다) */
  // push_fail은 까닭(reason)을 같이: denied 휴대폰이 거절·failed·update·unsupported·save(서버 저장 실패). 2026-12-17 개선 점검: 거절과 오류가 한 값이었다
  // via listen: '지금 들어 보기'로 듣고 나서 물은 것(2026-12-19 온보딩 점검 5번: 듣고 묻는 길과 바로 묻는 길의 켬 비율을 갈라 본다)
  const failReason = useRef<string | undefined>(undefined);
  const answered = (action: "push_on" | "push_later" | "push_fail") => {
    track("tour_step", {
      step: step + 1,
      action,
      ...(tourState()?.heard ? { via: "listen" } : {}),
      ...(action === "push_fail" && failReason.current ? { reason: failReason.current } : {}),
    });
    logTour({ kind: "push", value: action === "push_on" ? "on" : action === "push_later" ? "later" : "fail" });
  };
  const later = () => {
    markPushAsked();
    answered("push_later");
    next();
  };
  /** 켜지 못해 알린 뒤 '다음'으로 안내를 잇는다 */
  const afterError = () => {
    answered("push_fail");
    setError(null);
    next();
  };
  const turnOn = async () => {
    setBusy(true);
    setError(null);
    const r = await registerThisBrowser().catch(() => ({ ok: false as const, reason: "failed" as const }));
    if (!r.ok) {
      failReason.current = r.reason;
      setBusy(false);
      markPushAsked();
      setError(r.reason === "denied" ? "휴대폰 설정에서 맹고 알림을 허용해 주세요." : "알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
      return;
    }
    const res = await setPushEnabled(true).catch(() => ({ enabled: false }));
    setBusy(false);
    track("notify_toggle", { on: res.enabled, where: "feature_tour", ...(r.settings ? { via: "settings" } : {}) });
    if (!res.enabled) {
      failReason.current = "save";
      setError("알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
      return;
    }
    answered("push_on");
    refreshOnEnd.current = true;
    toast.showError("다음 브리핑이 오면 알려 드릴게요");
    next();
  };

  if (!tour || tour.listening || !s || !layer) return null;
  const ready = readyFor === key && here;
  // 다음 단계를 기다리는 중이면 앞 카드를, 첫 카드 전이면 아무것도 그리지 않는다(어두운 빈 화면이 아니게)
  const wait = !ready && held && held.step !== step ? held : null;
  const shown = ready ? { at: step, pos: cardPosOf(rect, s.target) } : wait ? { at: wait.step, pos: wait.pos } : null;
  const c = shown ? list[shown.at] : null;
  if (!shown || !c) return null;
  const last = shown.at === list.length - 1;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="feature-tour-title" aria-describedby="feature-tour-body" aria-busy={!ready} data-feature-tour="" className="fixed inset-0 z-[70]">
      {/* 짚은 곳만 밝게: 둘레 그림자로 나머지를 어둡게 덮는다. 기다리는 동안의 어두운 판과 key를 달리해 테두리가 제자리에서 새로 나타나게 한다
          (같은 요소를 다시 쓰면 위치 전환 효과 때문에 테두리가 화면 맨 위에서 짚을 곳까지 미끄러져 내려왔다, 2026-12-08 단계 넘김 확인) */}
      {ready && rect && s.target ? (
        <div
          key="spot"
          aria-hidden="true"
          className="pointer-events-none fixed shadow-[0_0_0_9999px_rgb(31_35_64/0.62)] ring-4 ring-mango motion-safe:transition-[top,left,width,height,border-radius] motion-safe:duration-300"
          // 작은 동그란 버튼은 알약 모양으로, 카드·묶음은 카드 모서리에 맞춘다
          style={{ ...rect, borderRadius: Math.min(rect.width, rect.height) < 80 ? 9999 : 22 }}
        />
      ) : (
        <div key="dim" aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[rgb(31_35_64/0.62)]" />
      )}

      <div className="fixed inset-x-4 mx-auto max-w-[380px]" style={shown.pos}>
        {/* 새 카드만 톡 튀어나온다(기다리는 앞 카드는 그릴 곳이 바뀌어도 그대로) */}
        <div key={shown.at} className={`${ready ? "pop " : ""}rounded-[24px] bg-paper p-5 text-ink shadow-[0_24px_60px_rgb(31_35_64/0.35)]`}>
          <h2 id="feature-tour-title" className="break-keep text-[19px] font-black leading-snug tracking-[-0.03em]">
            {c.ask ? <AskTitle text={c.title} /> : c.title}
          </h2>
          <p id="feature-tour-body" className="mt-1.5 whitespace-pre-line break-keep text-[15px] font-semibold leading-relaxed text-sub">
            {c.body}
            {c.ask && (
              <span className="mt-1 block font-extrabold text-ink">
                출근길 3분이면 <span className="whitespace-nowrap">장이 열리기 전에</span> <span className="whitespace-nowrap">준비가 끝나요.</span>
              </span>
            )}
          </p>
          {/* 실제 2026-12-11 1분 긴급 브리핑(결제 페이지 '장이 크게 흔들리면'과 같은 예시). Free는 왜를 흐리게(긴급 브리핑 원고 시트와 같은 꼴) */}
          {c.urgent && (
            <div className="mt-4 border-t border-line pt-3.5">
              <p className="text-[13px] font-bold text-sub">12월 11일 오전 9시 2분 · 1분 긴급 브리핑</p>
              <p className="mt-0.5 text-[16px] font-extrabold tracking-[-0.02em]">
                코스피 <span className="text-fall">−3.95%</span>로 출발
              </p>
              {audio ? (
                <p className="mt-1 break-keep text-[14.5px] font-medium leading-[1.6] text-ink/80">
                  <span className="outcome-mark font-bold text-ink">미국 증시가 급락한 영향</span>이 이어진 것으로 풀이됩니다.
                </p>
              ) : (
                <p aria-hidden="true" className="mt-1 select-none text-[14.5px] font-medium leading-[1.6] text-faint blur-[4.5px]">
                  미국 증시가 급락한 영향이 이어진 것으로 풀이됩니다.
                </p>
              )}
            </div>
          )}
          {c.ask ? (
            <>
              <div className="mt-4 border-t border-line pt-3.5">
                <p className="text-[13px] font-bold text-sub">{ASK_SAMPLE.when}</p>
                <p className="mt-0.5 break-keep text-[16px] font-extrabold tracking-[-0.02em]">{ASK_SAMPLE.title}</p>
                <p className="mt-0.5 break-keep text-[14.5px] font-medium leading-[1.6] text-ink/80">{ASK_SAMPLE.note}</p>
              </div>
              <div className="mt-4 border-t border-line pt-3.5">
                <p className="break-keep text-[17px] font-extrabold leading-[1.5] tracking-[-0.02em]">{c.question}</p>
                <p className="mt-0.5 break-keep text-[13.5px] font-semibold leading-relaxed text-sub">받는 시각은 설정에서 바꿀 수 있어요.</p>
              </div>
              {error && (
                <p role="alert" className="mt-3 text-[13.5px] font-bold text-cherry">
                  {error}
                </p>
              )}
              <div className="mt-5 flex items-center gap-2">
                <button type="button" onClick={error ? afterError : later} disabled={!ready} className="min-h-12 px-4 text-[15px] font-extrabold text-sub hover:underline">
                  {error ? "다음" : "나중에"}
                </button>
                {!error && (
                  <button ref={ready ? nextRef : undefined} type="button" onClick={() => void turnOn()} disabled={busy || !ready} className="btn min-h-12 flex-1 text-[16px]">
                    네, 받을게요
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {c.listen && (
                <button ref={ready ? nextRef : undefined} type="button" onClick={listenNow} disabled={!ready} className="btn mt-5 min-h-12 w-full text-[16px]">
                  지금 들어 보기
                </button>
              )}
              <div className={`${c.listen ? "mt-2" : "mt-5"} flex items-center justify-between gap-3`}>
                {/* 대비 4.5:1 넘게 text-sub(2026-12-19 점검: text-faint는 2.36:1) */}
                <span className="text-[13px] font-extrabold tabular-nums text-sub">{`${shown.at + 1} / ${list.length}`}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={skip} disabled={!ready} className="min-h-11 px-3 text-[15px] font-extrabold text-sub hover:underline">
                    바로 써 보기
                  </button>
                  <button ref={ready && !c.listen ? nextRef : undefined} type="button" onClick={next} disabled={!ready} className={c.listen ? "min-h-11 px-3 text-[15px] font-extrabold text-ink hover:underline" : "btn btn-ink min-h-11 px-5 text-[15px]"}>
                    {ready ? (
                      last ? "시작하기" : "다음"
                    ) : (
                      <>
                        <Spinner className="size-4" />
                        <span className="sr-only">다음 화면을 불러오고 있어요</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    layer,
  );
}
