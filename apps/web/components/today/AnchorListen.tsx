"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconMic, IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { withBase } from "@/lib/base-path";

// 앵커 브리핑(2026-12-05 사용자 '너가 얘기한 대로 진행해 봐', 이름 '앵커 브리핑'): 그 브리핑의 핵심을 경제 뉴스 앵커 원고로 정리해 Premium 목소리로 듣는다
// (lib/server/anchor.ts). 오늘 듣기 플레이어와 따로 <audio> 하나에 파일 하나만 튼다(딥리서치 듣기와 같은 방식: 잠금 화면에서도 이어진다).
// 누르는 순간 파일 주소를 걸고 play()를 불러 두면(iOS 자동 재생 정책), 미리 못 만든 브리핑은 서버가 만든 뒤 그대로 시작된다. 틀 때 오늘 듣기 플레이어는 멈춘다.
// 듣기 버튼엔 길이를 적지 않는다(2026-11-25 사용자 '재생 버튼에 시간 표시 금지'). 듣는 중에는 얇은 진행 줄만.
//
// 모양은 시안 B '첫 문장'(2026-12-05 사용자 '디자인 스킬 써서 개선, 문구도' → 시안 A·B·C 중 추천대로 B): 망고 상자를 없애고 흰 바탕에
//   마이크 + '앵커 브리핑' 작은 줄 → 망고 세로 줄과 앵커 원고 첫 문장(인사 다음 한 문장, 무엇을 듣게 되는지 바로 보인다) → 남색 재생 동그라미와 '이어서 듣기'.
//   원고가 아직 없으면(미리 만들기 전) 첫 문장 대신 그날 이슈 이름 한 줄('서울 아파트값부터 미국 11월 고용까지 앵커가 이어서 전해 드려요').
//   Free는 '앞부분 듣기'와 '끝까지는 Premium', 앞부분이 끝나면 '이어서 끝까지 들어 볼까요?' + '네, Premium으로 들을게요'(권유는 묻고 답하기)

type State = "idle" | "loading" | "playing" | "paused" | "error" | "done";

type Props = {
  date: string;
  slot: "am" | "pm";
  /** 원고 첫 문장(저장된 원고에서, lib/server/anchor.ts storedAnchorLead). 없으면 이슈 이름 한 줄 */
  lead: string | null;
  /** 그날 이슈 이름 앞 둘(첫 문장이 없을 때) */
  topics: string[];
};

/** 첫 문장이 없을 때의 한 줄 */
function topicLine(topics: string[]): string {
  const [a, b] = topics;
  if (a && b) return `${a}부터 ${b}까지 앵커가 이어서 전해 드려요`;
  if (a) return `${a} 소식을 앵커가 전해 드려요`;
  return "오늘 핵심을 앵커가 이어서 전해 드려요";
}

/** 앵커 브리핑 음성 하나(<audio>)의 상태. 끝나면 Premium은 처음으로 돌리고(paused), 미리 듣기는 done */
function useAnchorAudio(src: (voice: string) => string, endState: "paused" | "done") {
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
      on("pause", () => setState((s) => (s === "error" || s === "done" ? s : "paused"))),
      on("waiting", () => setState("loading")),
      on("timeupdate", () => setPos(a.currentTime)),
      on("loadedmetadata", () => setDur(Number.isFinite(a.duration) ? a.duration : 0)),
      on("ended", () => {
        setState(endState);
        setPos(0);
        a.currentTime = 0;
      }),
      on("error", () => setState("error")),
    ];
    return () => offs.forEach((off) => off());
  }, [endState]);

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
    if (!a.getAttribute("src") || state === "error") a.src = withBase(src(player.voice));
    if (player.status === "playing") player.pause();
    setState("loading");
    a.play().catch(() => setState("error"));
  };

  return { audioRef: ref, state, toggle, progress: dur > 0 ? Math.min(100, (pos / dur) * 100) : 0 };
}

/** 마이크 + '앵커 브리핑' 작은 줄과 망고 세로 줄 문장(첫 문장이면 굵게, 이슈 이름 한 줄이면 보조 글자) */
function AnchorText({ lead, topics }: { lead: string | null; topics: string[] }) {
  return (
    <>
      <span className="flex items-center gap-1.5 text-[13.5px] font-bold text-sub">
        <IconMic className="size-4 text-mango-deep [stroke-width:2.2]" />
        앵커 브리핑
      </span>
      <span className="mt-2 flex gap-3">
        <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-mango" />
        {lead ? (
          <span className="line-clamp-3 break-keep text-[17px] font-bold leading-[1.55] tracking-[-0.035em] text-ink text-pretty tabular-nums">{lead}</span>
        ) : (
          <span className="break-keep text-[15px] font-semibold leading-[1.55] text-sub text-pretty">{topicLine(topics)}</span>
        )}
      </span>
    </>
  );
}

/** 남색 재생 동그라미(망고 아이콘) */
function PlayDot({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#1F2340] text-mango">
      {on ? <IconPause className="size-[18px]" /> : <IconPlay className="ml-0.5 size-[18px]" />}
    </span>
  );
}

/** 듣는 중 얇은 진행 줄 */
function Progress({ value }: { value: number }) {
  return (
    <span aria-hidden="true" className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-line">
      <span className="block h-full rounded-full bg-ink" style={{ width: `${value}%` }} />
    </span>
  );
}

export function AnchorListen({ date, slot, lead, topics }: Props) {
  const { audioRef, state, toggle, progress } = useAnchorAudio((voice) => `/api/briefing/anchor-audio?d=${date}&slot=${slot}&voice=${voice}`, "paused");
  const on = state === "playing" || state === "loading";
  const started = state === "playing" || state === "paused";
  const label =
    state === "loading"
      ? "앵커 브리핑을 준비하고 있어요"
      : state === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : state === "playing"
          ? "앵커가 전하는 중"
          : lead
            ? "이어서 듣기"
            : "앵커 브리핑 듣기";

  return (
    <section aria-label="앵커 브리핑" className="mt-5 border-b border-line pb-5">
      <button type="button" onClick={toggle} className="block w-full text-left">
        <AnchorText lead={lead} topics={topics} />
        <span className="mt-3.5 flex items-center gap-2.5">
          <PlayDot on={on} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold tracking-[-0.03em] text-ink" aria-live="polite">
              {label}
            </span>
            {started && progress > 0 && <Progress value={progress} />}
          </span>
        </span>
      </button>
      <audio ref={audioRef} preload="none" />
    </section>
  );
}

/**
 * Free: 앵커 브리핑 미리 듣기(2026-12-05 '남은 것도 해'). 첫머리 20~30초(api/briefing/anchor-preview)를 Premium 목소리로 들려주고,
 * 다 들으면 '이어서 끝까지 들어 볼까요?' + '네, Premium으로 들을게요'. 따로 <audio> 하나(오늘 듣기 플레이어를 틀면 멈춘다)
 */
export function AnchorListenLocked({ date, slot, lead, topics }: Props) {
  const { audioRef, state, toggle, progress } = useAnchorAudio((voice) => `/api/briefing/anchor-preview?d=${date}&slot=${slot}&voice=${voice}`, "done");
  const on = state === "playing" || state === "loading";
  const label =
    state === "loading"
      ? "앞부분을 준비하고 있어요"
      : state === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : state === "playing"
          ? "앞부분 듣는 중"
          : state === "paused"
            ? "앞부분 이어서 듣기"
            : "앞부분 듣기";

  return (
    <section aria-label="앵커 브리핑" className="mt-5 border-b border-line pb-5">
      {state === "done" ? (
        <>
          <AnchorText lead={lead} topics={topics} />
          <p className="mt-3.5 text-[14px] font-bold text-sub">이어서 끝까지 들어 볼까요?</p>
          <Link href="/premium?from=anchor" className="btn btn-ink mt-2 min-h-10 px-4 text-[14px] no-underline">
            네, Premium으로 들을게요
          </Link>
        </>
      ) : (
        <button type="button" onClick={toggle} className="block w-full text-left">
          <AnchorText lead={lead} topics={topics} />
          <span className="mt-3.5 flex items-center gap-2.5">
            <PlayDot on={on} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-extrabold tracking-[-0.03em] text-ink" aria-live="polite">
                {label}
              </span>
              {(state === "playing" || state === "paused") && progress > 0 && <Progress value={progress} />}
            </span>
            {state === "idle" && (
              <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-sub">
                끝까지는 Premium
                <PremiumBadge />
              </span>
            )}
          </span>
        </button>
      )}
      <audio ref={audioRef} preload="none" />
    </section>
  );
}
