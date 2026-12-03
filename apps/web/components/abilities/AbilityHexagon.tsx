"use client";

import { useRef, useState } from "react";
import { ABILITY, HEX_ORDER, shownScore, type AbilityId, type AbilityScores } from "@maengo/core/abilities";

const CX = 171;
const CY = 146;
const R = 92;

const point = (i: number, v: number) => {
  const a = ((-90 + i * 60) * Math.PI) / 180;
  const r = (R * v) / 100;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
};
const xy = (p: readonly [number, number]) => p.map((n) => n.toFixed(2)).join(",");
const points = (s: AbilityScores) => HEX_ORDER.map((id, i) => xy(point(i, s[id]))).join(" ");
const ring = (v: number) => HEX_ORDER.map((_, i) => xy(point(i, v))).join(" ");

/** 이름 자리: 위·아래는 가운데, 오른쪽은 꼭짓점 오른쪽에 붙여 왼쪽 맞춤, 왼쪽은 꼭짓점 왼쪽에 붙여 오른쪽 맞춤 */
const LABEL = HEX_ORDER.map((_, i) => {
  const [x, y] = point(i, 100);
  if (i === 0) return { x, y: y - 14, anchor: "middle" as const };
  if (i === 3) return { x, y: y + 25, anchor: "middle" as const };
  if (i === 1 || i === 2) return { x: x + 12, y: y + 5, anchor: "start" as const };
  return { x: x - 12, y: y + 5, anchor: "end" as const };
});

/** 능력마다 누르는 자리: 가운데에서 그 꼭짓점 쪽 부채꼴(이름까지 덮는다) */
const wedge = (i: number) => {
  const half = (k: number) => {
    const a = ((-90 + k * 60) * Math.PI) / 180;
    return [CX + 150 * Math.cos(a), CY + 150 * Math.sin(a)] as const;
  };
  return [xy([CX, CY]), xy(half(i - 0.5)), xy(half(i)), xy(half(i + 0.5))].join(" ");
};

/**
 * 능력치 육각형(2026-12-03 사용자 시안 ① 기본 깔끔형: 칸은 옅은 선 세 겹, 망고 면은 옅게, 꼭짓점은 흰 점, 지난주는 회색 점선,
 * 옆 이름은 꼭짓점 옆에 붙여 가지런히). 평소엔 능력 이름만, 마우스를 올리거나(데스크톱) 누르면(휴대폰)·키보드로 고르면
 * 그 능력의 축과 점이 진해지고 이름 옆에만 점수와 이번 주 바뀐 점수가 뜬다(같은 날 '수치는 hover해야 보이게'). 다른 이름은 흐려진다.
 * goal은 다음 등급의 점수 선. 화면 읽기에는 label(모든 능력과 점수)을 그대로 준다
 */
export function AbilityHexagon({
  scores,
  last,
  label,
  goal,
  deltas,
}: {
  scores: AbilityScores;
  last: AbilityScores | null;
  label: string;
  goal?: number;
  /** 이번 주 바뀐 점수(고른 능력의 이름 옆에) */
  deltas?: Partial<Record<AbilityId, number>>;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const pointer = useRef<string>("mouse");

  return (
    <svg
      // 옆 능력을 고르면 이름 옆에 점수가 붙어 길어지므로 양옆에 여유(2026-12-03)
      viewBox="-30 0 402 284"
      className="block h-auto w-full max-w-[390px] touch-manipulation select-none"
      role="img"
      aria-label={label}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setSel(null);
      }}
    >
      {/* 칸: 바깥 면 하나와 옅은 선 두 겹, 축은 더 옅게 */}
      <polygon points={ring(100)} className="fill-snow stroke-line" strokeWidth="1" />
      {[66.7, 33.3].map((v) => (
        <polygon key={v} points={ring(v)} fill="none" className="stroke-line" strokeWidth="1" />
      ))}
      {HEX_ORDER.map((ab, i) => {
        const [x, y] = point(i, 100);
        const on = sel === i;
        return <line key={ab} x1={CX} y1={CY} x2={x} y2={y} className={on ? "stroke-mango-dark" : "stroke-line"} strokeOpacity={on ? 1 : 0.6} strokeWidth={on ? 1.6 : 1} />;
      })}
      {goal !== undefined && <polygon points={ring(goal)} fill="none" className="stroke-mango-deep" strokeWidth="1.3" strokeDasharray="1.5 3.5" strokeLinecap="round" />}
      {last && <polygon points={points(last)} fill="none" className="stroke-faint" strokeWidth="1.3" strokeDasharray="3 3" />}
      <polygon points={points(scores)} className="fill-mango stroke-mango-dark" fillOpacity="0.32" strokeWidth="2" strokeLinejoin="round" />
      {HEX_ORDER.map((ab, i) => {
        const [x, y] = point(i, scores[ab]);
        const on = sel === i;
        return on ? (
          <circle key={ab} cx={x} cy={y} r="6" className="fill-mango-dark stroke-paper" strokeWidth="2.5" />
        ) : (
          <circle key={ab} cx={x} cy={y} r="3.6" className="fill-paper stroke-mango-dark" strokeWidth="2" />
        );
      })}

      {/* 평소엔 이름만. 고른 능력만 이름 옆에 점수와 이번 주 바뀐 점수, 나머지는 흐리게 */}
      {HEX_ORDER.map((ab, i) => {
        const on = sel === i;
        const { x, y, anchor } = LABEL[i]!;
        const delta = deltas?.[ab] ?? 0;
        return (
          <text
            key={ab}
            x={x.toFixed(1)}
            y={y.toFixed(1)}
            textAnchor={anchor}
            fontSize="13.5"
            fontWeight={on ? 800 : 700}
            className="fill-ink transition-opacity duration-150"
            fillOpacity={sel === null ? 0.82 : on ? 1 : 0.35}
          >
            {ABILITY[ab].label}
            {on && (
              <>
                <tspan dx="5" fontSize="16" fontWeight="900" className="hex-readout fill-mango-deep" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {shownScore(scores[ab])}
                </tspan>
                {delta !== 0 && (
                  <tspan dx="3" fontSize="11" fontWeight="800" className={delta > 0 ? "fill-mango-deep" : "fill-sub"}>
                    {delta > 0 ? `+${delta}` : `−${-delta}`}
                  </tspan>
                )}
              </>
            )}
          </text>
        );
      })}

      {/* 누르는 자리(보이지 않는 부채꼴). 맨 위에 두어 어디를 눌러도 그 능력이 골라진다 */}
      {HEX_ORDER.map((ab, i) => (
        <polygon
          key={ab}
          points={wedge(i)}
          fill="transparent"
          role="button"
          tabIndex={0}
          aria-label={`${ABILITY[ab].label} ${shownScore(scores[ab])}점${deltas?.[ab] ? `, 이번 주 ${deltas[ab]! > 0 ? "+" : "−"}${Math.abs(deltas[ab]!)}` : ""}`}
          className="cursor-pointer outline-none"
          onPointerDown={(e) => {
            pointer.current = e.pointerType;
          }}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setSel(i);
          }}
          onClick={() => {
            if (pointer.current !== "mouse") setSel((cur) => (cur === i ? null : i));
          }}
          onFocus={() => setSel(i)}
          onBlur={() => setSel((cur) => (cur === i ? null : cur))}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSel(null);
          }}
        />
      ))}
    </svg>
  );
}
