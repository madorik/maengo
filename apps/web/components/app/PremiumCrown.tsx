"use client";

import { useId } from "react";

/**
 * Premium 왕관(2026-12-03 사용자 시안 ③ '금테 + 작은 왕관 배지', 같은 날 '모든 프리미엄 왕관 아이콘 다 교체해'):
 * 남색 동그라미 안에 금빛 왕관. 금빛은 'Premium' 글자·골드 맹고와 같은 그러데이션이고, 남색 바탕(Premium 화면 위쪽)·다크 모드에서도
 * 동그라미가 보이게 가장자리에 얇은 금테를 둘렀다. 그러데이션 id가 겹치지 않게 useId(그래서 클라이언트 컴포넌트)
 */
export function PremiumCrown({ className = "size-4" }: { className?: string }) {
  const id = `pc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE98F" />
          <stop offset="0.38" stopColor="#FFD94F" />
          <stop offset="0.7" stopColor="#E3A20A" />
          <stop offset="1" stopColor="#C98A06" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="11.3" fill="#1F2340" stroke={`url(#${id})`} strokeWidth="1.4" />
      <g transform="translate(12 12.3) scale(0.6) translate(-12 -12.9)">
        <path d="M3.5 8l4.5 4 4-7 4 7 4.5-4-1.8 10.5H5.3z" fill={`url(#${id})`} />
        <path d="M5.6 20.4h12.8" stroke="#FFD94F" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}
