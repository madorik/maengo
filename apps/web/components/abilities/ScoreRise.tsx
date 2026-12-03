"use client";

import { useEffect, useRef, useState } from "react";
import { ABILITY, isAbilityId, riseOffsets } from "@maengo/core/abilities";
import { withBase } from "@/lib/base-path";
import { GAINS_EVENT, type GainShow } from "@/lib/gains";

/** 오른 점수 한 묶음이 올라오는 자리. place: 가운데(혼자) 또는 도장 밑 */
export function RiseItems({ gains, place = "center", delay = 0 }: { gains: GainShow["gains"]; place?: "center" | "stamp"; delay?: number }) {
  const shown = gains.filter((g) => isAbilityId(g.ability) && g.delta > 0);
  const xs = riseOffsets(shown.length);
  return (
    <>
      {shown.map((g, i) => (
        <span
          key={g.ability}
          className={`score-rise ${place === "stamp" ? "score-rise-stamp" : ""}`}
          style={{ "--x": `${xs[i]}px`, animationDelay: `${delay + i * 0.12}s` } as React.CSSProperties}
        >
          <span className="text-[12px] font-extrabold text-sub">{isAbilityId(g.ability) ? ABILITY[g.ability].label : ""}</span>
          <span className="text-[26px] font-black leading-[1.1] tracking-[-0.03em] text-ink">
            <span className="outcome-mark">+{g.delta}</span>
          </span>
        </span>
      ))}
    </>
  );
}

const CLAPS: { left: string; size: number; sx: number; r: number; delay: number }[] = [
  { left: "26%", size: 38, sx: -18, r: -14, delay: 0.05 },
  { left: "44%", size: 46, sx: 14, r: 12, delay: 0.25 },
  { left: "62%", size: 38, sx: -10, r: -8, delay: 0.45 },
  { left: "36%", size: 30, sx: 22, r: 16, delay: 0.7 },
  { left: "56%", size: 32, sx: -20, r: -12, delay: 0.9 },
];

/**
 * 화면 어디서든 오른 점수를 아래에서 화면 아래쪽 1/3 지점까지 올렸다가 지운다(2026-12-03, 전엔 가운데까지). 여러 개면 옆줄로 나눠 0.12초씩 거의 같이.
 * clap이면(결과를 맞혔을 때) 박수 이모지 다섯 개가 아래에서 위로 흔들리며 날아오른다(Microsoft Fluent Emoji, MIT, public/emoji).
 * 큰 플레이어(<dialog>)가 열려 있어도 보이게 팝오버(맨 위 층)로 띄운다. 누를 수 없고(pointer-events 없음) 화면을 막지 않는다
 */
export function ScoreRiseHost() {
  const [burst, setBurst] = useState<(GainShow & { id: number }) | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let n = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const detail = (e as CustomEvent<GainShow>).detail;
      if (!detail?.gains?.length) return;
      if (document.visibilityState !== "visible") return;
      setBurst({ ...detail, id: ++n });
      clearTimeout(t);
      t = setTimeout(() => setBurst(null), detail.clap ? 3000 : 2200);
    };
    window.addEventListener(GAINS_EVENT, on);
    return () => {
      window.removeEventListener(GAINS_EVENT, on);
      clearTimeout(t);
    };
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!burst || !el || typeof el.showPopover !== "function") return;
    el.setAttribute("popover", "manual");
    el.showPopover();
    return () => {
      if (el.matches(":popover-open")) el.hidePopover();
    };
  }, [burst]);
  if (!burst) return null;
  return (
    <div
      ref={ref}
      key={burst.id}
      role="status"
      aria-label={burst.gains.map((g) => `${isAbilityId(g.ability) ? ABILITY[g.ability].label : ""} ${g.delta}점 올랐어요`).join(", ")}
      className="pointer-events-none fixed inset-0 z-[85] m-0 h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0"
    >
      {burst.clap &&
        CLAPS.map((c) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={c.left + c.delay}
            src={withBase("/emoji/clapping-hands.png")}
            alt=""
            className="clap-fly"
            style={{ left: c.left, width: c.size, height: c.size, "--sx": `${c.sx}px`, "--r": `${c.r}deg`, animationDelay: `${c.delay}s` } as React.CSSProperties}
          />
        ))}
      <RiseItems gains={burst.gains} delay={burst.clap ? 0.5 : 0} />
    </div>
  );
}
