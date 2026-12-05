"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { withBase } from "@/lib/base-path";

// 앵커 브리핑(2026-12-05 사용자 '너가 얘기한 대로 진행해 봐', 이름 '앵커 브리핑'): 그 브리핑의 핵심을 경제 뉴스 앵커 원고로 정리해 Premium 목소리로 듣는다
// (lib/server/anchor.ts). 오늘 듣기 플레이어와 따로 <audio> 하나에 파일 하나만 튼다(딥리서치 듣기와 같은 방식: 잠금 화면에서도 이어진다).
// 누르는 순간 파일 주소를 걸고 play()를 불러 두면(iOS 자동 재생 정책), 미리 못 만든 브리핑은 서버가 만든 뒤 그대로 시작된다. 틀 때 오늘 듣기 플레이어는 멈춘다.
// 듣기 버튼엔 길이를 적지 않는다(2026-11-25 사용자 '재생 버튼에 시간 표시 금지'). 재생 중에는 지난 시간/전체를 보인다

type State = "idle" | "loading" | "playing" | "paused" | "error";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export function AnchorListen({ date, slot }: { date: string; slot: "am" | "pm" }) {
  const ref = useRef<HTMLAudioElement>(null);
  const player = usePlayer();
  const [state, setState] = useState<State>("idle");
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const on = (type: string, fn: () => void) => {
      a.addEventListener(type, fn);
      return () => a.removeEventListener(type, fn);
    };
    const offs = [
      on("playing", () => setState("playing")),
      on("pause", () => setState((s) => (s === "error" ? s : "paused"))),
      on("waiting", () => setState("loading")),
      on("timeupdate", () => setPos(a.currentTime)),
      on("loadedmetadata", () => setDur(Number.isFinite(a.duration) ? a.duration : 0)),
      on("ended", () => {
        setState("paused");
        setPos(0);
        a.currentTime = 0;
      }),
      on("error", () => setState("error")),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // 오늘 듣기 플레이어를 틀면 앵커 브리핑은 멈춘다(소리가 겹치지 않게)
  useEffect(() => {
    if (player.status === "playing") ref.current?.pause();
  }, [player.status]);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (state === "playing" || state === "loading") {
      a.pause();
      return;
    }
    if (!a.getAttribute("src") || state === "error") {
      a.src = withBase(`/api/briefing/anchor-audio?d=${date}&slot=${slot}&voice=${player.voice}`);
    }
    if (player.status === "playing") player.pause();
    setState("loading");
    a.play().catch(() => setState("error"));
  };

  const started = state !== "idle";
  const sub =
    state === "loading"
      ? "앵커 브리핑을 준비하고 있어요"
      : state === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : started && dur
          ? `${clock(pos)} / ${clock(dur)}`
          : "오늘 핵심만 앵커가 이어서 정리해요";

  return (
    <div className="mt-4 rounded-[18px] bg-mango px-4 py-3.5 text-[#1F2340]">
      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 text-left" aria-label={state === "playing" ? "앵커 브리핑 멈추기" : "앵커 브리핑 듣기"}>
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1F2340] text-mango">
          {state === "playing" || state === "loading" ? <IconPause className="size-5" /> : <IconPlay className="ml-0.5 size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-extrabold tracking-[-0.03em]">앵커 브리핑</span>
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

/**
 * Free: 앵커 브리핑 미리 듣기(2026-12-05 '남은 것도 해'). 첫머리 20~30초(api/briefing/anchor-preview)를 Premium 목소리로 들려주고,
 * 다 들으면 'Premium으로 끝까지 듣기'. 따로 <audio> 하나(오늘 듣기 플레이어를 틀면 멈춘다)
 */
export function AnchorListenLocked({ date, slot }: { date: string; slot: "am" | "pm" }) {
  const ref = useRef<HTMLAudioElement>(null);
  const player = usePlayer();
  const [state, setState] = useState<State | "done">("idle");
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const on = (type: string, fn: () => void) => {
      a.addEventListener(type, fn);
      return () => a.removeEventListener(type, fn);
    };
    const offs = [
      on("playing", () => setState("playing")),
      on("pause", () => setState((s) => (s === "error" || s === "done" ? s : "paused"))),
      on("waiting", () => setState("loading")),
      on("ended", () => setState("done")),
      on("error", () => setState("error")),
    ];
    return () => offs.forEach((off) => off());
  }, []);
  useEffect(() => {
    if (player.status === "playing") ref.current?.pause();
  }, [player.status]);
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (state === "playing" || state === "loading") {
      a.pause();
      return;
    }
    if (!a.getAttribute("src") || state === "error") a.src = withBase(`/api/briefing/anchor-preview?d=${date}&slot=${slot}&voice=${player.voice}`);
    if (state === "done") a.currentTime = 0;
    if (player.status === "playing") player.pause();
    setState("loading");
    a.play().catch(() => setState("error"));
  };
  const sub =
    state === "loading"
      ? "앞부분을 준비하고 있어요"
      : state === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : state === "done"
          ? "끝까지 들으려면 Premium으로"
          : state === "playing" || state === "paused"
            ? "앞부분 미리 듣는 중"
            : "오늘 핵심을 앵커 목소리로, 앞부분 미리 듣기";
  return (
    <div className="mt-4 rounded-[18px] bg-mango px-4 py-3.5 text-[#1F2340]">
      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 text-left" aria-label={state === "playing" ? "앵커 브리핑 미리 듣기 멈추기" : "앵커 브리핑 미리 듣기"}>
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#1F2340] text-mango">
          {state === "playing" || state === "loading" ? <IconPause className="size-5" /> : <IconPlay className="ml-0.5 size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[16px] font-extrabold tracking-[-0.03em]">
            앵커 브리핑
            <PremiumBadge />
          </span>
          <span className="block text-[13px] font-semibold text-[#1F2340]/72" aria-live="polite">
            {sub}
          </span>
        </span>
      </button>
      {state === "done" && (
        <Link href="/premium" className="btn btn-ink mt-3 min-h-12 w-full text-[15px] no-underline">
          Premium으로 끝까지 듣기
        </Link>
      )}
      <audio ref={ref} preload="none" />
    </div>
  );
}
