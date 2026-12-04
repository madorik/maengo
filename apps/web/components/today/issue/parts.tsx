"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { linePath } from "@maengo/core/issue";
import { Crown, IconBell } from "@/components/icons";
import { UnlockCrown } from "@/components/premium/UnlockCrown";
import { BELL_OFF, BELL_ON } from "@/components/report/ResultFollowButton";
import type { Dir, HeadRow } from "@/lib/issue-view";

// 이슈 분석 형식 21 화면 조각(2026-12-04 시안): 확인할 것 앞 체크 표시, 칸의 작은 선, 머리 근거 그래프.
// 시장 숫자 색은 오르면 빨강(rise)·내리면 파랑(fall)(사용자 2026-12-04). 박스·회색 면은 쓰지 않는다(사용자 '박스랑 회색 안좋아해').

/** 오름·내림 글자 색 */
export const DIR_TEXT: Record<Dir, string> = { up: "text-rise", down: "text-fall", flat: "text-ink" };
const DIR_STROKE: Record<Dir, string> = { up: "var(--color-rise)", down: "var(--color-fall)", flat: "var(--color-ink)" };

/**
 * 확인할 것 앞의 체크(2026-12-04 사용자 '체크해야 되는 거 있으면 체크 아이콘 넣어줘, 회색 카드 쓰지 말라고 했지'): 망고 동그라미 + 남색 체크.
 * 다크에서도 같은 색(망고 위 남색은 대비가 충분하다)
 */
export function CheckMark({ className = "size-[22px]" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`}>
      <circle cx="12" cy="12" r="11" fill="#FFC23D" />
      <path d="M7 12.5l3.3 3.3L17 9" fill="none" stroke="#1F2340" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 칸 이름 옆 작은 선(한 달 흐름). 값이 둘보다 적으면 그리지 않는다 */
export function Spark({ values, dir, label }: { values: number[]; dir: Dir; label: string }) {
  const p = linePath(values, 60, 22, 2.5);
  if (!p) return null;
  return (
    <svg role="img" aria-label={label} viewBox="0 0 60 22" className="h-4 w-10 shrink-0">
      <path d={p.d} fill="none" stroke={DIR_STROKE[dir]} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={p.end.x} cy={p.end.y} r="2.4" fill={DIR_STROKE[dir]} />
    </svg>
  );
}

const W = 350;
const ROW_H = 62;

/**
 * 머리 근거 그래프(머리 B, 2026-12-04 사용자 '제목 + 근거 그래프로 하자'): 줄마다 왼쪽 이름·오른쪽 값과 판단, 그 아래 꺾은선과 끝 점.
 * 0을 지나는 값이면 0 점선, 점이 적은 줄(소식 글 속 지난주·이번 주)은 처음과 끝을 글로 단다. 줄 사이는 얇은 선 하나
 */
export function HeadChart({ rows, className = "" }: { rows: HeadRow[]; className?: string }) {
  if (!rows.length) return null;
  const h = rows.length * ROW_H + (rows.length - 1) * 12;
  return (
    <svg role="img" aria-label={rows.map((r) => r.label).join(". ")} viewBox={`0 0 ${W} ${h}`} className={`block h-auto w-full ${className}`} preserveAspectRatio="xMidYMid meet">
      {rows.map((r, k) => {
        const top = k * (ROW_H + 12);
        const chartTop = top + 18;
        const chartH = r.first ? ROW_H - 34 : ROW_H - 22;
        const vals = r.zero ? [...r.values, 0] : r.values;
        const min = Math.min(...vals);
        const span = Math.max(...vals) - min || 1;
        const pad = 5;
        const xs = (i: number) => 6 + (i * (W - 30)) / Math.max(1, r.values.length - 1);
        const ys = (v: number) => chartTop + pad + (1 - (v - min) / span) * (chartH - pad * 2);
        const few = r.values.length <= 3;
        // 점이 적으면 오른쪽에 몰아 그린다(지난주 → 이번 주, 시안처럼 짧은 선)
        const x = few ? (i: number) => W - 30 - (r.values.length - 1 - i) * 74 : xs;
        const d = `M${r.values.map((v, i) => `${x(i).toFixed(1)} ${ys(v).toFixed(1)}`).join(" L")}`;
        const end = { x: x(r.values.length - 1), y: ys(r.values.at(-1)!) };
        const stroke = DIR_STROKE[r.dir];
        return (
          <g key={r.key}>
            {k > 0 && <line x1="0" y1={top - 6} x2={W} y2={top - 6} stroke="var(--color-line)" />}
            <text x="0" y={top + 11} fontSize="12" fontWeight="700" fill="var(--color-sub)">
              {r.name}
            </text>
            <text x={W} y={top + 11} fontSize="12.5" fontWeight="800" fill={stroke} textAnchor="end">
              {r.right}
            </text>
            {r.zero && (
              <>
                <line x1="4" y1={ys(0)} x2={W - 10} y2={ys(0)} stroke="var(--color-line-dark)" strokeDasharray="4 4" />
                <text x="4" y={ys(0) - 4} fontSize="10.5" fontWeight="700" fill="var(--color-faint)">
                  0
                </text>
              </>
            )}
            <path d={d} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            {few &&
              r.values.slice(0, -1).map((v, i) => <circle key={i} cx={x(i)} cy={ys(v)} r="4" fill="var(--color-paper)" stroke={stroke} strokeWidth="2" />)}
            <circle cx={end.x} cy={end.y} r="4.5" fill={stroke} />
            {r.first && (
              <text x={x(0) - 10} y={ys(r.values[0]!) + 4} fontSize="10.5" fontWeight="700" fill="var(--color-sub)" textAnchor="end">
                {r.first}
              </text>
            )}
            {r.last && (
              <text x={end.x - 10} y={Math.min(top + ROW_H + 4, end.y + 16)} fontSize="10.5" fontWeight="700" fill="var(--color-sub)" textAnchor="end">
                {r.last}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** 이슈 확인거리의 결과 알림 종(리포트 종과 같은 모양). Premium 혜택 보기 2단계에선 종 위 왕관이 열린다(at) */
export function WatchBell({ on, premium, onToggle, at }: { on: boolean; premium: boolean; onToggle: (on: boolean) => void; at?: number }) {
  if (!premium) {
    return (
      <Link href="/premium?from=watch_follow" aria-label="결과 알림(Premium)" title="결과 알림은 Premium이에요" className="flex size-11 shrink-0 items-center justify-center no-underline">
        <span className="relative">
          <IconBell className={BELL_OFF} />
          <Crown className="absolute -right-2 -top-1.5 size-3.5" />
        </span>
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="결과 알림"
      title={on ? "결과 알림 켜짐" : "결과 알림 꺼짐"}
      onClick={() => onToggle(!on)}
      data-watch-bell=""
      className="relative flex size-11 shrink-0 items-center justify-center"
      style={at === undefined ? undefined : ({ "--pu-d": `${at}ms` } as CSSProperties)}
    >
      <IconBell className={`${on ? BELL_ON : `${BELL_OFF} hover:text-ink`} ${at === undefined ? "" : "pu-ring-2"}`} />
      {at !== undefined && <UnlockCrown step={2} at={at} className="right-[7px] top-[6px]" />}
    </button>
  );
}
