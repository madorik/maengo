"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { withBase } from "@/lib/base-path";

// 딥리서치 듣기(2026-12-01 사용자: 결제할 이유 2번 '딥리서치를 귀로', 출근길 3분). 오늘 듣기 플레이어와 따로 <audio> 하나에 파일 하나만 튼다
// (파일을 바꿔 끼우지 않아 잠금 화면에서도 이어진다). 누르는 순간 파일 주소를 걸고 play()를 불러 두면(iOS 자동 재생 정책), 처음 듣는 딥리서치는
// 서버가 음성을 만든 뒤 그대로 재생이 시작된다. 틀 때 오늘 듣기 플레이어는 멈춘다. 음성은 api/report/deep-audio(Premium).

type State = "idle" | "loading" | "playing" | "paused" | "error";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

// 듣기 버튼엔 길이(약 2분)를 적지 않는다(2026-11-25 사용자 원칙 '재생 버튼에 시간 표시 금지', 12-01 소개 화면 캡처 때 고침). 재생 중에는 지난 시간/전체를 보인다
export function DeepListen({ start, index }: { start: string; index: number }) {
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

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (state === "playing" || state === "loading") {
      a.pause();
      return;
    }
    if (!a.getAttribute("src") || state === "error") {
      a.src = withBase(`/api/report/deep-audio?d=${start}&e=${index}&voice=${player.voice}`);
    }
    // 오늘 듣기를 틀고 있었으면 멈춘다(소리가 겹치지 않게)
    if (player.status === "playing") player.pause();
    setState("loading");
    a.play().catch(() => setState("error"));
  };

  const started = state !== "idle";
  const sub =
    state === "loading"
      ? "음성을 준비하고 있어요. 처음 한 번은 20초쯤 걸려요"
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
    <Link href="/premium" className="flex items-center gap-3 rounded-[18px] bg-snow px-4 py-3.5 no-underline">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-paper">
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
