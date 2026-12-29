"use client";

import type { ReactNode } from "react";
import { useToday } from "@/components/providers/TodayProvider";
import { dayWord } from "@/lib/briefing-when";

/** 그린 날에만 맞는 칸('오늘 일정'·'오늘 예상'·'밤사이 미국 증시'). 켜 둔 채 날이 바뀌면 새것을 받기 전이라도 뺀다(2026-12-29) */
export function SameDay({ children }: { children: ReactNode }) {
  return useToday().passed ? null : children;
}

/** 서버가 그린 칸 안의 '오늘'·'어제'. 켜 둔 채 날이 바뀌면 같이 바뀐다 */
export function DayWord({ date }: { date: string }) {
  // passed를 읽어 날이 바뀔 때 다시 그린다
  void useToday().passed;
  return dayWord(date);
}
