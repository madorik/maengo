import Link from "next/link";
import { expectLine } from "@maengo/core/expect";
import { IconChevronRight } from "@/components/icons";
import { ResultFollowButton } from "@/components/report/ResultFollowButton";
import type { WeekEvent } from "@/lib/issue-view";
import { slashDate } from "@/lib/report-view";

/**
 * 머리 바로 아래 '오늘 일정' 한 줄(2026-12-19 사용자 시안 C1 '머리 아래 한 줄' 고름, 점검: 결제는 리포트에서 나오는데 Free는 리포트를 거의 안 연다).
 * 왼쪽에 망고 '오늘'과 큰 시각, 가운데 일정 이름과 시장 예상 한 줄, 오른쪽에 결과 알림 종(Free는 종 위 왕관 → Premium 안내)과 꺾쇠.
 * 시각을 모르는 일정은 시각 자리에 날짜(12/19)를, 시장 예상이 없으면 그 줄을 뺀다. 한 줄 목록이라 긴 글은 …로 자른다.
 * 줄을 누르면 이번 주 일정 줄과 같이 리포트의 그 일정(/report?d=&e=, 리포트 일정 분석 탭)이 열리고 종은 따로 눌린다(눌리는 곳이 겹치지 않게).
 * 흰 바탕에 얇은 구분선만(상자·칩 없이), 남색 머리처럼 화면 폭 가득
 */
export function TodayEventRow({ event, premium }: { event: WeekEvent; premium: boolean }) {
  const href = `/report?d=${event.start}&e=${event.index}`;
  return (
    <section aria-label="오늘 일정" className="-mx-[22px] flex items-center border-b border-line py-3.5 pl-5 pr-3 lg:mx-0 lg:px-7">
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-ink no-underline active:bg-snow">
        <span className="flex w-[58px] shrink-0 flex-col">
          <span className="text-[12.5px] font-extrabold leading-4 text-mango-deep">오늘</span>
          <span className="text-[19px] font-black leading-6 tracking-[-0.03em] tabular-nums">{event.clock?.text ?? slashDate(event.date)}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15.5px] font-extrabold leading-[1.35] tracking-[-0.035em]">{event.title}</span>
          {/* 직전 값은 예상 값 뒤에(2026-12-24, core/expect expectLine과 같은 꼴). 한 줄이라 길면 …로 */}
          {event.expect && <span className="truncate text-[13px] font-semibold leading-[1.4] text-sub">{expectLine(event.expect, event.expectPrev)}</span>}
        </span>
      </Link>
      <ResultFollowButton start={event.start} index={event.index} initialOn={event.on} premium={premium} />
      {/* 꺾쇠도 눌린다(줄 끝까지). 화면 읽기에는 앞의 링크 하나만 */}
      <Link href={href} aria-hidden="true" tabIndex={-1} className="-my-3.5 -mr-3 flex shrink-0 items-center self-stretch pl-1 pr-3 text-sub">
        <IconChevronRight className="size-3.5 [stroke-width:2.6]" />
      </Link>
    </section>
  );
}
