import { dueLabel } from "@maengo/core/calendar";
import { formatChange, formatMarket, marketChange, type MarketKey, type ReportMarket } from "@maengo/core/markets";
import { dayName } from "@maengo/core/report";
import { IconCalendar } from "@/components/icons";
import { ReportSection } from "./parts";

// 리포트 화면 조각 중 예전 '지난주 리포트'(ReportBody)와 '이번 주 리포트'(ahead/AheadReport.tsx, 2026-11-29)가 같이 쓰는 것: 날짜 칸, 지난주 시장.

/** 날짜 칸에 적는 것 */
export interface DateParts {
  month: number;
  day: number;
  /** 요일 이름(월~일) */
  weekday: string;
}

/** 'YYYY-MM-DD' → 날짜 칸 */
export const dateParts = (date: string): DateParts => ({ month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)), weekday: dayName(date) });

/**
 * 이번 주 리포트 일정의 날짜 — 달력 아이콘 모양(2026-11-29 사용자: 카드 안 날짜가 안 예쁘다 → '날짜는 캘린더 아이콘 모양으로 해').
 * 위에 고리 둘, 망고 띠에 달, 흰 판에 큰 날짜와 요일. 화면 읽기에는 숨긴다(옆 글이 날짜를 말한다)
 */
export function CalendarDate({ date }: { date: string }) {
  const p = dateParts(date);
  return (
    <span aria-hidden="true" className="relative mt-1 flex w-[52px] shrink-0 flex-col">
      {/* 고리 둘 */}
      <span className="absolute -top-[4px] left-[13px] z-10 h-[9px] w-[4px] rounded-full bg-ink/80" />
      <span className="absolute -top-[4px] right-[13px] z-10 h-[9px] w-[4px] rounded-full bg-ink/80" />
      <span className="flex flex-col overflow-hidden rounded-[13px] border border-line bg-paper text-center">
        <span className="bg-mango pb-[3px] pt-[5px] text-[12px] font-extrabold leading-[13px] text-[#17181C]">{`${p.month}월`}</span>
        <span className="pt-[5px] text-[22px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">{p.day}</span>
        <span className="pb-[6px] pt-[3px] text-[12px] font-semibold leading-tight text-sub">{p.weekday}</span>
      </span>
    </span>
  );
}

/**
 * 달력 아이콘 옆 첫 줄: 남은 때('5일 뒤'·'내일'·'오늘', 지났으면 '지난 일정'. rel을 주면 그 글)와 그 옆 일정이 닿는 쪽('국내 주식'). 오늘·내일은 망고 진한 색.
 * 화면 읽기에는 날짜를 함께('12월 4일 금요일, 5일 뒤')
 */
export function EventWhen({ date, today, rel, tags = [] }: { date: string; today?: string; rel?: string; tags?: readonly string[] }) {
  const p = dateParts(date);
  const when = rel ?? (today ? dueLabel(date, today) : "");
  const soon = when === "오늘" || when === "내일";
  return (
    <p className="text-[13px] font-bold">
      <span className="sr-only">{`${p.month}월 ${p.day}일 ${p.weekday}요일${when ? ", " : ""}`}</span>
      <span className={soon ? "text-mango-deep" : "text-sub"}>{when}</span>
      {/* 일정이 닿는 쪽(2026-11-29 사용자 '국내 주식 같은 키워드는 내일 옆으로'): 남은 때 바로 옆에 */}
      {tags.length > 0 && <span className="font-semibold text-sub">{`${when ? " · " : ""}${tags.join(" · ")}`}</span>}
    </p>
  );
}

/** 요일 칸 옆 글자 크기를 맞춘 달력 칸(예전 지난주 리포트의 챙겨 볼 일정) */
export function DateBox({ at }: { at: DateParts | null }) {
  return (
    <span aria-hidden="true" className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-snow">
      {at ? (
        <>
          <span className="text-[12px] font-semibold leading-tight text-sub">{`${at.month}월`}</span>
          <span className="text-[20px] font-extrabold leading-[1.15] tabular-nums">{at.day}</span>
          <span className="text-[12px] font-semibold leading-tight text-sub">{at.weekday}</span>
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
    <ReportSection id="report-market" title="지난주 시장" lead={economy?.headline}>
      <ul className="mt-1.5">
        {rows.map(({ m, change, c, before, now, end, note }) => (
          <li key={m.key} className="border-t border-line py-4 first:border-t-0">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-[16px] font-bold">{m.name}</span>
              {/* 등락 색은 오르면 빨강·내리면 파랑(2026-12-04 사용자, 예전 0061d01의 '색 없이 ▲▼만'을 바꿈) */}
              <svg viewBox={`0 0 ${SW} ${SH}`} className={`h-[26px] w-[72px] shrink-0 ${c.arrow === "▲" ? "text-rise" : c.arrow === "▼" ? "text-fall" : "text-ink"}`} role="img" aria-label={`${m.name} 2주 흐름, 지난주 ${formatMarket(m.key, change.to)}, ${c.spoken}`}>
                {before && <path d={before} fill="none" stroke="var(--color-line-dark)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
                <path d={now} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx={end.x} cy={end.y} r="3" fill="currentColor" />
              </svg>
              <span className="min-w-[5.75rem] text-right">
                <span className="block text-[18px] font-extrabold tracking-[-0.03em] tabular-nums">{formatMarket(m.key, change.to)}</span>
                <span className={`mt-px block text-[13px] font-bold tabular-nums ${c.arrow === "▲" ? "text-rise" : c.arrow === "▼" ? "text-fall" : "text-sub"}`}>{c.text}</span>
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
