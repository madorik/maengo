import { dueLabel } from "@maengo/core/calendar";
import { formatChange, formatMarket, marketChange, type MarketKey, type ReportMarket } from "@maengo/core/markets";
import { dayName } from "@maengo/core/report";
import { IconCalendar } from "@/components/icons";
import { Signed } from "@/components/ui/Signed";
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

/**
 * 지난주 시장(2026-11-25 경제 칸 → 2026-11-26 줄 목록): 지표마다 이름, 지난주 마지막 값과 한 주 등락, 왜 움직였는지 한 줄(Gemini가 소식에서 찾은 것, 못 찾으면 없음).
 * 섹션 머리 아래 한 줄은 경제 총평(없으면 값 기준). 등락은 +·− 부호와 함께 오르면 빨강·내리면 파랑(증권 관례, components/ui/Signed).
 * 이름 옆 작은 선(72×26)은 뺐다 — 읽히지 않는 장식(2026-12-04 사용자 '이런 실지렁이 같은 건 뭐야')
 */
export function MarketBlock({ markets, start, economy }: { markets: ReportMarket[]; start: string; economy?: { headline: string; notes: { key: MarketKey; text: string }[] } }) {
  const rows = markets.flatMap((m) => {
    const change = marketChange(m, start);
    if (!change) return [];
    return [{ m, change, c: formatChange(m.key, change), note: economy?.notes.find((n) => n.key === m.key)?.text }];
  });
  if (!rows.length) return null;
  return (
    <ReportSection id="report-market" title="지난주 시장" lead={economy?.headline}>
      <ul className="mt-1.5">
        {rows.map(({ m, change, c, note }) => (
          <li key={m.key} className="border-t border-line py-4 first:border-t-0">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-[16px] font-bold">{m.name}</span>
              <span className="min-w-[5.75rem] text-right">
                <span className="block text-[18px] font-extrabold tracking-[-0.03em] tabular-nums">{formatMarket(m.key, change.to)}</span>
                <span className={`mt-px block text-[13px] font-bold tabular-nums ${c.arrow === "▲" ? "text-rise" : c.arrow === "▼" ? "text-fall" : "text-sub"}`}><Signed text={c.text} tone="inherit" /></span>
              </span>
            </div>
            {note && <p className="mt-1.5 text-[14px] font-medium leading-[1.6] text-ink/80">{note}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[12.5px] font-medium leading-normal text-sub">마지막 거래일 값 기준. 출처: 한국은행 경제통계시스템(ECOS)</p>
    </ReportSection>
  );
}
