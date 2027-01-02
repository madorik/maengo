"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { anchorArtwork, hideMedia, showMedia } from "@/lib/native/media";
import { interrupted, onOtherPlaying, SOUND, tellPlaying } from "@/lib/player/sounds";
import { useWaitVoice } from "@/lib/player/use-wait-voice";

// 딥리서치 듣기(2026-12-01 사용자: 결제할 이유 2번 '딥리서치를 귀로', 출근길 3분). 오늘 듣기 플레이어와 따로 <audio> 하나에 파일 하나만 튼다
// (파일을 바꿔 끼우지 않아 잠금 화면에서도 이어진다). 누르는 순간 파일 주소를 걸고 play()를 불러 두면(iOS 자동 재생 정책), 처음 듣는 딥리서치는
// 서버가 음성을 만든 뒤 그대로 재생이 시작된다. 틀 때 오늘 듣기 플레이어는 멈춘다. 음성은 api/report/deep-audio(Premium).
// 잠금 화면·안드로이드 알림 자리도 다른 듣기와 같이 쓴다(2027-01-02: 안드로이드는 이 자리가 없으면 화면을 끄는 순간 소리가 멈춘다, lib/native/media.ts).
// 만드는 동안 오늘 소식과 같은 기다림 안내 음성을 들려준다('딥리서치도 귀로' 꿀팁은 건너뛴다, lib/player/use-wait-voice.ts, 2026-12-07 사용자 '안내 문구 들려주자')

type State = "idle" | "loading" | "playing" | "paused" | "error";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

// 듣기 버튼엔 길이(약 2분)를 적지 않는다(2026-11-25 사용자 원칙 '재생 버튼에 시간 표시 금지', 12-01 소개 화면 캡처 때 고침). 재생 중에는 지난 시간/전체를 보인다
export function DeepListen({ start, index }: { start: string; index: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  const player = usePlayer();
  const [state, setState] = useState<State>("idle");
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  // 딥리서치 듣기는 Premium만(Free는 DeepListenLocked)
  const wait = useWaitVoice(true, { skipPremiumTip: true });
  const waitRef = useRef(wait);
  /** 끊긴 자리(초). 다시 누르면 파일을 새로 걸고 여기서 잇는다 */
  const resumeRef = useRef(0);

  const pause = useCallback(() => {
    waitRef.current.stop();
    ref.current?.pause();
    // 기다림 안내가 말하는 중이면 본 소리는 이미 멈춰 있어 pause 이벤트가 오지 않는다. 상태를 직접 바꾼다('준비하고 있어요'에 갇히지 않게)
    setState((s) => (s === "playing" || s === "loading" ? "paused" : s));
  }, []);
  const playRef = useRef<() => void>(() => {});

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const on = (type: string, fn: () => void) => {
      a.addEventListener(type, fn);
      return () => a.removeEventListener(type, fn);
    };
    const offs = [
      // 다른 듣기(오늘 소식·앵커·글·긴급 브리핑)가 소리를 내면 멈추고, 내가 내면 그쪽을 멈추게 한다
      on("play", () => tellPlaying(SOUND.deep)),
      onOtherPlaying(SOUND.deep, pause),
      on("playing", () => {
        // 기다림 안내가 말하는 중이면 그 말을 끝낸 뒤 튼다
        if (waitRef.current.ready(a)) return;
        setState("playing");
      }),
      on("pause", () => {
        if (waitRef.current.holding()) return;
        waitRef.current.stop();
        setState((s) => (s === "error" ? s : "paused"));
      }),
      on("waiting", () => setState("loading")),
      on("timeupdate", () => a.readyState >= 1 && setPos(a.currentTime)),
      on("loadedmetadata", () => {
        setDur(Number.isFinite(a.duration) ? a.duration : 0);
        if (resumeRef.current > 0) a.currentTime = Math.min(resumeRef.current, Math.max(0, (a.duration || Infinity) - 1));
        resumeRef.current = 0;
      }),
      on("ended", () => {
        track("listen_complete", { mode: "deep" });
        // 처음 상태로(다시 누르면 처음부터 듣는 한 번으로 센다. 잠금 화면 자리도 내린다)
        setState("idle");
        setPos(0);
        a.currentTime = 0;
      }),
      on("error", () => {
        waitRef.current.stop();
        if (a.currentTime > 0) resumeRef.current = a.currentTime;
        setState("error");
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [pause]);

  const play = () => {
    const a = ref.current;
    if (!a) return;
    const src = withBase(`/api/report/deep-audio?d=${start}&e=${index}&voice=${player.voice}`);
    if (a.getAttribute("src") !== src || state === "error") a.src = src;
    if (state === "idle") track("listen_start", { mode: "deep" });
    // 오늘 듣기를 틀고 있었으면 멈춘다(소리가 겹치지 않게)
    if (player.status === "playing" || player.preparing || player.starting) player.pause();
    setState("loading");
    // 아직 열리지 않은 음성(처음 듣는 딥리서치는 서버가 만든다)이면 기다림 안내를 걸어 둔다(탭 안에서)
    if (a.readyState < 2) wait.start();
    a.play().catch((e: unknown) => {
      if (interrupted(e)) return;
      wait.stop();
      setState("error");
    });
  };
  const toggle = () => (state === "playing" || state === "loading" ? pause() : play());
  useEffect(() => {
    waitRef.current = wait;
    playRef.current = play;
  });

  // 잠금 화면·이어폰·안드로이드 알림 버튼
  const active = state === "playing" || state === "paused" || state === "loading";
  useEffect(() => {
    if (!active) return hideMedia("deep");
    showMedia(
      "deep",
      { title: "딥리서치", album: "맹고 일정", playing: state !== "paused", position: ref.current?.currentTime ?? 0, duration: dur, rate: 1, ...anchorArtwork(player.voice) },
      (action, seekTime) => {
        const a = ref.current;
        if (!a) return;
        if (action === "play") playRef.current();
        else if (action === "pause") pause();
        else if (action === "seekbackward") a.currentTime = Math.max(0, a.currentTime - 15);
        else if (action === "seekforward") a.currentTime = a.currentTime + 15;
        else if (action === "seekto" && seekTime !== undefined) a.currentTime = seekTime;
      },
    );
  }, [active, state, dur, player.voice, pause]);
  useEffect(() => () => hideMedia("deep"), []);

  const started = state !== "idle";
  const sub =
    state === "loading"
      ? "음성을 준비하고 있어요"
      : state === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : started && dur
          ? `${clock(pos)} / ${clock(dur)}`
          : "출근길에 귀로 들어요";

  return (
    <div className="rounded-[18px] bg-mango px-4 py-3.5 text-[#1F2340]">
      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 text-left" aria-label={state === "playing" ? "딥리서치 듣기 멈추기" : "딥리서치 듣기"}>
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1F2340] text-mango">
          {state === "playing" || state === "loading" ? <IconPause className="size-5" /> : <IconPlay className="size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-extrabold tracking-[-0.03em]">딥리서치 듣기</span>
          <span className="block text-[13px] font-semibold tabular-nums text-[#1F2340]/72" aria-live="polite">
            {sub}
          </span>
        </span>
      </button>
      {started && dur > 0 && (
        <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-[#1F2340]/15">
          <div className="h-full rounded-full bg-[#1F2340]" style={{ width: `${Math.min(100, (pos / dur) * 100)}%` }} />
        </div>
      )}
      <audio ref={ref} preload="none" />
    </div>
  );
}

/** Free: 딥리서치 듣기는 Premium(왕관과 함께 Premium 안내로) */
export function DeepListenLocked() {
  return (
    <Link href="/premium?from=deep_listen" className="flex items-center gap-3 border-y border-line py-3.5 no-underline">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-snow">
        <IconPlay className="size-5 text-faint" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[16px] font-extrabold tracking-[-0.03em]">
          <PremiumBadge />
          딥리서치 듣기
        </span>
        <span className="block text-[13px] font-semibold text-sub">Premium은 음성으로 출근길에 들어요</span>
      </span>
    </Link>
  );
}
