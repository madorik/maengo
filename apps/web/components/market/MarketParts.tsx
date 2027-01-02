import Link from "next/link";
import { publishedLabel } from "@maengo/core/kst";
import { pressTitle } from "@maengo/core/title";
import { IconChevronRight, IconExternal } from "@/components/icons";
import { MARKET_NAME, sharedWhy, slashDay, whyTitle, type BigDay, type ChartGeo, type MarketKey } from "@/lib/market-board";
import { pctText } from "@/lib/market-tape";
import { keepNumbers } from "@/lib/insight-card";
import type { MarketRow, MarketWhy } from "@/lib/server/market-board";

// 증시 화면 조각(2026-12-26 사용자 시안 1안). 상자·칩·작은 흐름선 없이 줄과 이름 붙은 그래프로만. 오르면 빨강, 내리면 파랑

const tone = (sign: number, navy = false) => (sign > 0 ? (navy ? "text-[#FF8A8F]" : "text-rise") : sign < 0 ? (navy ? "text-[#8DB4FF]" : "text-fall") : navy ? "text-white/70" : "text-sub");

export function Move({ row, navy = false, className = "" }: { row: Pick<MarketRow, "move" | "sign">; navy?: boolean; className?: string }) {
  return <span className={`font-extrabold tabular-nums ${tone(row.sign, navy)} ${className}`}>{row.move}</span>;
}

/** 한 달 그래프: 눈금 셋·날짜 넷, 크게 움직인 날 이름표. navy는 남색 머리 위 */
export function MarketChart({ geo, name, navy = false }: { geo: ChartGeo; name: string; navy?: boolean }) {
  const sub = navy ? "fill-[#B9BED4]" : "fill-sub";
  const color = (up: boolean) => (navy ? (up ? "#FF8A8F" : "#8DB4FF") : up ? "var(--color-rise)" : "var(--color-fall)");
  return (
    <svg viewBox={`0 0 ${geo.w} ${geo.h}`} role="img" aria-label={`${name} 최근 한 달 흐름${geo.marks.map((m) => `, ${m.text}`).join("")}`} className="block h-auto w-full tabular-nums">
      {geo.ticks.map((t) => (
        <g key={t.y}>
          <line x1={6} x2={geo.w - 46} y1={t.y} y2={t.y} className={navy ? "stroke-white/15" : "stroke-line"} />
          <text x={geo.w} y={t.y + 4} textAnchor="end" fontSize={11.5} className={sub}>{t.text}</text>
        </g>
      ))}
      <polyline points={geo.points} fill="none" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" className={navy ? "stroke-white" : "stroke-ink"} />
      {geo.marks.map((m) => (
        <g key={m.text}>
          {m.line != null && <line x1={m.x} x2={m.x} y1={m.up ? m.y - 6 : m.y + 6} y2={m.line} stroke={color(m.up)} />}
          <circle cx={m.x} cy={m.y} r={4.6} fill={color(m.up)} strokeWidth={2} className={navy ? "stroke-[#1F2340]" : "stroke-paper"} />
          <text x={m.tx} y={m.ty} textAnchor="end" fontSize={12} fontWeight={700} fill={color(m.up)}>{m.text}</text>
        </g>
      ))}
      {geo.days.map((d) => (
        <text key={d.x} x={d.x} y={geo.h - 5} textAnchor={d.anchor} fontSize={11.5} className={sub}>{d.text}</text>
      ))}
    </svg>
  );
}

/** 크게 움직인 날, 왜 그랬나. 누르면 그날의 분석과 기사 */
export function BigDays({ market, days }: { market: MarketKey; days: BigDay[] }) {
  if (!days.length) return null;
  return (
    <section aria-labelledby="big-days" className="px-5 pb-4 pt-6">
      <h2 id="big-days" className="text-[19px] font-extrabold tracking-[-0.035em]">
        크게 움직인 날, 왜 그랬나
      </h2>
      <ul className="mt-1.5">
        {days.map((d) => (
          <li key={d.day} className="border-t border-line first:border-t-0">
            <Link href={`/market/${market}/${d.day}`} className="grid grid-cols-[56px_62px_minmax(0,1fr)_16px] items-baseline gap-1.5 py-3 text-ink no-underline">
              <span className="text-[13px] font-semibold tabular-nums text-sub">{slashDay(d.day)}</span>
              <span className={`text-[15.5px] font-extrabold tabular-nums ${tone(d.pct)}`}>{pctText(d.pct)}</span>
              <span className="min-w-0 break-keep text-[15px] font-semibold leading-[1.45]">{keepNumbers(d.why)}</span>
              <IconChevronRight className="size-4 self-center text-sub" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 하루의 분석(2026-12-26 사용자 '실제 기사라던가 분석된 내용이 들어가야해'): 무슨 일 → 까닭 둘셋 → 반대로 작용한 것 → 읽은 기사 */
export function WhyDetail({ data, showWhy }: { data: MarketWhy; showWhy: boolean }) {
  const { detail: d } = data;
  return (
    <>
      {(d || (showWhy && data.why)) && (
        <section aria-labelledby="market-why" className="border-t-[9px] border-band px-5 pb-6 pt-6">
          <h2 id="market-why" className="text-[19px] font-extrabold tracking-[-0.035em]">
            {whyTitle(data.day, data.sign)}
          </h2>
          {showWhy && data.why && (
            <p className="mt-2 break-keep text-[18px] font-bold leading-[1.45] tracking-[-0.03em]">
              <span className="outcome-mark">{keepNumbers(data.why)}</span>
            </p>
          )}
          {d && <p className="mt-2 break-keep text-[16px] font-medium leading-[1.65] tracking-[-0.02em]">{keepNumbers(d.lead)}</p>}
          {d?.points.map((p) => (
            <div key={p.title} className="mt-5">
              <h3 className="break-keep text-[17px] font-extrabold leading-[1.45] tracking-[-0.03em]">{keepNumbers(p.title)}</h3>
              <p className="mt-1 break-keep text-[16px] font-medium leading-[1.65] tracking-[-0.02em] text-ink/85">{keepNumbers(p.text)}</p>
            </div>
          ))}
          {d?.counter && (
            <div className="mt-5 border-t border-line pt-5">
              <h3 className="text-[17px] font-extrabold tracking-[-0.03em]">반대로 작용한 것</h3>
              <p className="mt-1 break-keep text-[16px] font-medium leading-[1.65] tracking-[-0.02em] text-ink/85">{keepNumbers(d.counter)}</p>
            </div>
          )}
        </section>
      )}
      {data.articles.length > 0 && (
        <section aria-labelledby="market-articles" className="border-t-[9px] border-band px-5 pb-3 pt-6">
          <h2 id="market-articles" className="text-[19px] font-extrabold tracking-[-0.035em]">{`관련 기사 ${data.articles.length}개`}</h2>
          <ul className="mt-1.5">
            {data.articles.map((a) => {
              const cls = "flex items-start gap-3 py-3 text-ink no-underline";
              const body = (
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-keep text-[15px] font-bold leading-[1.45] tracking-[-0.02em] text-pretty">{pressTitle(a.title)}</span>
                  <span className="mt-0.5 block truncate text-[13px] font-medium text-sub">{[a.outlet, publishedLabel(a.at)].filter(Boolean).join(", ")}</span>
                </span>
              );
              return (
                <li key={a.url} className="border-t border-line first:border-t-0">
                  {a.token ? (
                    <Link href={`/article/${a.token}`} className={cls}>{body}</Link>
                  ) : (
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className={cls}>
                      {body}
                      <IconExternal aria-label="언론사 원문" className="mt-1 size-4 shrink-0 text-sub" />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/** 시장 줄 묶음: 이름·값·등락, 아래 까닭 한 줄. 누르면 그 시장 화면 */
export function MarketRows({ title, note, rows: all }: { title: string; note?: string; rows: MarketRow[] }) {
  if (!all.length) return null;
  const { shared, rows } = sharedWhy(all);
  return (
    <section aria-label={title} className="border-t-[9px] border-band px-5 pb-3 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[19px] font-extrabold tracking-[-0.035em]">{title}</h2>
        {note && <span className="text-[13px] font-semibold tabular-nums text-sub">{note}</span>}
      </div>
      {shared && <p className="mt-1 break-keep text-[15px] font-semibold leading-[1.45] text-ink/80">{keepNumbers(shared)}</p>}
      <ul className="mt-1.5">
        {rows.map((r) => (
          <li key={r.key} className="border-t border-line first:border-t-0">
            <Link href={`/market/${r.key}`} className="block py-3 text-ink no-underline">
              <span className="flex items-baseline gap-2.5 text-[16px] font-bold">
                <span className="min-w-0 flex-1 truncate">{MARKET_NAME[r.key]}</span>
                <span className="tabular-nums">{r.value}</span>
                <Move row={r} className="min-w-[64px] text-right text-[15.5px]" />
              </span>
              {r.why && <span className="mt-0.5 block truncate text-[14px] font-medium text-sub">{r.why}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const More = () => <IconChevronRight className="size-4 text-white/60" />;
