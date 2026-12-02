import { ABILITY, HEX_ORDER, shownScore, type AbilityScores } from "@maengo/core/abilities";

const CX = 171;
const CY = 148;
const R = 104;

const point = (i: number, v: number) => {
  const a = ((-90 + i * 60) * Math.PI) / 180;
  const r = (R * v) / 100;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
};
const points = (s: AbilityScores) => HEX_ORDER.map((id, i) => point(i, s[id]).map((n) => n.toFixed(2)).join(",")).join(" ");
const ring = (v: number) => HEX_ORDER.map((_, i) => point(i, v).map((n) => n.toFixed(2)).join(",")).join(" ");

/** 이름 자리: 꼭짓점 바깥 */
const LABEL = [
  { x: 171, y: 30 },
  { x: 261, y: 82 },
  { x: 261, y: 224 },
  { x: 171, y: 274 },
  { x: 81, y: 224 },
  { x: 81, y: 82 },
];

/** 능력치 육각형(시안 캔버스 '내 경제 능력치'). 이번 주는 망고, 지난주는 점선, goal은 다음 등급의 점수 선(이 선을 넘은 꼭짓점 수로 등급이 정해진다) */
export function AbilityHexagon({ scores, last, label, goal }: { scores: AbilityScores; last: AbilityScores | null; label: string; goal?: number }) {
  return (
    <svg viewBox="0 0 342 285" className="block h-auto w-full max-w-[342px]" role="img" aria-label={label}>
      {[100, 80, 60, 40, 20].map((v, i) => (
        <polygon key={v} points={ring(v)} className={i === 0 ? "fill-snow stroke-line" : "fill-none stroke-line"} strokeWidth="1.2" />
      ))}
      {HEX_ORDER.map((id, i) => {
        const [x, y] = point(i, 100);
        return <line key={id} x1={CX} y1={CY} x2={x} y2={y} className="stroke-line" strokeWidth="1.2" />;
      })}
      {goal !== undefined && <polygon points={ring(goal)} fill="none" className="stroke-mango-deep" strokeWidth="1.4" strokeDasharray="1.5 3.5" strokeLinecap="round" />}
      {last && <polygon points={points(last)} fill="none" className="stroke-ink" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="4 4" />}
      <polygon points={points(scores)} className="fill-mango stroke-mango-dark" fillOpacity="0.42" strokeWidth="2.6" strokeLinejoin="round" />
      {HEX_ORDER.map((id, i) => {
        const [x, y] = point(i, scores[id]);
        return <circle key={id} cx={x} cy={y} r="4" className="fill-mango-deep" />;
      })}
      {HEX_ORDER.map((id, i) => (
        <text key={id} x={LABEL[i]!.x} y={LABEL[i]!.y} textAnchor="middle" fontSize="14" fontWeight="800" className="fill-ink">
          {ABILITY[id].label} <tspan className="fill-mango-deep">{shownScore(scores[id])}</tspan>
        </text>
      ))}
    </svg>
  );
}
