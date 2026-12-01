"use client";

import { useEffect, useState } from "react";

// 핫부스터 남은 시간(2026-12-01 사용자 '지금 3시간 안에 결제하면 50% 할인! … 타이머도 보여 줘'). 1초마다 다시 센다

/** 남은 시간 'HH:MM:SS'. 끝났으면 null(처음 그릴 때는 서버 그림과 같게 아직 모르는 값 '' ) */
export function useCountdown(expiresAt: string | null | undefined): string | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [expiresAt]);
  if (!expiresAt) return null;
  if (now === null) return "";
  const left = Math.floor((Date.parse(expiresAt) - now) / 1000);
  if (left <= 0) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
}
