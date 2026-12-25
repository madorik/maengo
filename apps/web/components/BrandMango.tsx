"use client";

import { useId } from "react";
import { MangoIcon } from "@/components/MangoIcon";
import { useProfileMaybe } from "@/components/providers/ProfileProvider";

/**
 * 앱 안의 맹고 자리(오늘 화면 준비 중, 데스크톱 로고, 알림 목록, 듣기 화면 등): Free는 원래 앱 아이콘, Premium은 금빛 맹고(2026-12-03 사용자 '프리미엄은 모든 아이콘 영역에 골드맹고를').
 * 앱 받기 안내·소개·로그인처럼 밖으로 보이는 자리는 MangoIcon 그대로 쓴다.
 * 2026-12-25 출석 도장·능력치·등급을 없애면서(사용자 '출석체크 능력치 같은 강점과 거리가 먼 건 제거해') 등급 맹고 아이콘도 없앴고, 금빛 맹고 그림만 여기 남겼다
 */
export function BrandMango({ className = "size-8", round = false }: { className?: string; round?: boolean }) {
  const premium = useProfileMaybe()?.plan === "plus";
  if (!premium) return <MangoIcon className={className} round={round} />;
  return (
    <span aria-hidden="true" className={`relative inline-grid shrink-0 place-items-center overflow-hidden bg-[#1B1F3B] ${round ? "rounded-full" : "rounded-[22.5%]"} ${className}`}>
      <GoldBars className="size-[86%]" />
    </span>
  );
}

const BARS = [12, 21.5, 26.5, 22.5, 13];
const STOPS: [number, string][] = [
  [0, "#FFF7C9"],
  [0.2, "#FFDA4F"],
  [0.44, "#E3A20A"],
  [0.6, "#FFE98F"],
  [0.8, "#D49508"],
  [1, "#A06C08"],
];
const W = 3.8; // 막대 굵기(앱 아이콘처럼 사이가 굵기의 절반쯤)
const STEP = 5.7; // 막대 사이(굵기 포함)
const CY = 24; // 막대 가운데 높이(망고는 아래가 부푼다)
const SPARKLE = "M0-3l.85 2.15L3 0 .85.85 0 3-.85.85-3 0-.85-.85z";

/** 금빛 소리 막대 맹고: 막대 다섯·잎 셋·반짝이 둘(components/premium/GoldMangoArt.tsx와 같은 수치). 그러데이션 id가 겹치지 않게 useId */
function GoldBars({ className }: { className: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const body = `gm-body-${id}`;
  const leaf = `gm-leaf-${id}`;
  const x0 = 20 - ((BARS.length - 1) * STEP + W) / 2;
  const tx = x0 + 2 * STEP + W / 2;
  const ty = CY - BARS[2]! / 2;
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id={body} gradientUnits="userSpaceOnUse" x1="9" y1="8" x2="31" y2="37">
          {STOPS.map(([o, color]) => (
            <stop key={o} offset={o} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={leaf} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#86D267" />
          <stop offset="1" stopColor="#3E8A34" />
        </linearGradient>
      </defs>
      <g>
        <path d={`M${tx - 0.4} ${ty - 0.6}c-.6-2.6-2.9-4-5.6-3.7.6 2.6 2.9 4 5.6 3.7z`} fill={`url(#${leaf})`} opacity="0.8" />
        <path d={`M${tx} ${ty - 0.8}c-1-2.7-.5-5.3 1.3-7.1 1 2.7.5 5.3-1.3 7.1z`} fill={`url(#${leaf})`} opacity="0.92" />
        <path d={`M${tx + 0.4} ${ty - 0.4}c1.1-3.8 4.9-5.8 9.2-5.1-1.1 3.8-4.9 5.8-9.2 5.1z`} fill={`url(#${leaf})`} />
        <path d={`M${tx + 1.4} ${ty - 1.1}c2-1.9 4.3-2.9 6.8-3.4`} stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.55" fill="none" strokeLinecap="round" />
      </g>
      <g fill={`url(#${body})`}>
        {BARS.map((h, i) => (
          <rect key={i} x={x0 + i * STEP} y={CY - h / 2} width={W} height={h} rx={W / 2} />
        ))}
      </g>
      <g>
        <path d={SPARKLE} transform="translate(7 10) scale(1.15)" fill="#FFC81F" />
        <path d={SPARKLE} transform="translate(7 10) scale(0.45)" fill="#FFFFFF" />
        <path d={SPARKLE} transform="translate(33.8 32.6) scale(0.75)" fill="#FFC81F" />
        <path d={SPARKLE} transform="translate(33.8 32.6) scale(0.3)" fill="#FFFFFF" />
      </g>
    </svg>
  );
}
