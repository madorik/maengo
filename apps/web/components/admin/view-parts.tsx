/** @jsxRuntime automatic */
// 관리자 탭 보기(*View.tsx)가 함께 쓰는 조각(2026-12-03 개편, 시안 '맹고 관리자 개편 시안').
// 상자 대신 얇은 선으로 나누고, 좋음·나쁨은 형광펜(outcome-mark) 색으로만. 막대는 가늘게, 고른 기간은 진하게(ink) 그 앞은 옅게(line-dark).
// 테스트(lib/__tests__/admin-views.test.ts)가 node에서 그리므로 '@/' 경로 대신 상대 경로, 맨 위 jsxRuntime 표시를 둔다.

import type { ReactNode } from "react";
import { type Bar, dayKo, num } from "../../lib/admin-stats";

/** 구역: 제목, 그 아래 한 줄 설명. 위 구역과는 얇은 선으로 나눈다(first면 선 없음) */
export function Block({ id, title, desc, first = false, aside, children }: { id: string; title: string; desc?: ReactNode; first?: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-4 ${first ? "" : "border-t border-line pt-8"}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id={id} className="text-[18px] font-extrabold tracking-[-0.03em]">
            {title}
          </h2>
          {desc && <p className="mt-1 text-[13px] font-semibold text-sub">{desc}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** 구역 끝 한 줄 설명(무엇을 셌는지) */
export function Foot({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] font-semibold leading-relaxed text-sub">{children}</p>;
}

/** 형광펜. 신호는 색으로만(망고 = 좋음·눈여겨볼 것, red = 나쁨) */
export function Mark({ signal, children }: { signal?: "red" | "green"; children: ReactNode }) {
  return (
    <span className="outcome-mark" data-signal={signal}>
      {children}
    </span>
  );
}

/** 숫자 칸 줄. 좁으면 두 칸씩, 넓으면 한 줄 */
export function Figures({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-5 gap-y-1 sm:grid-cols-[repeat(auto-fit,minmax(140px,1fr))] sm:gap-y-5">{children}</div>;
}

/** 숫자 칸: 이름, 큰 값, 아래 설명. 넓은 화면에선 칸 사이 세로선, 좁은 화면에선 칸 아래 가로선 */
export function Figure({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-0 border-b border-line py-3 sm:border-b-0 sm:border-r sm:py-1 sm:pr-5 sm:last:border-r-0">
      <p className="text-[13px] font-bold text-sub">{label}</p>
      <p className="mt-1.5 text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[30px]">{value}</p>
      {children && <div className="mt-1 text-[12.5px] font-semibold leading-normal text-sub">{children}</div>}
    </div>
  );
}

/** 앞 기간과의 차이. 사람 수가 늘면 파랑, 줄면 주황 */
export function Delta({ d }: { d: { text: string; dir: "up" | "down" | "same" } }) {
  const tone = d.dir === "up" ? "text-plus" : d.dir === "down" ? "text-minus" : "text-sub";
  return <span className={`font-extrabold ${tone}`}>{d.text}</span>;
}

/** 이름·설명 | 가로 막대 | 값 한 줄. share는 0~1(막대 길이), null이면 빈 막대 */
export function RowBar({ label, note, share, value, labelWidth = "9.5rem" }: { label: ReactNode; note?: ReactNode; share: number | null; value: ReactNode; labelWidth?: string }) {
  return (
    <div className="grid items-center gap-3.5 border-b border-line py-2.5" style={{ gridTemplateColumns: `minmax(0,${labelWidth}) minmax(0,1fr) auto` }}>
      <div className="min-w-0">
        <p className="text-[14px] font-extrabold">{label}</p>
        {note && <p className="mt-0.5 text-[12px] font-semibold text-sub">{note}</p>}
      </div>
      <div className="h-2.5 rounded-full bg-line">
        {share !== null && share > 0 && <div className="h-2.5 rounded-full bg-ink" style={{ width: `${Math.max(1, Math.min(1, share) * 100)}%` }} />}
      </div>
      <p className="text-right text-[17px] font-extrabold">{value}</p>
    </div>
  );
}

/** 날마다 막대(30일 또는 고른 기간). 튄 날은 꼭대기에서 잘라 끊긴 표시를 넣고 값만 막대 위에 적는다 */
export function BarChart({ title, sum, top, bars, aria, note, height = 120, unit = "명", empty = "세기 전" }: { title: string; sum: string; top: string; bars: Bar[]; aria: string; note?: ReactNode; height?: number; unit?: string; /** 값이 없는 칸에 마우스를 올렸을 때 */ empty?: string }) {
  const first = bars[0]?.date;
  const mid = bars[Math.floor((bars.length - 1) / 2)]?.date;
  const last = bars.at(-1)?.date;
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] font-extrabold">{title}</span>
        <span className="text-[13px] font-semibold text-sub">{sum}</span>
      </figcaption>
      <div className="relative mt-3 pt-[18px]">
        <div aria-hidden="true" className="absolute inset-x-0 top-[18px] border-t border-line" />
        <span aria-hidden="true" className="absolute right-0 top-0 text-[11px] font-semibold text-sub">
          {top}
        </span>
        <div role="img" aria-label={aria} className="flex items-end gap-[3px] border-b border-line-dark" style={{ height }}>
          {bars.map((b) => (
            <div key={b.date} title={b.value === null ? `${dayKo(b.date)} ${empty}` : `${dayKo(b.date)} ${num(b.value)}${unit}`} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              {b.over && <span className="absolute -top-[17px] whitespace-nowrap text-[10.5px] font-extrabold">{num(b.value!)}</span>}
              {b.h !== null && b.h > 0 && (
                <div className={`relative w-full max-w-[10px] rounded-t-[4px] ${b.on ? "bg-ink" : "bg-line-dark"}`} style={{ height: Math.max(3, Math.round(b.h * height)) }}>
                  {b.over && <i aria-hidden="true" className="absolute -inset-x-0.5 top-2.5 block h-[3px] bg-paper" />}
                </div>
              )}
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-1.5 flex justify-between text-[11px] font-semibold text-sub">
          {first && <span>{dayKo(first)}</span>}
          {mid && bars.length > 2 && <span>{dayKo(mid)}</span>}
          {last && bars.length > 1 && <span>{dayKo(last)}</span>}
        </div>
      </div>
      {note && <p className="mt-2.5 text-[12.5px] font-semibold leading-relaxed text-sub">{note}</p>}
    </figure>
  );
}

/** 플랫폼 색: 웹 주황, iOS 파랑, Android 초록(검증한 세 색, 플랫폼을 따라 고정) */
export const PLATFORM_COLOR = { web: "bg-minus", ios: "bg-plus", android: "bg-leaf" } as const;

/** 한 덩어리를 나눈 가는 막대 + 범례(값과 비율). 0인 칸은 그리지 않는다 */
export function SplitBar({ parts, aria }: { parts: { id: keyof typeof PLATFORM_COLOR; label: string; n: number; share: number | null }[]; aria: string }) {
  return (
    <div>
      <div role="img" aria-label={aria} className="flex h-3 gap-0.5">
        {parts
          .filter((p) => p.n > 0)
          .map((p) => (
            <span key={p.id} className={`block h-3 rounded-[4px] ${PLATFORM_COLOR[p.id]}`} style={{ flex: `${p.n} 1 0` }} />
          ))}
        {parts.every((p) => p.n === 0) && <span className="block h-3 flex-1 rounded-[4px] bg-line" />}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-[18px] gap-y-1.5">
        {parts.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1.5 text-[13px] font-bold">
            <span aria-hidden="true" className={`block size-2.5 rounded-[3px] ${PLATFORM_COLOR[p.id]}`} />
            {p.label}
            <span className="font-semibold text-sub">
              {num(p.n)}명{p.share !== null ? ` (${Math.round(p.share * 100)}%)` : ""}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** 남색 판 위 0~100% 막대 + 20%·30% 기준선(가장 먼저 보는 숫자). small은 가입한 날별 줄 */
export function WatchMeter({ share, low, high, small = false, aria }: { share: number | null; low: number; high: number; small?: boolean; aria: string }) {
  const h = small ? "h-2" : "h-2.5";
  return (
    <span role="img" aria-label={aria} className={`relative block ${small ? "h-4" : "h-[18px]"}`}>
      <span className={`absolute inset-x-0 top-1 block rounded-full bg-white/15 ${h}`} />
      {share !== null && share > 0 && <span className={`absolute left-0 top-1 block rounded-full bg-mango ${h}`} style={{ width: `${Math.min(1, share) * 100}%` }} />}
      <span className={`absolute top-0 block w-0.5 bg-white/90 ${small ? "h-4" : "h-[18px]"}`} style={{ left: `${low * 100}%` }} />
      <span className={`absolute top-0 block w-0.5 bg-white/90 ${small ? "h-4" : "h-[18px]"}`} style={{ left: `${high * 100}%` }} />
    </span>
  );
}
