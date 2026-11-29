import { formatChange, formatMarket, marketChange, type MarketKey, type ReportMarket } from "@maengo/core/markets";
import { dayName } from "@maengo/core/report";
import { IconCalendar } from "@/components/icons";
import { ReportSection } from "./parts";

// 리포트 화면 조각 중 예전 '지난주 리포트'(ReportBody)와 '이번 주 리포트'(ReportAhead·ReportAheadFree, 2026-11-29)가 같이 쓰는 것: 날짜 칸, 지난주 시장.

/** 날짜 칸에 적는 것 */
export interface DateParts {
  month: number;
  day: number;
  /** 요일 이름(월~일) */
  weekday: string;
}

/** 'YYYY-MM-DD' → 날짜 칸 */
export const dateParts = (date: string): DateParts => ({ month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)), weekday: dayName(date) });

/** 요일 칸 옆 글자 크기를 맞춘 달력 칸 */
export function DateBox({ at }: { at: DateParts | null }) {
  return (
    <span aria-hidden="true" className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-snow">
      {at ? (
        <>
          <span className="text-[11px] font-semibold leading-tight text-sub">{`${at.month}월`}</span>
          <span className="text-[20px] font-extrabold leading-[1.15] tabular-nums">{at.day}</span>
          <span className="text-[11px] font-semibold leading-tight text-sub">{at.weekday}</span>
        </>
      ) : (
        <IconCalendar className="size-6 text-sub" />
      )}
    </span>
  );
}

/** 스파크라인 크기(viewBox) */
const SW = 72;
const SH = 26;

/**
 * 지난주 시장(2026-11-25 경제 칸 → 2026-11-26 줄 목록): 지표마다 이름, 작은 선(앞 주 회색 + 지난주 진한 선), 지난주 마지막 값과 한 주 등락, 왜 움직였는지 한 줄(Gemini가 소식에서 찾은 것, 못 찾으면 없음).
 * 섹션 머리 아래 한 줄은 경제 총평(없으면 값 기준). 등락은 ▲▼ 글자와 함께 오르면 빨강 계열·내리면 파랑(증권 관례, 2026-11-25 사용자 6안).
 * 판단 색(부담·긍정)과 같은 색이지만 이 칸의 숫자는 시장 방향이고 ▲▼가 같이 있어 섞이지 않는다
 */
export function MarketBlock({ markets, start, economy }: { markets: ReportMarket[]; start: string; economy?: { headline: string; notes: { key: MarketKey; text: string }[] } }) {
  const rows = markets.flatMap((m) => {
    const change = marketChange(m, start);
    if (!change) return [];
    const vals = m.points.map((p) => p.value);
    const min = Math.min(...vals);
    const span = Math.max(...vals) - min || 1;
    const x = (i: number) => 3 + (i * (SW - 6)) / Math.max(1, vals.length - 1);
    const y = (v: number) => 4 + (1 - (v - min) / span) * (SH - 8);
    const first = m.points.findIndex((p) => p.date >= start);
    const seg = (a: number, b: number) => `M${vals.slice(a, b + 1).map((v, k) => `${x(a + k).toFixed(1)} ${y(v).toFixed(1)}`).join(" L")}`;
    return [
      {
        m,
        change,
        c: formatChange(m.key, change),
        before: first > 0 ? seg(0, first) : null,
        now: seg(Math.max(0, first), vals.length - 1),
        end: { x: x(vals.length - 1), y: y(vals.at(-1)!) },
        note: economy?.notes.find((n) => n.key === m.key)?.text,
      },
    ];
  });
  if (!rows.length) return null;
  return (
    <ReportSection id="report-market" title="지난주 시장" lead={economy?.headline || "지난주 마지막 거래일 값과 한 주 등락이에요"}>
      <ul className="mt-1.5">
        {rows.map(({ m, change, c, before, now, end, note }) => (
          <li key={m.key} className="border-t border-line py-4 first:border-t-0">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-[16px] font-bold">{m.name}</span>
              <svg viewBox={`0 0 ${SW} ${SH}`} className="h-[26px] w-[72px] shrink-0 text-ink" role="img" aria-label={`${m.name} 2주 흐름, 지난주 ${formatMarket(m.key, change.to)}, ${c.spoken}`}>
                {before && <path d={before} fill="none" stroke="var(--color-line-dark)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
                <path d={now} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx={end.x} cy={end.y} r="3" fill="currentColor" />
              </svg>
              <span className="min-w-[5.75rem] text-right">
                <span className="block text-[18px] font-extrabold tracking-[-0.03em] tabular-nums">{formatMarket(m.key, change.to)}</span>
                {/* 등락은 색 없이 ▲▼만(증권 관례 빨강·파랑이 판단 색 — 긍정 파랑·부담 주황 — 과 섞이지 않게, 0061d01 결정) */}
                <span className="mt-px block text-[13px] font-bold tabular-nums text-ink/80">{c.text}</span>
              </span>
            </div>
            {note && <p className="mt-1.5 text-[14px] font-medium leading-[1.6] text-ink/80">{note}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[12.5px] font-medium leading-normal text-sub">마지막 거래일 값 기준, 작은 선의 회색은 그 전 주예요. 출처: 한국은행 경제통계시스템(ECOS)</p>
    </ReportSection>
  );
}
