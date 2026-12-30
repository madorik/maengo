import type { ReactNode } from "react";
import { IconChevronRight } from "@/components/icons";
import { Signed } from "@/components/ui/Signed";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT, dDay, figureParts, marketTile, railDate } from "@/lib/issue-view";
import type { BriefingInsight } from "@/lib/server/briefing-insight";

/** 이슈 분석 한 줄의 칸 나눔(글·숫자·꺾쇠) */
export const ISSUE_ROW = "grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 py-[18px]";

/** 이슈 분석 한 줄의 글과 숫자. 오늘 화면(IssueBoard)과 앱 받기 화면의 휴대폰(components/app-install/BriefingPeek.tsx)이 같이 쓴다 */
export function IssueRowBody({ flow, today }: { flow: BriefingInsight["flows"][number]; today: string }) {
  const due = flow.kind === "schedule" ? flow.watchDates?.find(Boolean) : undefined;
  const fig = flow.figure ? figureParts(figureText(flow.figure.value)) : null;
  const mt = !fig && flow.markets?.[0] ? marketTile(flow.markets[0]) : null;
  let big: ReactNode = null;
  let small: ReactNode = null;
  if (due && daysAhead(due, today)) {
    big = <span className="text-mango-deep">{dDay(due, today)}</span>;
    small = railDate(due, today);
  } else if (fig) {
    big = (
      <span className={DIR_TEXT[fig.dir]}>
        <Signed text={fig.num} tone="inherit" />
        {fig.unit && <small className="ml-px text-[14px]">{fig.unit}</small>}
      </span>
    );
    small = flow.figure!.label;
  } else if (mt) {
    big = (
      <>
        {mt.num}
        {mt.unit && <small className="ml-px text-[14px]">{mt.unit}</small>}
      </>
    );
    small = (
      <span className={DIR_TEXT[mt.dir]}>
        <Signed text={mt.move} tone="inherit" />
      </span>
    );
  } else if (flow.stance) {
    big = <span className="text-[15px] tracking-[-0.03em]">{flow.stance}</span>;
  }
  // 핵심 한 줄: 형식 21은 claim, 예전 형식은 핵심 사실·의미
  const read = flow.claim || flow.fact || flow.effect || flow.figureNote || "";
  return (
    <>
      <span className="min-w-0">
        <span className="block break-keep text-[17px] font-extrabold leading-[1.35] tracking-[-0.03em] text-balance text-ink tabular-nums">{keepNumbers(flow.title)}</span>
        {read && <span className="mt-[5px] block break-keep text-[15px] font-medium leading-[1.5] text-ink/80 tabular-nums">{keepNumbers(read)}</span>}
      </span>
      {big ? (
        <span className="max-w-[9.5rem] text-right tabular-nums">
          <span className="block whitespace-nowrap text-[21px] font-extrabold leading-[1.2] tracking-[-0.03em] text-ink">{big}</span>
          {small && <span className="mt-[3px] block truncate text-[13px] font-semibold text-sub">{small}</span>}
        </span>
      ) : (
        <span />
      )}
      <IconChevronRight className="size-4 shrink-0 text-faint [stroke-width:2.4]" />
    </>
  );
}

/** 오늘이거나 앞으로의 날짜 */
const daysAhead = (date: string, today: string) => date >= today;
