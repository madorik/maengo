"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { URGENT_NAME, URGENT_PREVIEW_TAIL, urgentMove } from "@maengo/core/urgent";
import { noteUrgentPreviewDone } from "@/app/actions";
import { Crown, IconChevronRight, IconClose, IconPause, IconPlay } from "@/components/icons";
import { SeekBar } from "@/components/listen/SeekBar";
import { BOOSTER_CHECK_EVENT } from "@/components/premium/BoosterPopup";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { Phrases } from "@/components/ui/Phrases";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { paraAt, paraStarts } from "@/lib/player/anchor-time";
import { anchorArtwork, hideMedia, showMedia } from "@/lib/native/media";
import { interrupted, onOtherPlaying, SOUND, tellPlaying } from "@/lib/player/sounds";

// 1분 긴급 브리핑 토스트(2026-12-09 사용자 '상단에 영역을 추가하지 말고, toast 형태로 못보여줘?', core/urgent.ts).
// 화면 위에 남색 알림으로 내려온다(같은 날 '상단에 띄워야 눈에 잘 띄지 않나?': 휴대폰 알림처럼 위, 아래는 플레이어 버튼·메뉴·되돌리기 알림이 있다).
// 위로 밀면 닫힌다. 장중 급변을 찾은 날 퇴근길 브리핑이 열리기 전(17:10)까지 이 기기에서 하루 한 번(더 센 단계로 번지면 한 번 더, 2026-12-25),
// 또는 알림·종을 눌러 왔을 때(?urgent=날짜) 그날 것을 늘. 1분 남짓이라 플레이어 창 없이 여기서 바로 튼다.
// Premium은 끝까지, Free는 무슨 일까지(끝에 앵커가 '왜 그런지는 프리미엄에서…')를 듣고, 다 들으면 묻고 답하는 Premium 권유('왜 떨어졌는지 들어 보시겠어요?')와 핫부스터(까닭 urgent).
// 2026-12-12 사용자 '푸시알림은 Free도 받게 하자. 그런데 이유는 프리미엄만 보게하고 프리미엄으로 유도하는 버튼 보여주자': 알림은 앱 알림을 켠 모두에게 가고, 원인 문장은 Premium만(core/urgent.ts urgentFreePart).
// 듣는 동안은 다른 화면으로 옮겨도 남아 이어진다. 오늘 소식·앵커 브리핑·글 듣기와 소리가 겹치지 않게 서로 멈춘다. (app) 레이아웃에 한 번 둔다
// 2026-12-11 원고 시트(사용자 '재생만 누를 수 있고 왜 그런지 브리핑 원고를 못보는게 좀 아쉬워' → 시안 B안 고름): 토스트 글자를 누르면 아래에서 원고가 올라온다.
// 앵커 브리핑 플레이어의 원고(components/listen/AnchorPanel.tsx)와 같은 모양: 지금 읽는 문단에 망고 세로 줄, 문단을 누르면 거기부터.
// 다른 점은 듣기 전엔 모든 문단을 진하게(소리 없이 읽기만 하는 사람), 원인 문장(why)에 오늘 화면 큰 제목과 같은 망고 형광펜.
// Free는 듣는 범위와 같게 무슨 일까지만 보이고 나머지는 흐리게(원인 자리에 흐린 형광펜), 끝에 '왜 떨어졌는지 들어 보시겠어요?' + '네, 들을게요'. 시트가 열린 동안 토스트는 숨고 소리는 이어진다

type Urgent = {
  date: string;
  /** 그날 보낸 가장 센 단계(지수 급변 1·사이드카 2·서킷브레이커 3~5, core/urgent.ts urgentLevel). 번지면 올라가고 원고도 바뀐다 */
  level: number;
  title: string;
  outlet: string | null;
  time: string;
  paragraphs: string[];
  hidden: number;
  preview: boolean;
  /** 원인을 말하는 문장(paragraphs 안 글자 그대로). Free·보이는 원고에 없으면 null */
  why: string | null;
};
type Status = "idle" | "loading" | "playing" | "paused" | "done" | "error";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 이 기기에서 저절로 띄운 날과 단계('날짜#단계'). 같은 날 더 센 단계로 번지면(2026-12-25) 한 번 더 띄운다 */
const SEEN_KEY = "maengo_urgent_seen";
/** 손대지 않으면 닫히기까지. 다 들은 Premium은 짧게 */
const SHOW_MS = 10_000;
const DONE_MS = 3_000;
/** 오늘 것이 있는지 다시 묻기까지(오늘 화면을 오갈 때마다 묻지 않게). 급변은 10분마다 찾는다 */
const RECHECK_MS = 5 * 60_000;
let checkedAt = 0;

const seenKey = (d: Pick<Urgent, "date" | "level">) => `${d.date}#${d.level}`;

/** 이 단계를 이미 저절로 띄웠는지(예전 값은 날짜만: 첫 단계로 본다) */
function seen(d: Pick<Urgent, "date" | "level">): boolean {
  try {
    const v = localStorage.getItem(SEEN_KEY);
    return v === seenKey(d) || (v === d.date && d.level <= 1);
  } catch {
    return false;
  }
}

function markSeen(d: Pick<Urgent, "date" | "level">) {
  try {
    localStorage.setItem(SEEN_KEY, seenKey(d));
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
  /** 원고 시트가 열려 있는지. 열린 동안 토스트는 숨고(닫히지 않고) 소리는 이어진다 */
  const [script, setScript] = useState(false);
  /** 원고의 지금 읽는 문단·재생 막대용(ms). 길이를 모르면 0 */
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(0);
  /** 길이를 알기 전에 누른 문단(길이를 알면 거기로 옮긴다) */
  const pendingRef = useRef<number | null>(null);
  const on = status === "playing" || status === "loading";
  // 지금 떠 있는 날·단계(닫혀 있으면 null). 다시 물어 온 것이 같으면 이어 간다
  const shownRef = useRef<string | null>(null);
  useEffect(() => {
    shownRef.current = open && data ? seenKey(data) : null;
  }, [open, data]);

  useEffect(() => {
    if (!pick) return;
    if (pick === "now") {
      if (Date.now() - checkedAt < RECHECK_MS) return;
      checkedAt = Date.now();
    }
    let live = true;
    fetch(withBase(`/api/urgent?d=${pick}`), { cache: "no-store" })
      .then((r) => (r.ok && r.status !== 204 ? (r.json() as Promise<Urgent>) : null))
      .then((d) => {
        if (!live || !d) return;
        if (pick === "now") {
          if (seen(d)) return;
          markSeen(d);
        }
        // 떠 있는 같은 것은 그대로 잇는다. 아니면(닫혔다 다시 열면 <audio>도 새로 생긴다) 처음부터
        if (!shownRef.current || shownRef.current !== seenKey(d)) {
          startedRef.current = false;
          setStatus("idle");
          setPos(0);
          setEnded(false);
          setHover(false);
          setScript(false);
          setPosMs(0);
          setDurMs(0);
          pendingRef.current = null;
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

  // 다른 화면으로 옮기면 걷는다. 듣는 중이거나 원고를 보는 중이면 남겨 끝까지 잇는다
  const [path, setPath] = useState(pathname);
  if (path !== pathname) {
    setPath(pathname);
    if (open && !on && !script) setOpen(false);
  }

  // 손대지 않으면 닫힌다. 듣는 동안·올려 두는 동안·원고를 보는 동안은 기다린다
  useEffect(() => {
    if (!open || on || hover || script) return;
    const t = window.setTimeout(close, status === "done" && !data?.preview ? DONE_MS : SHOW_MS);
    return () => window.clearTimeout(t);
  }, [open, on, hover, script, status, data?.preview, close]);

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

  // 오늘 소식·앵커 브리핑·글 듣기·딥리서치가 소리를 내기 시작하면 이쪽은 멈춘다
  useEffect(() => onOtherPlaying(SOUND.urgent, () => audioRef.current?.pause()), []);

  // 잠금 화면·안드로이드 알림 자리(2027-01-02: 안드로이드는 이 자리가 없으면 화면을 끄는 순간 소리가 멈춘다, lib/native/media.ts)
  const live = open && !!data && (on || status === "paused");
  const title = data?.title ?? "";
  useEffect(() => {
    if (!live) return hideMedia("urgent");
    showMedia(
      "urgent",
      { title, album: URGENT_NAME, playing: on, position: audioRef.current?.currentTime ?? 0, duration: durMs / 1000, rate: 1, ...anchorArtwork(voice) },
      (action, seekTime) => {
        const a = audioRef.current;
        if (!a) return;
        if (action === "play") void a.play().catch(() => {});
        else if (action === "pause") a.pause();
        else if (action === "seekbackward") a.currentTime = Math.max(0, a.currentTime - 15);
        else if (action === "seekforward") a.currentTime = a.currentTime + 15;
        else if (action === "seekto" && seekTime !== undefined) a.currentTime = seekTime;
      },
    );
  }, [live, on, title, durMs, voice]);
  useEffect(() => () => hideMedia("urgent"), []);

  if (!open || !data) return null;
  const src = withBase(`/api/urgent/audio?d=${data.date}&n=${data.level}&voice=${voice}`);
  const mode = data.preview ? "urgent_preview" : "urgent";
  // 원고 시트의 지금 읽는 문단: 음성이 파일 하나라 글자 수로 어림한다(lib/player/anchor-time.ts). Free 음성은 무슨 일까지 + 끝 한 마디
  const starts = paraStarts(data.preview ? [...data.paragraphs, URGENT_PREVIEW_TAIL] : data.paragraphs, durMs);
  const reading = durMs > 0 && (status === "playing" || status === "paused" || status === "loading");
  const cur = reading ? paraAt(starts, posMs) : -1;

  /** 튼다. fromMs면 거기부터(원고 문단을 눌렀을 때) */
  const play = (fromMs?: number) => {
    const a = audioRef.current;
    if (!a) return;
    // 다른 소리를 먼저 멈춘다(누르는 순간 play()를 불러야 iOS가 소리를 낸다)
    if (player.status === "playing" || player.preparing || player.starting) player.pause();
    if (anchor.status === "playing" || anchor.status === "loading") anchor.pause();
    if (status === "done" || status === "error") {
      if (status === "error") a.load();
      a.currentTime = 0;
      setPos(0);
      setPosMs(0);
      setEnded(false);
      startedRef.current = false;
    }
    if (fromMs !== undefined) {
      a.currentTime = fromMs / 1000;
      setPosMs(fromMs);
    }
    setStatus("loading");
    a.play().catch((e: unknown) => !interrupted(e) && setStatus("error"));
    if (!startedRef.current) {
      startedRef.current = true;
      track("listen_start", { mode });
    }
  };

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (on) return a.pause();
    play();
  };

  /** 원고 문단을 누르면 거기부터. 길이를 아직 모르면(처음 누름) 틀고, 길이를 알게 되면 옮긴다 */
  const goPara = (i: number) => {
    const a = audioRef.current;
    if (!a) return;
    if (durMs > 0) {
      const at = starts[i] ?? 0;
      if (a.paused) return play(at);
      a.currentTime = at / 1000;
      setPosMs(at);
      return;
    }
    pendingRef.current = i;
    if (!on) play();
  };

  const seekTo = (ms: number) => {
    const a = audioRef.current;
    if (!a || !durMs) return;
    a.currentTime = ms / 1000;
    setPosMs(ms);
  };

  const openScript = () => {
    setScript(true);
    track("script_tab_open", { mode });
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
    <>
      {!script && (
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
              <p className="min-w-0 flex-1 break-keep text-[15px] font-bold leading-snug">{askWhy(data.title)}</p>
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
              {/* 글자를 누르면 원고 시트(2026-12-11 B안) */}
              <button type="button" onClick={openScript} className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-xl text-left">
                <span className="min-w-0 flex-1" aria-live="polite">
                  <span className="sr-only">원고 보기, </span>
                  <span className="flex items-center gap-1 text-[12.5px] font-extrabold tracking-[-0.01em] text-mango">
                    {URGENT_NAME}
                    {data.preview && <Crown className="size-3.5" />}
                    <span className="ml-0.5 font-semibold text-white/60">{data.time}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[15px] font-bold tracking-[-0.02em]">{line}</span>
                </span>
                <IconChevronRight className="size-5 shrink-0 text-white/70" />
              </button>
              <CloseButton onClick={close} />
            </div>
          )}
          {status !== "idle" && !(data.preview && ended) && (
            <div className="h-[3px] bg-white/15" aria-hidden="true">
              <div className="h-full bg-mango transition-[width] duration-300" style={{ width: `${Math.round(pos * 1000) / 10}%` }} />
            </div>
          )}
        </div>
      )}
      {/* 원고 시트가 열려 토스트가 숨어도 소리는 이어지게 바깥에 둔다 */}
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        // 글 듣기·딥리서치가 소리를 내고 있으면 멈추게 한다
        onPlay={() => tellPlaying(SOUND.urgent)}
        onPlaying={() => setStatus("playing")}
        onWaiting={() => setStatus("loading")}
        onPause={(e) => {
          if (!e.currentTarget.ended) setStatus("paused");
        }}
        onDurationChange={(e) => {
          const a = e.currentTarget;
          if (!(a.duration > 0 && Number.isFinite(a.duration))) return;
          const d = a.duration * 1000;
          setDurMs(d);
          // 길이를 알기 전에 누른 문단으로 옮긴다
          const k = pendingRef.current;
          if (k === null) return;
          pendingRef.current = null;
          const at = paraStarts(data.preview ? [...data.paragraphs, URGENT_PREVIEW_TAIL] : data.paragraphs, d)[k] ?? 0;
          a.currentTime = at / 1000;
          setPosMs(at);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.duration > 0 && Number.isFinite(a.duration)) setPos(a.currentTime / a.duration);
          setPosMs(a.currentTime * 1000);
        }}
        onEnded={onEnded}
        onError={() => setStatus("error")}
      />
      <Sheet
        title={`${URGENT_NAME} 원고`}
        open={script}
        onClose={() => setScript(false)}
        head={
          <>
            <p className="flex items-center gap-1 text-[13px] font-extrabold text-mango-deep">
              {URGENT_NAME}
              {data.preview && <Crown className="size-3.5" />}
            </p>
            <h2 className="mt-1.5 break-keep text-balance text-[21px] font-black leading-[1.34] tracking-[-0.035em]">
              <Phrases text={data.title} />
            </h2>
            <p className="mt-1.5 text-[13px] font-semibold text-sub">{data.outlet ? `${data.outlet}, ${data.time}` : data.time}</p>
          </>
        }
      >
        {/* 열 때만 그린다(형광펜이 열 때 한 번 그어지게). 닫을 땐 시트가 다 내려간 뒤에 onClose라 끝까지 보인다 */}
        {script && (
          <>
            <div className="sticky top-0 z-10 -mx-5 flex items-center gap-3.5 border-b border-line bg-paper px-5 pb-3 pt-1">
              <button
                type="button"
                onClick={toggle}
                aria-label={on ? `${URGENT_NAME} 멈추기` : `${URGENT_NAME} 듣기`}
                aria-busy={status === "loading" || undefined}
                className="btn btn-sky size-[52px] min-h-0 shrink-0 rounded-full p-0"
              >
                {status === "loading" ? <Spinner className="size-6" /> : on ? <IconPause className="size-6" /> : <IconPlay className="size-7 translate-x-px" />}
              </button>
              <div className="min-w-0 flex-1">
                <SeekBar valueMs={posMs} totalMs={durMs} onSeek={seekTo} disabled={!durMs} label={`${URGENT_NAME} 재생 위치`} className="h-3" />
              </div>
            </div>
            {status === "error" && <p className="pt-3 text-[14px] font-semibold text-sub">지금은 들을 수 없어요. 다시 눌러 주세요</p>}
            <ol className="flex flex-col gap-3.5 pt-4">
              {data.paragraphs.map((p, i) => {
                const now = i === cur;
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => goPara(i)}
                      aria-current={now || undefined}
                      className={`block break-keep text-left text-[16px] leading-[1.7] tracking-[-0.02em] ${
                        now ? "-ml-4 w-[calc(100%+16px)] border-l-[3px] border-mango pl-[13px] font-bold text-ink" : `w-full font-medium ${reading ? "text-sub" : "text-ink"}`
                      }`}
                    >
                      <Marked text={p} mark={data.why} />
                    </button>
                  </li>
                );
              })}
              {data.preview &&
                HIDDEN_TEXT.slice(0, Math.min(HIDDEN_TEXT.length, data.hidden)).map((t, i) => (
                  <li key={t} aria-hidden="true" className="select-none text-[16px] font-medium leading-[1.7] text-faint blur-[4.5px]">
                    {/* 원인 문장 자리: Premium 원고처럼 형광펜이 흐리게 비친다(왜는 Premium만, 2026-12-12) */}
                    {i === 0 ? <Marked text={t} mark={HIDDEN_WHY} /> : t}
                  </li>
                ))}
            </ol>
            {data.preview && data.hidden > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <p className="break-keep text-[17px] font-extrabold tracking-[-0.03em]">{askWhy(data.title)}</p>
                <Link href="/premium?from=urgent" className="btn mt-3 min-h-12 w-full text-[15px] no-underline">
                  네, 들을게요
                </Link>
              </div>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}

/** Free에게 가린 원고 자리(흐리게 그리는 자리 채움 글. 실제 원고는 보내지 않는다, AnchorPanel과 같다) */
const HIDDEN_WHY = "왜 이런 움직임이 나왔는지 원인을 짚는 문장입니다.";
const HIDDEN_TEXT = [
  `이어서 시장이 어떻게 반응하고 있는지 전합니다. ${HIDDEN_WHY}`,
  "장 마감까지 지켜볼 대목을 정리하고, 퇴근길 브리핑으로 이어집니다.",
];

/** Free 원고 끝의 물음(권유 문구 규칙: 묻고 답하기). 방향은 통신사 제목으로 */
function askWhy(title: string): string {
  const move = urgentMove(title);
  return `왜 ${move === "down" ? "떨어졌는지" : move === "up" ? "올랐는지" : "흔들렸는지"} 들어 보시겠어요?`;
}

/** 원인 문장에 망고 형광펜(오늘 화면 큰 제목 insight-mark와 같은 모양, 열 때 한 번 그어진다) */
function Marked({ text, mark }: { text: string; mark: string | null }) {
  const at = mark ? text.indexOf(mark) : -1;
  if (!mark || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="insight-mark">{mark}</span>
      {text.slice(at + mark.length)}
    </>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="닫기" className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white/55 hover:bg-white/10 active:bg-white/15">
      <IconClose className="size-5" />
    </button>
  );
}
