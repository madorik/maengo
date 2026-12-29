"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useToday } from "@/components/providers/TodayProvider";
import { briefingOpened, noteBriefingOpened, settleArrival, subscribeBriefingOpened } from "@/lib/briefing-open";
import { briefingKey, briefingName, whenState } from "@/lib/briefing-when";
import { whenVisible } from "@/lib/when-visible";

/** 그 시각이 지났는지. 지나는 순간과 앱을 다시 열 때 다시 본다 */
function useDue(at: number | null): boolean {
  const subscribe = useCallback(
    (fn: () => void) => {
      const wait = at === null ? -1 : at - Date.now();
      const t = wait > 0 ? setTimeout(fn, wait + 50) : undefined;
      document.addEventListener("visibilitychange", fn);
      return () => {
        clearTimeout(t);
        document.removeEventListener("visibilitychange", fn);
      };
    },
    [at],
  );
  return useSyncExternalStore(
    subscribe,
    () => at !== null && Date.now() >= at,
    () => false,
  );
}

/**
 * 오늘 화면 머리 첫 줄(2026-12-29 1안): 왼쪽 '오늘 출근길'·'어제 퇴근길', 오른쪽 '새로 도착' → (다시 열면) ✓ '오전 7:10 도착',
 * 어제 것이면 '새 브리핑은 오전 7:10'. 규칙은 lib/briefing-when.ts, 처음 여는지는 lib/briefing-open.ts.
 * 새것이 있는지 묻고 받는 일은 components/providers/useFreshness.ts.
 * 오른쪽은 이 기기에서만 알 수 있어 서버가 그린 첫 그림에는 비어 있다
 */
export function BriefingWhen({ tone, className = "" }: { /** navy 남색 머리·사진 위, paper 흰 머리(어제 것) */ tone: "navy" | "paper"; className?: string }) {
  const { data, old, nextAt, refreshing, failed, checks } = useToday();
  const slot = data.slot ?? "am";
  const key = briefingKey(data);
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const due = useDue(nextAt);
  const opened = useSyncExternalStore(
    subscribeBriefingOpened,
    () => briefingOpened(key),
    () => null,
  );
  useEffect(() => {
    // 어제 것은 새로 연 것으로 적지 않는다(오늘 것이 오면 그때 새것). 뒤에서 그려졌으면 화면에 보일 때 적는다
    if (old) return void settleArrival(true);
    let stop: (() => void) | undefined;
    whenVisible(() => {
      noteBriefingOpened(key);
      stop = settleArrival();
    });
    return () => stop?.();
  }, [key, old]);

  const s = ready ? whenState({ slot, nextAt, due, busy: refreshing, opened, failed, joinedAt: data.signupGift?.at ?? null }) : null;
  const navy = tone === "navy";
  return (
    <div className={`flex min-h-[26px] items-center justify-between gap-3 ${className}`}>
      <p className="min-w-0 truncate text-[19px] font-black tracking-[-0.04em]">{briefingName(data.date, slot)}</p>
      {s && (
        <p
          key={s.checked ? `${s.kind}:${checks}` : s.kind}
          data-when={s.kind}
          className={`when-in inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[14.5px] tracking-[-0.02em] tabular-nums ${
            s.kind === "new" ? "font-extrabold text-mango" : `font-semibold ${navy ? "text-white/85" : "text-sub"}`
          }`}
        >
          {s.kind === "busy" && <Bars />}
          {s.checked && (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[17px] fill-none stroke-mango [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:3]">
              <path className="when-check" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
          {s.text}
        </p>
      )}
    </div>
  );
}

/** 로딩 화면(솟는 막대)과 같은 모양의 작은 막대 셋: 지금 받는 중 */
function Bars() {
  return (
    <span aria-hidden="true" className="when-bars flex h-3.5 items-end gap-[3px]">
      <i className="h-2" />
      <i className="h-[11px]" />
      <i className="h-3.5" />
    </span>
  );
}
