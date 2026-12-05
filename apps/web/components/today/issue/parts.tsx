"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { Crown, IconBell } from "@/components/icons";
import { UnlockCrown } from "@/components/premium/UnlockCrown";
import { BELL_OFF, BELL_ON } from "@/components/report/ResultFollowButton";
import { signGlyph, spokenSign } from "@/components/ui/Signed";
import { DIR_STROKE, type HeadRow } from "@/lib/issue-view";

// 이슈 분석 형식 21 화면 조각(2026-12-04 시안): 확인할 것 앞 체크 표시, 칸의 작은 선, 머리 근거 그래프.
// 시장 숫자 색은 오르면 빨강(rise)·내리면 파랑(fall)(사용자 2026-12-04). 박스·회색 면은 쓰지 않는다(사용자 '박스랑 회색 안좋아해').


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

const W = 350;
const ROW_H = 62;
/** 점이 적은 줄(소식 글 속 값)은 날짜·값 글자를 선 아래 줄에 따로 단다 */
const FEW_H = 92;
const GAP = 12;

/**
 * 머리 근거 그래프(머리 B, 2026-12-04 사용자 '제목 + 근거 그래프로 하자'): 줄마다 왼쪽 이름·오른쪽 값과 판단, 그 아래 꺾은선과 끝 점.
 * 0을 지나는 값이면 0 점선, 점이 적은 줄(소식 글 속 지난주·이번 주)은 처음과 끝을 글로 단다. 줄 사이는 얇은 선 하나.
 * 2026-12-05 사용자 '차트 위치도 이상해': 점이 적은 줄을 오른쪽에 몰아 그리고 끝 날짜를 끝 점 밑에 달았더니
 * 오르는 선이 날짜 글자를 그었고, 처음 값 글자는 선 왼쪽에 떠 있었다 → 점을 폭 가득 펼치고, 처음(왼쪽 끝)·끝(오른쪽 끝) 글자는 선 아래 줄에
 */
export function HeadChart({ rows, className = "" }: { rows: HeadRow[]; className?: string }) {
  if (!rows.length) return null;
  const heights = rows.map((r) => (r.values.length <= 3 ? FEW_H : ROW_H));
  const tops = heights.map((_, k) => heights.slice(0, k).reduce((a, b) => a + b + GAP, 0));
  const h = tops.at(-1)! + heights.at(-1)!;
  return (
    <svg role="img" aria-label={spokenSign(rows.map((r) => r.label).join(". "))} viewBox={`0 0 ${W} ${h}`} className={`block h-auto w-full ${className}`} preserveAspectRatio="xMidYMid meet">
      {rows.map((r, k) => {
        const top = tops[k]!;
        const few = r.values.length <= 3;
        const chartTop = top + (few ? 22 : 18);
        // 점이 적은 줄은 선 아래 20px을 글자 줄로 비운다
        const chartH = few ? FEW_H - 22 - 22 : ROW_H - 22;
        const vals = r.zero ? [...r.values, 0] : r.values;
        const min = Math.min(...vals);
        const span = Math.max(...vals) - min || 1;
        const pad = 5;
        const n = Math.max(1, r.values.length - 1);
        const x = few ? (i: number) => 8 + (i * (W - 16)) / n : (i: number) => 6 + (i * (W - 30)) / n;
        const ys = (v: number) => chartTop + pad + (1 - (v - min) / span) * (chartH - pad * 2);
        const d = `M${r.values.map((v, i) => `${x(i).toFixed(1)} ${ys(v).toFixed(1)}`).join(" L")}`;
        const end = { x: x(r.values.length - 1), y: ys(r.values.at(-1)!) };
        const stroke = DIR_STROKE[r.dir];
        const labelY = top + FEW_H - 3;
        return (
          <g key={r.key}>
            {k > 0 && <line x1="0" y1={top - GAP / 2} x2={W} y2={top - GAP / 2} stroke="var(--color-line)" />}
            <text x="0" y={top + 11} fontSize="13" fontWeight="700" fill="var(--color-sub)">
              {r.name}
            </text>
            <text x={W} y={top + 11} fontSize="12.5" fontWeight="800" fill={stroke} textAnchor="end">
              {signGlyph(r.right)}
            </text>
            {r.zero && (
              <>
                <line x1="4" y1={ys(0)} x2={W - 10} y2={ys(0)} stroke="var(--color-line-dark)" strokeDasharray="4 4" />
                <text x="4" y={ys(0) - 4} fontSize="13" fontWeight="700" fill="var(--color-sub)">
                  0
                </text>
              </>
            )}
            <path d={d} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            {few &&
              r.values.slice(0, -1).map((v, i) => <circle key={i} cx={x(i)} cy={ys(v)} r="4" fill="var(--color-paper)" stroke={stroke} strokeWidth="2" />)}
            <circle cx={end.x} cy={end.y} r="4.5" fill={stroke} />
            {few && r.first && (
              <text x="0" y={labelY} fontSize="13" fontWeight="700" fill="var(--color-sub)">
                {signGlyph(r.first)}
              </text>
            )}
            {few && r.last && (
              <text x={W} y={labelY} fontSize="13" fontWeight="700" fill="var(--color-sub)" textAnchor="end">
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
