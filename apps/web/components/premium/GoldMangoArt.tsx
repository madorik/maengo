"use client";

import { useId, type CSSProperties } from "react";
import type { TierId } from "@maengo/core/abilities";
import { TierBadge } from "@/components/abilities/TierBadge";
import { MangoIcon } from "@/components/MangoIcon";

// Premium이 되는 순간 맹고가 금빛으로 바뀌는 그림(고마워요 화면 PremiumWelcome·플레이어 PlayerMango).
// 금빛 맹고는 등급 아이콘 골드(components/abilities/TierBadge.tsx LOOK.gold)와 같은 막대·잎·반짝이를 남색 동그라미(TierMango round)에 그리되,
// 막대·잎·반짝이를 하나씩 움직일 수 있게 따로 그린다. 등급 이름은 붙이지 않는다(2026-12-03 사용자: 골드 맹고가 된 게 아니라 Premium인 것).

/** TierBadge 골드와 같은 수치(막대 굵기 3.8, 간격 5.7, 가운데 높이 24) */
const BARS: [number, number, number][] = [
  [6.7, 18, 12],
  [12.4, 13.25, 21.5],
  [18.1, 10.75, 26.5],
  [23.8, 12.75, 22.5],
  [29.5, 17.5, 13],
];
const GOLD_STOPS: [number, string][] = [
  [0, "#FFF7C9"],
  [0.2, "#FFDA4F"],
  [0.44, "#E3A20A"],
  [0.6, "#FFE98F"],
  [0.8, "#D49508"],
  [1, "#A06C08"],
];
const SPARKLE = "M0-3l.85 2.15L3 0 .85.85 0 3-.85.85-3 0-.85-.85z";

/**
 * 금빛 맹고. at(초): 막대가 차례로 자라기 시작하는 때. bar·leaf·spk는 움직임 클래스(없으면 가만히)
 */
export function GoldMangoSvg({
  className = "",
  style,
  at = 0,
  bar = "",
  leaf = "",
  spk = "",
  label,
}: {
  className?: string;
  style?: CSSProperties;
  at?: number;
  bar?: string;
  leaf?: string;
  spk?: string;
  label?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const d = (s: number) => ({ animationDelay: `${(at + s).toFixed(2)}s` }) as CSSProperties;
  return (
    <svg viewBox="0 0 40 40" className={className} style={style} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <defs>
        <linearGradient id={`gb-${id}`} gradientUnits="userSpaceOnUse" x1="9" y1="8" x2="31" y2="37">
          {GOLD_STOPS.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={`gl-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#86D267" />
          <stop offset="1" stopColor="#3E8A34" />
        </linearGradient>
        <linearGradient id={`gr-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE98F" />
          <stop offset="0.5" stopColor="#E3A20A" />
          <stop offset="1" stopColor="#FFD94F" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="19.5" fill="#1B1F3B" stroke={`url(#gr-${id})`} strokeWidth="1" />
      <g transform="translate(20 20) scale(0.86) translate(-20 -20)">
        {/* 잎 셋: 가장 긴 막대 꼭대기에서(왼쪽·가운데·오른쪽 차례로 돋는다) */}
        <path className={leaf} d="M19.6 10.15c-.6-2.6-2.9-4-5.6-3.7.6 2.6 2.9 4 5.6 3.7z" fill={`url(#gl-${id})`} opacity="0.8" style={{ transformOrigin: "100% 100%", ...d(0.35) }} />
        <path className={leaf} d="M20 9.95c-1-2.7-.5-5.3 1.3-7.1 1 2.7.5 5.3-1.3 7.1z" fill={`url(#gl-${id})`} opacity="0.92" style={{ transformOrigin: "30% 100%", ...d(0.48) }} />
        <path className={leaf} d="M20.4 10.35c1.1-3.8 4.9-5.8 9.2-5.1-1.1 3.8-4.9 5.8-9.2 5.1z" fill={`url(#gl-${id})`} style={{ transformOrigin: "0% 100%", ...d(0.22) }} />
        <path d="M21.4 9.65c2-1.9 4.3-2.9 6.8-3.4" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.55" fill="none" strokeLinecap="round" />
        <g fill={`url(#gb-${id})`}>
          {BARS.map(([x, y, h], i) => (
            <rect key={x} className={bar} x={x} y={y} width="3.8" height={h} rx="1.9" style={d(i * 0.06)} />
          ))}
        </g>
        <g transform="translate(7 10) scale(1.15)">
          <path className={spk} d={SPARKLE} fill="#FFC81F" style={d(0.5)} />
        </g>
        <g transform="translate(7 10) scale(0.45)">
          <path className={spk} d={SPARKLE} fill="#FFFFFF" style={d(0.55)} />
        </g>
        <g transform="translate(33.8 32.6) scale(0.75)">
          <path className={spk} d={SPARKLE} fill="#FFC81F" style={d(0.65)} />
        </g>
        <g transform="translate(33.8 32.6) scale(0.3)">
          <path className={spk} d={SPARKLE} fill="#FFFFFF" style={d(0.7)} />
        </g>
      </g>
    </svg>
  );
}

/** 바뀌기 전 맹고: 내 등급 맹고(남색 동그라미), 등급을 모르면 원래 앱 아이콘 */
export function FromMango({ tier, className = "" }: { tier: TierId | null; className?: string }) {
  if (!tier) return <MangoIcon round className={className} />;
  return (
    <span aria-hidden="true" className={`inline-grid place-items-center overflow-hidden rounded-full bg-[#1B1F3B] ${className}`}>
      <TierBadge tier={tier} className="size-[86%]" />
    </span>
  );
}
