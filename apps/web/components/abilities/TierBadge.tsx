"use client";

import { useId } from "react";
import type { TierId } from "@maengo/core/abilities";

/**
 * 등급 아이콘(2026-12-02 사용자 '그린 맹고~골드 맹고', '테두리는 빼 봐, 맹고를 좀 더 귀엽게', 디자인 스킬로 다시, '좀 더 고도화, 골드는 더 금빛 나게').
 * 앱 아이콘 '소리 막대 망고'(components/MangoIcon.tsx)와 같은 식구: 둥근 소리 막대가 망고 모양을 이룬다.
 * 등급이 오를수록 막대가 차오르고(레벨 미터처럼, 3 → 4 → 5개) 망고가 익는다(초록 → 연두 → 망고 → 주황 → 금).
 * 막대 전체에 왼쪽 위 → 오른쪽 아래 한 줄기 그러데이션을 깔아 한 알처럼 둥글게, 리치·프라임은 아래가 붉게 익는다.
 * 골드는 금속처럼 밝은 금 → 짙은 금 → 반사광 → 짙은 금으로 막대를 가로질러 흐르고, 반짝임 가운데에 흰 빛, 잎은 셋(사용자 '골드는 잎파리도 3개로').
 * 잎은 그린·라이트·리치 하나, 프라임 둘, 골드 셋. 얼굴은 넣지 않는다(2026-11-25 사용자: 웃는 망고 캐릭터는 가벼워 보인다). 왕관은 앱에서 Premium 표시라 쓰지 않는다.
 * 그러데이션 id가 화면에 여러 번 겹치지 않게 useId를 쓴다(그래서 클라이언트 컴포넌트)
 */
type Look = { bars: readonly number[]; stops: readonly (readonly [number, string])[]; leaves: 1 | 2 | 3; sparkle: boolean };
const LOOK: Record<TierId, Look> = {
  green: {
    bars: [10, 15.5, 11],
    stops: [
      [0, "#A9DC8E"],
      [0.55, "#6DBB5C"],
      [1, "#4C9B43"],
    ],
    leaves: 1,
    sparkle: false,
  },
  light: {
    bars: [11, 18, 19.5, 12],
    stops: [
      [0, "#EAF08E"],
      [0.55, "#C9D94F"],
      [1, "#A4B833"],
    ],
    leaves: 1,
    sparkle: false,
  },
  rich: {
    bars: [11, 20, 25, 21, 12],
    stops: [
      [0, "#FFE08A"],
      [0.5, "#FFC23D"],
      [1, "#F59A1F"],
    ],
    leaves: 1,
    sparkle: false,
  },
  prime: {
    bars: [12, 21.5, 26.5, 22.5, 13],
    stops: [
      [0, "#FFC970"],
      [0.45, "#FF9F1C"],
      [1, "#E85A14"],
    ],
    leaves: 2,
    sparkle: false,
  },
  gold: {
    bars: [12, 21.5, 26.5, 22.5, 13],
    stops: [
      [0, "#FFF7C9"],
      [0.2, "#FFDA4F"],
      [0.44, "#E3A20A"],
      [0.6, "#FFE98F"],
      [0.8, "#D49508"],
      [1, "#A06C08"],
    ],
    leaves: 3,
    sparkle: true,
  },
};

const W = 3.8; // 막대 굵기(앱 아이콘처럼 사이가 굵기의 절반쯤)
const STEP = 5.7; // 막대 사이(굵기 포함)
const CY = 24; // 막대 가운데 높이(망고는 아래가 부푼다)
const SPARKLE = "M0-3l.85 2.15L3 0 .85.85 0 3-.85.85-3 0-.85-.85z";

export function TierBadge({ tier, className = "size-8" }: { tier: TierId; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const body = `tb-body-${id}`;
  const leaf = `tb-leaf-${id}`;
  const c = LOOK[tier];
  const n = c.bars.length;
  const x0 = 20 - ((n - 1) * STEP + W) / 2;
  const tallest = c.bars.indexOf(Math.max(...c.bars));
  const tx = x0 + tallest * STEP + W / 2;
  const ty = CY - c.bars[tallest]! / 2;
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id={body} gradientUnits="userSpaceOnUse" x1="9" y1="8" x2="31" y2="37">
          {c.stops.map(([o, color]) => (
            <stop key={o} offset={o} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={leaf} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#86D267" />
          <stop offset="1" stopColor="#3E8A34" />
        </linearGradient>
      </defs>
      {/* 잎: 가장 긴 막대 꼭대기에서 오른쪽 위로(가운데 잎맥). 그린~리치 하나, 프라임 둘, 골드 셋(사용자 '그린 맹고 잎파리도 1개로') */}
      <g>
        {c.leaves !== 1 && <path d={`M${tx - 0.4} ${ty - 0.6}c-.6-2.6-2.9-4-5.6-3.7.6 2.6 2.9 4 5.6 3.7z`} fill={`url(#${leaf})`} opacity="0.8" />}
        {/* 골드는 가운데에 곧게 선 잎 하나 더(잎 셋) */}
        {c.leaves === 3 && <path d={`M${tx} ${ty - 0.8}c-1-2.7-.5-5.3 1.3-7.1 1 2.7.5 5.3-1.3 7.1z`} fill={`url(#${leaf})`} opacity="0.92" />}
        <path d={`M${tx + 0.4} ${ty - 0.4}c1.1-3.8 4.9-5.8 9.2-5.1-1.1 3.8-4.9 5.8-9.2 5.1z`} fill={`url(#${leaf})`} />
        <path d={`M${tx + 1.4} ${ty - 1.1}c2-1.9 4.3-2.9 6.8-3.4`} stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.55" fill="none" strokeLinecap="round" />
      </g>
      {/* 소리 막대 망고: 한 줄기 그러데이션으로 한 알처럼 */}
      <g fill={`url(#${body})`}>
        {c.bars.map((h, i) => (
          <rect key={i} x={x0 + i * STEP} y={CY - h / 2} width={W} height={h} rx={W / 2} />
        ))}
      </g>
      {c.sparkle && (
        <g>
          <path d={SPARKLE} transform="translate(7 10) scale(1.15)" fill="#FFC81F" />
          <path d={SPARKLE} transform="translate(7 10) scale(0.45)" fill="#FFFFFF" />
          <path d={SPARKLE} transform="translate(33.8 32.6) scale(0.75)" fill="#FFC81F" />
          <path d={SPARKLE} transform="translate(33.8 32.6) scale(0.3)" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
}
