"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { setPushEnabled } from "@/app/actions";
import { useProfile } from "@/components/providers/ProfileProvider";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { isAppUserAgent } from "@/lib/app-client";
import { TOUR_CLOSE_INSIGHT_EVENT } from "@/lib/premium-tour";
import { nextOfferRecord, OFFER_KEY, parseOfferRecord } from "@/lib/push-offer";
import { registerThisBrowser } from "@/lib/web-push";
import { ISSUE_OPEN_WATCH_EVENT } from "./issue/IssueBoard";

/**
 * 처음 온 회원(가입 선물이 있는 7일)에게 실제 화면을 옮겨 다니며 한 단계씩 짚어 준다(2026-11-06 처음, 2026-12-06 사용자 '페이지 이동하면서 알려 주는 방식으로' → 시안 6단계 '진행해').
 *   1 브리핑: 이슈 분석 옆 '🎧 앵커 브리핑' 버튼
 *   2 이슈 시트: 다음에 확인할 것이 있는 첫 이슈를 '다음에 볼 것' 탭으로 열고 첫 결과 알림 종(Free는 왕관)
 *   3 브리핑: 플레이어 막대
 *   4 리포트: '이번 주 한 줄'과 한 주 달력
 *   5 능력치: 출퇴근 도장
 *   6 브리핑: '브리핑이 오면 알려 드릴까요?' → 네, 받을게요(휴대폰 알림 허용) / 나중에. 알림을 이미 켰거나 물을 수 없는 기기면 이 단계 없이 5에서 끝
 * 화면을 옮길 때는 그 화면으로 가서 짚을 곳이 그려질 때까지 기다린다. '건너뛰기'는 알림 묻기(없으면 끝)로.
 * 그리기는 맨 위에 열린 <dialog>(이슈 시트) 안, 없으면 body(혜택 보기 components/premium/PremiumTour.tsx와 같다): 나중에 열린 시트에 가리지 않게.
 * 시작은 오늘 화면(TodayList startTour), 그리기는 (app) 레이아웃의 TourHost라 화면을 옮겨도 이어진다. 본 것은 이 기기에만 남기고, 진행 단계는 sessionStorage에 둔다.
 * 끝나면 가입 축하(7일 무료 체험) 팝업은 그날이 아니라 다음 날, 또는 첫 브리핑을 다 들은 뒤에 뜬다(components/today/TodayList.tsx)
 */

const TOUR_KEY = "maengo_feature_tour_seen";
const STATE_KEY = "maengo_feature_tour_state";

type Page = "today" | "report" | "abilities";
type Step = { page: Page; target: string | null; title: string; body: string; open?: "watch"; ask?: true };

function steps(audio: boolean, ask: boolean): Step[] {
  const list: Step[] = [
    {
      page: "today",
      target: '[data-tour="anchor"]',
      title: "오늘 핵심을 앵커가 들려줘요",
      body: audio ? "누르면 플레이어가 펼쳐지고, 앵커가 오늘 이슈를 이어서 전해요." : "누르면 플레이어가 펼쳐지고, 앵커가 오늘 이슈를 이어서 전해요. 앞부분은 무료로 들어 볼 수 있어요.",
    },
    {
      page: "today",
      target: '[data-tour="watch"]',
      open: "watch",
      title: "다음에 확인할 것, 결과까지 알려 드려요",
      body: audio
        ? "이슈를 열면 나에게 주는 영향과 다음에 볼 일정이 있어요. 종을 누르면 결과가 나오는 대로 알려 드려요."
        : "이슈를 열면 나에게 주는 영향과 다음에 볼 일정이 있어요. Premium에서는 종을 누르면 결과가 나오는 대로 알려 드려요.",
    },
    {
      page: "today",
      target: '[data-tour="player"]',
      title: "출퇴근길엔 여기서 들어요",
      body: "아침 7시 10분, 저녁 5시 10분에 새 브리핑이 오면 여기서 바로 들어요. 다른 화면으로 옮겨도 이어져요.",
    },
    { page: "report", target: '[data-tour="report-week"]', title: "이번 주 꼭 볼 일정", body: "리포트에서는 이번 주 경제 일정을 미리 보고, 결과가 나오면 바로 알려 드려요." },
    { page: "abilities", target: '[data-tour="stamps"]', title: "출석체크가 쌓여요", body: "앱을 열거나 브리핑을 들은 날마다 출석이 체크되고 능력치가 자라요." },
  ];
  if (ask) list.push({ page: "today", target: null, ask: true, title: "브리핑이 오면 알려 드릴까요?", body: "하루 두 번, 출근길과 퇴근길에만 보내요. 설정에서 언제든 끌 수 있어요." });
  return list;
}

// ---------- 진행 상태(화면을 옮겨도 이어지게 모듈에 두고, 새로 고침에 대비해 sessionStorage에도) ----------

type TourState = { step: number } | null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
function load(): TourState {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(sessionStorage.getItem(STATE_KEY) ?? "null") as { step?: unknown } | null;
    return v && typeof v.step === "number" ? { step: v.step } : null;
  } catch {
    return null;
  }
}
let state: TourState = load();
function setTour(next: TourState) {
  state = next;
  try {
    if (next) sessionStorage.setItem(STATE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STATE_KEY);
  } catch {}
  listeners.forEach((l) => l());
}
const tourSeenHere = () => {
  try {
    return localStorage.getItem(TOUR_KEY) === "1";
  } catch {
    return true; // 저장소를 못 쓰면 매번 뜨지 않게 본 것으로
  }
};

/** 오늘 화면에서 처음 온 회원이면 부른다. 이미 봤거나 진행 중이면 아무것도 안 한다 */
export function startTour() {
  if (state || tourSeenHere()) return;
  setTour({ step: 0 });
}

/** 이 기기에서 기능 안내를 이미 봤는지(가입 축하 팝업은 그 뒤에 뜬다). 끝나는 순간 바뀐다. 서버에서는 안 본 것으로 */
export function useTourSeen(): boolean {
  return useSyncExternalStore(subscribe, tourSeenHere, () => false);
}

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

const PATHS: Record<Page, string> = { today: "/today", report: "/report", abilities: "/abilities" };

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8;
const EDGE = 6;

/** (app) 레이아웃에 하나. 진행 중인 기능 안내를 어느 화면에서든 그린다 */
export function TourHost({ pushOn }: { pushOn: boolean }) {
  const { audio } = useProfile();
  const tour = useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
  const router = useRouter();
  const pathname = usePathname();
  const layer = useLayer();
  const toast = useToast();
  /** 알림을 물을 수 있는지(모르는 동안은 묻는 단계를 둔다) */
  const [askable, setAskable] = useState<boolean | null>(null);
  const list = useMemo(() => steps(audio, askable !== false), [audio, askable]);
  const [rect, setRect] = useState<Rect | null>(null);
  // 짚을 곳을 찾고 자리를 잡은 단계(그 전에는 카드를 숨기고 화면만 어둡게)
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const navigatedFor = useRef<number | null>(null);
  const openedFor = useRef<number | null>(null);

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
      .catch(() => false)
      .then((v) => alive && setAskable(v));
    return () => {
      alive = false;
    };
  }, [tour, askable, pushOn]);

  // 단계마다: 그 화면으로 옮기고(이슈 시트 단계는 시트를 열고), 짚을 곳이 그려질 때까지 기다렸다가 위쪽으로 스크롤하고 자리를 따라간다
  useEffect(() => {
    if (!tour || !s || !want || !key) return;
    if (!here) {
      if (navigatedFor.current !== step) {
        navigatedFor.current = step;
        router.push(want);
      }
      return;
    }
    track("tour_step", { step: step + 1 });
    if (s.open === "watch" && openedFor.current !== step) {
      openedFor.current = step;
      window.dispatchEvent(new Event(ISSUE_OPEN_WATCH_EVENT));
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
      el = s.target ? findTarget(s.target) : null;
      if (s.target && !el && ++tries < (s.page === "report" ? 80 : 40)) return;
      clearInterval(poll);
      if (el && !isPinned(el)) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      follow();
      settle = setTimeout(() => {
        follow();
        setReadyFor(key);
        nextRef.current?.focus();
      }, s.open ? 600 : 400);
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

  const closeSheet = () => {
    if (s?.open) window.dispatchEvent(new Event(TOUR_CLOSE_INSIGHT_EVENT));
  };

  const finish = useCallback(
    (how: "done" | "skip" | "push_on" | "push_later" | "push_fail") => {
      if (!state) return;
      track("tour_end", { step: step + 1, how });
      try {
        localStorage.setItem(TOUR_KEY, "1");
      } catch {}
      if (s?.open) window.dispatchEvent(new Event(TOUR_CLOSE_INSIGHT_EVENT));
      setTour(null);
      navigatedFor.current = null;
      openedFor.current = null;
      setError(null);
      if (pathname !== "/today") router.push("/today");
    },
    [step, s, pathname, router],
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
    closeSheet();
    setTour({ step: to });
  };
  const next = () => (step >= list.length - 1 ? finish("done") : go(step + 1));
  const skip = () => {
    const ask = list.findIndex((x) => x.ask);
    if (ask > step) go(ask);
    else finish("skip");
  };
  const later = () => {
    markPushAsked();
    finish("push_later");
  };
  const turnOn = async () => {
    setBusy(true);
    setError(null);
    const r = await registerThisBrowser().catch(() => ({ ok: false as const, reason: "failed" as const }));
    if (!r.ok) {
      setBusy(false);
      markPushAsked();
      setError(r.reason === "denied" ? "휴대폰 설정에서 맹고 알림을 허용해 주세요." : "알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
      return;
    }
    const res = await setPushEnabled(true).catch(() => ({ enabled: false }));
    setBusy(false);
    track("notify_toggle", { on: res.enabled, where: "feature_tour", ...(r.settings ? { via: "settings" } : {}) });
    if (!res.enabled) {
      setError("알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
      return;
    }
    finish("push_on");
    toast.showError("다음 브리핑이 오면 알려 드릴게요");
    router.refresh();
  };

  if (!tour || !s || !layer) return null;
  const ready = readyFor === key && here;
  const last = step === list.length - 1;
  // 안내 카드 자리: 짚은 곳이 화면 위쪽이면 그 아래, 아래쪽이면 그 위. 짚을 곳이 없으면(알림 묻기) 화면 가운데
  const vh = window.innerHeight;
  const below = rect ? rect.top + rect.height / 2 < vh * 0.55 : false;
  const cardPos: React.CSSProperties = !rect || !s.target
    ? { top: "50%", transform: "translateY(-50%)" }
    : below
      ? { top: Math.min(rect.top + rect.height + 12, vh - 260) }
      : { bottom: Math.max(vh - rect.top + 12, 16) };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="feature-tour-title" aria-describedby="feature-tour-body" className="fixed inset-0 z-[70]">
      {/* 짚은 곳만 밝게: 둘레 그림자로 나머지를 어둡게 덮는다 */}
      {ready && rect && s.target ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed shadow-[0_0_0_9999px_rgb(31_35_64/0.62)] ring-4 ring-mango motion-safe:transition-[top,left,width,height,border-radius] motion-safe:duration-300"
          // 작은 동그란 버튼은 알약 모양으로, 카드·묶음은 카드 모서리에 맞춘다
          style={{ ...rect, borderRadius: Math.min(rect.width, rect.height) < 80 ? 9999 : 22 }}
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[rgb(31_35_64/0.62)]" />
      )}

      {ready && (
        <div className="fixed inset-x-4 mx-auto max-w-[380px]" style={cardPos}>
          <div key={step} className="pop rounded-[24px] bg-paper p-5 text-ink shadow-[0_24px_60px_rgb(31_35_64/0.35)]">
            <h2 id="feature-tour-title" className="break-keep text-[19px] font-black leading-snug tracking-[-0.03em]">
              {s.title}
            </h2>
            <p id="feature-tour-body" className="mt-1.5 break-keep text-[15px] font-semibold leading-relaxed text-sub">
              {s.body}
            </p>
            {s.ask ? (
              <>
                {error && (
                  <p role="alert" className="mt-3 text-[13.5px] font-bold text-cherry">
                    {error}
                  </p>
                )}
                <div className="mt-5 flex items-center gap-2">
                  <button type="button" onClick={error ? () => finish("push_fail") : later} className="min-h-12 px-4 text-[15px] font-extrabold text-sub hover:underline">
                    {error ? "닫기" : "나중에"}
                  </button>
                  {!error && (
                    <button ref={nextRef} type="button" onClick={() => void turnOn()} disabled={busy} className="btn min-h-12 flex-1 text-[16px]">
                      네, 받을게요
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="mt-5 flex items-center justify-between gap-3">
                <span className="text-[13px] font-extrabold tabular-nums text-faint">{`${step + 1} / ${list.length}`}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={skip} className="min-h-11 px-3 text-[15px] font-extrabold text-sub hover:underline">
                    건너뛰기
                  </button>
                  <button ref={nextRef} type="button" onClick={next} className="btn btn-ink min-h-11 px-5 text-[15px]">
                    {last ? "시작하기" : "다음"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>,
    layer,
  );
}
