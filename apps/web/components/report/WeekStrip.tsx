import { addDays } from "@maengo/core/kst";
import { dayName } from "@maengo/core/report";

/**
 * 리포트 머리의 한 주 달력(2026-11-29 사용자: '리포트에 날짜 보여지는 부분을 좀 더 이쁘게 해줘'). 예전엔 '11월 30일 월요일부터 12월 6일 일요일까지' 글 한 줄이었다.
 * 월~일 7칸: 요일, 날짜(달이 바뀌는 날과 첫 칸에는 위에 달), 일정이 있는 날 아래 망고 점. 오늘은 진한 동그라미, 이번 주의 지난 날은 옅게, 주말은 회색.
 * linked면 일정 있는 날을 누르면 그날 첫 일정으로 내려간다(Premium 본문의 #ev-YYYY-MM-DD). 화면 읽기 프로그램에는 기간 글과 일정 있는 날을 글로
 */
export function WeekStrip({ start, today, marked = [], linked = false }: { start: string; today: string; marked?: readonly string[]; linked?: boolean }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const end = days[6]!;
  const month = (d: string) => Number(d.slice(5, 7));
  const day = (d: string) => Number(d.slice(8, 10));
  const has = new Set(marked);
  const range = `${month(start)}월 ${day(start)}일 월요일부터 ${month(end) === month(start) ? "" : `${month(end)}월 `}${day(end)}일 일요일까지`;
  const markedText = days.filter((d) => has.has(d)).map((d) => `${month(d)}월 ${day(d)}일`);
  return (
    <div className="mt-3 rounded-[20px] border border-line px-2 pb-2.5 pt-2">
      <p className="sr-only">{`${range}${markedText.length ? `. 일정 있는 날: ${markedText.join(", ")}` : ""}`}</p>
      <ol aria-hidden="true" className="grid grid-cols-7">
        {days.map((d, i) => {
          const isToday = d === today;
          const past = d < today && !isToday;
          const weekend = i >= 5;
          const showMonth = i === 0 || day(d) === 1;
          const dot = has.has(d);
          const cell = (
            <>
              <span className={`h-4 text-[12px] font-bold leading-4 ${showMonth ? "text-mango-deep" : "text-transparent"}`}>{`${month(d)}월`}</span>
              <span className={`text-[12px] font-semibold ${weekend ? "text-faint" : "text-sub"}`}>{dayName(d)}</span>
              <span
                className={`mt-1 flex size-9 items-center justify-center rounded-full text-[16px] font-extrabold tabular-nums tracking-[-0.02em] ${
                  isToday ? "bg-ink text-paper" : past ? "text-faint" : weekend ? "text-sub" : "text-ink"
                }`}
              >
                {day(d)}
              </span>
              <span className={`mt-1 size-[5px] rounded-full ${dot ? "bg-mango" : "bg-transparent"}`} />
            </>
          );
          return (
            <li key={d}>
              {linked && dot ? (
                <a href={`#ev-${d}`} tabIndex={-1} className="flex flex-col items-center rounded-2xl py-1 no-underline hover:bg-snow">
                  {cell}
                </a>
              ) : (
                <span className="flex flex-col items-center py-1">{cell}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
