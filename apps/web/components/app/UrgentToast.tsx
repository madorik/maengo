"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { kstDate } from "@maengo/core/kst";
import { URGENT_NAME } from "@maengo/core/urgent";
import { noteUrgentPreviewDone } from "@/app/actions";
import { Crown, IconClose, IconPause, IconPlay } from "@/components/icons";
import { BOOSTER_CHECK_EVENT } from "@/components/premium/BoosterPopup";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { IDLE_ITEM, itemAudio } from "@/lib/player/item-audio";

// 1분 긴급 브리핑 토스트(2026-12-09 사용자 '상단에 영역을 추가하지 말고, toast 형태로 못보여줘?', core/urgent.ts).
// 화면 위에 남색 알림으로 내려온다(같은 날 '상단에 띄워야 눈에 잘 띄지 않나?': 휴대폰 알림처럼 위, 아래는 플레이어 버튼·메뉴·되돌리기 알림이 있다).
// 위로 밀면 닫힌다. 장중 급변을 찾은 날 퇴근길 브리핑이 열리기 전(17:10)까지 이 기기에서 하루 한 번,
// 또는 알림·종을 눌러 왔을 때(?urgent=날짜) 그날 것을 늘. 1분 남짓이라 플레이어 창 없이 여기서 바로 튼다.
// Premium은 끝까지, Free는 앞부분(끝에 앵커가 '끝까지는 프리미엄에서…')을 듣고, 다 들으면 묻고 답하는 Premium 권유와 핫부스터(까닭 urgent).
// 듣는 동안은 다른 화면으로 옮겨도 남아 이어진다. 오늘 소식·앵커 브리핑·글 듣기와 소리가 겹치지 않게 서로 멈춘다. (app) 레이아웃에 한 번 둔다

type Urgent = { date: string; title: string; outlet: string | null; time: string; paragraphs: string[]; hidden: number; preview: boolean };
type Status = "idle" | "loading" | "playing" | "paused" | "done" | "error";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 이 기기에서 저절로 띄운 날(하루 한 번) */
const SEEN_KEY = "maengo_urgent_seen";
/** 손대지 않으면 닫히기까지. 다 들은 Premium은 짧게 */
const SHOW_MS = 10_000;
const DONE_MS = 3_000;
/** 오늘 것이 있는지 다시 묻기까지(오늘 화면을 오갈 때마다 묻지 않게). 급변은 10분마다 찾는다 */
const RECHECK_MS = 5 * 60_000;
let checkedAt = 0;

function seenToday(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === kstDate(new Date());
  } catch {
    return false;
  }
}

function markSeen(date: string) {
  try {
    localStorage.setItem(SEEN_KEY, date);
  } catch {}
}

/** 위에 알림 권유 띠가 이미 떠 있는지(components/app/AppPushOffer.tsx). 그때만 아래에 띄운다. 권유 띠는 이 알림이 떠 있는 동안 기다린다 */
function offerShown(): boolean {
  return !!document.querySelector("[data-push-offer]");
}
/** 위로 이만큼 밀면 닫는다 */
const SWIPE_PX = 28;

/** useSearchParams 때문에 Suspense로 감싼다(components/NavProgress.tsx와 같은 까닭) */
export function UrgentToast() {
  return (
    <Suspense fallback={null}>
      <UrgentToastHost />
    </Suspense>
  );
}

function UrgentToastHost() {
  const pathname = usePathname();
  const asked = useSearchParams().get("urgent");
  // 오늘 화면에서만 묻는다. 알림·종에서 왔으면 그날 것, 아니면 지금 것(now: 서버가 17:10 전인지 본다)
  const pick = pathname === "/today" ? (asked && DAY.test(asked) ? asked : "now") : null;
  const { voice } = useProfile();
  const player = usePlayer();
  const anchor = useAnchor();
  const item = useSyncExternalStore(itemAudio.subscribe, itemAudio.snapshot, () => IDLE_ITEM);
  const audioRef = useRef<HTMLAudioElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);
  const [data, setData] = useState<Urgent | null>(null);
  const [open, setOpen] = useState(false);
  /** 위 자리가 차 있어 아래에 띄웠는지 */
  const [low, setLow] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [pos, setPos] = useState(0);
  const [ended, setEnded] = useState(false);
  const [hover, setHover] = useState(false);
  const on = status === "playing" || status === "loading";
  // 지금 떠 있는 날(닫혀 있으면 null). 다시 물어 온 것이 같은 날이면 이어 간다
  const shownRef = useRef<string | null>(null);
  useEffect(() => {
    shownRef.current = open && data ? data.date : null;
  }, [open, data]);

  useEffect(() => {
    if (!pick) return;
    if (pick === "now") {
      if (seenToday() || Date.now() - checkedAt < RECHECK_MS) return;
      checkedAt = Date.now();
    }
    let live = true;
    fetch(withBase(`/api/urgent?d=${pick}`), { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Urgent>) : null))
      .then((d) => {
        if (!live || !d) return;
        if (pick === "now") markSeen(d.date);
        // 떠 있는 같은 날 것은 그대로 잇는다. 아니면(닫혔다 다시 열면 <audio>도 새로 생긴다) 처음부터
        if (!shownRef.current || shownRef.current !== d.date) {
          startedRef.current = false;
          setStatus("idle");
          setPos(0);
          setEnded(false);
          setHover(false);
          setLow(offerShown());
        }
        setData(d);
        setOpen(true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pick]);

  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 들어오기: 위에서 내려온다(아래 자리면 아래에서 떠오른다). 동작 줄이기면 흐리게만
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!open || !el) return;
    el.animate(
      reduced()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: `translateY(${low ? 16 : -20}px)` },
            { opacity: 1, transform: "none" },
          ],
      { duration: reduced() ? 150 : 320, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
    );
  }, [open, low]);

  // 나가기: 밀던 자리에서 위로(아래 자리면 흐리게) 빠진다
  const close = useCallback(() => {
    audioRef.current?.pause();
    const el = cardRef.current;
    const done = () => setOpen(false);
    if (!el || reduced()) return done();
    const from = el.style.transform || "none";
    el.animate(
      [
        { opacity: 1, transform: from },
        { opacity: 0, transform: low ? from : "translateY(-28px)" },
      ],
      { duration: 180, easing: "ease-in", fill: "forwards" },
    ).finished.then(done, done);
  }, [low]);

  // 위로 밀어 닫기(휴대폰 알림처럼). 손가락을 따라 올라가고, 덜 밀면 제자리로. 민 뒤의 누름은 버튼에 닿지 않게 막는다
  const drag = useRef<{ id: number; y: number; dy: number } | null>(null);
  const swiped = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (low) return;
    drag.current = { id: e.pointerId, y: e.clientY, dy: 0 };
    swiped.current = false;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = cardRef.current;
    if (!d || d.id !== e.pointerId || !el) return;
    d.dy = Math.min(0, e.clientY - d.y);
    if (d.dy > -6) return;
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    el.style.transform = `translateY(${d.dy}px)`;
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.dy <= -SWIPE_PX && e.type === "pointerup") {
      swiped.current = true;
      return close();
    }
    const el = cardRef.current;
    if (el && el.style.transform) {
      el.style.transform = "";
      if (d.dy <= -6) swiped.current = true;
    }
  };

  // 다른 화면으로 옮기면 걷는다. 듣는 중이면 남겨 끝까지 잇는다
  const [path, setPath] = useState(pathname);
  if (path !== pathname) {
    setPath(pathname);
    if (open && !on) setOpen(false);
  }

  // 손대지 않으면 닫힌다. 듣는 동안·올려 두는 동안은 기다린다
  useEffect(() => {
    if (!open || on || hover) return;
    const t = window.setTimeout(close, status === "done" && !data?.preview ? DONE_MS : SHOW_MS);
    return () => window.clearTimeout(t);
  }, [open, on, hover, status, data?.preview, close]);

  // Esc로 닫기(시트가 열려 있으면 Esc는 시트 몫이라 알림에 포커스가 있을 때만)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const inside = !!cardRef.current?.contains(document.activeElement);
      if (!inside && document.querySelector("dialog[open]")) return;
      if (inside) e.preventDefault();
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  // 오늘 소식·앵커 브리핑·글 듣기가 소리를 내기 시작하면 이쪽은 멈춘다
  useEffect(() => {
    const a = audioRef.current;
    if (a && !a.paused && (player.status === "playing" || anchor.status === "playing" || item.status === "playing")) a.pause();
  }, [player.status, anchor.status, item.status]);

  if (!open || !data) return null;
  const src = withBase(`/api/urgent/audio?d=${data.date}&voice=${voice}`);
  const mode = data.preview ? "urgent_preview" : "urgent";

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (on) return a.pause();
    // 다른 소리를 먼저 멈춘다(누르는 순간 play()를 불러야 iOS가 소리를 낸다)
    if (player.status === "playing") player.pause();
    if (anchor.status === "playing" || anchor.status === "loading") anchor.pause();
    if (item.status === "playing") itemAudio.pause();
    if (status === "done" || status === "error") {
      if (status === "error") a.load();
      a.currentTime = 0;
      setPos(0);
      setEnded(false);
      startedRef.current = false;
    }
    setStatus("loading");
    a.play().catch(() => setStatus("error"));
    if (!startedRef.current) {
      startedRef.current = true;
      track("listen_start", { mode });
    }
  };

  const onEnded = () => {
    setStatus("done");
    setPos(1);
    track("listen_complete", { mode });
    if (!data.preview) return;
    setEnded(true);
    // 핫부스터 까닭을 남기고 팝업이 다시 묻게 한다(대상이 아니면 아무 일도 없다)
    noteUrgentPreviewDone()
      .then(() => window.dispatchEvent(new Event(BOOSTER_CHECK_EVENT)))
      .catch(() => {});
  };

  // 자리: 위(알림 권유 띠와 같은 높이). 권유 띠가 먼저 떠 있으면 아래 — 글 화면은 '이 글 듣기' 막대 위, 그 밖은 플레이어 버튼 위(모바일은 아래 메뉴 위)
  const place = !low
    ? "top-[calc(env(safe-area-inset-top)+10px)] touch-none"
    : pathname.startsWith("/article")
      ? "bottom-[calc(var(--listen-bar-h,104px)+88px)]"
      : "bottom-[calc(max(var(--tabbar-h),env(safe-area-inset-bottom)+4px)+88px)] lg:bottom-[100px]";
  const line =
    status === "error" ? "지금은 들을 수 없어요. 다시 눌러 주세요" : status === "loading" && pos === 0 ? "준비하고 있어요" : data.title;

  return (
    <div
      ref={cardRef}
      role="region"
      aria-label={URGENT_NAME}
      data-urgent-toast=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHover(false);
      }}
      className={`fixed inset-x-3 z-50 mx-auto max-w-[420px] overflow-hidden rounded-[20px] bg-[#1F2340] text-white shadow-[0_12px_32px_rgb(31_35_64/0.3)] dark:bg-[#2A2E40] dark:ring-2 dark:ring-[#383D53] ${place}`}
    >
      {data.preview && ended ? (
        // Free가 앞부분을 다 들었다: 묻고 답하기(2026-12-02 사용자 권유 문구 규칙)
        <div className="flex items-center gap-2.5 py-1.5 pl-4 pr-1.5">
          <Crown className="size-6" />
          <p className="min-w-0 flex-1 break-keep text-[15px] font-bold leading-snug">끝까지 들어 보시겠어요?</p>
          <Link href="/premium?from=urgent" className="flex min-h-11 shrink-0 items-center rounded-xl px-3 text-[15px] font-extrabold text-mango no-underline hover:bg-white/10 active:bg-white/15">
            네, 들을게요
          </Link>
          <CloseButton onClick={close} />
        </div>
      ) : (
        <div className="flex items-center gap-3 py-2.5 pl-3 pr-1.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={on ? `${URGENT_NAME} 멈추기` : `${URGENT_NAME} 듣기`}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340] active:scale-[0.96]"
          >
            {on ? <IconPause className="size-5" /> : <IconPlay className="size-[22px] translate-x-px" />}
          </button>
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="flex items-center gap-1 text-[12.5px] font-extrabold tracking-[-0.01em] text-mango">
              {URGENT_NAME}
              {data.preview && <Crown className="size-3.5" />}
              <span className="ml-0.5 font-semibold text-white/60">{data.time}</span>
            </p>
            <p className="mt-0.5 truncate text-[15px] font-bold tracking-[-0.02em]">{line}</p>
          </div>
          <CloseButton onClick={close} />
        </div>
      )}
      {status !== "idle" && !(data.preview && ended) && (
        <div className="h-[3px] bg-white/15" aria-hidden="true">
          <div className="h-full bg-mango transition-[width] duration-300" style={{ width: `${Math.round(pos * 1000) / 10}%` }} />
        </div>
      )}
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        onPlaying={() => setStatus("playing")}
        onWaiting={() => setStatus("loading")}
        onPause={(e) => {
          if (!e.currentTarget.ended) setStatus("paused");
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.duration > 0 && Number.isFinite(a.duration)) setPos(a.currentTime / a.duration);
        }}
        onEnded={onEnded}
        onError={() => setStatus("error")}
      />
    </div>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="닫기" className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white/55 hover:bg-white/10 active:bg-white/15">
      <IconClose className="size-5" />
    </button>
  );
}
