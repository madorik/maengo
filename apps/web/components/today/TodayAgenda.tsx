import Link from "next/link";
import { ExDividendRow } from "@/components/today/ExDividend";
import { ResultFollowButton } from "@/components/report/ResultFollowButton";
import type { Agenda, AgendaRow } from "@/lib/today-event";

/**
 * 머리 바로 아래 '오늘 일정'(2026-12-29 사용자 '오늘 있는 일정은 위에 표시해줘, 캘린더 아이콘도 오늘 날짜 보이는 색상있는 캘린더로 바꿔주고', 시안 '1안 다듬은 판').
 * 왼쪽에 오늘 날짜가 적힌 망고 달력 하나, 오른쪽에 시장 운영 소식(배당락·휴장)과 오늘 발표·회의를 줄로. 12-19의 '오늘 일정' 한 줄과 이슈 분석 위에 따로 있던 시장 운영 소식(MarketOps)을 합쳤다.
 * 발표·회의 줄은 누르면 리포트의 그 일정(/report?d=&e=)이 열리고 시각은 오른쪽에, 결과 알림 종은 따로 눌린다. '배당락'은 점선 밑줄이고 누르면 그림 설명(ExDividend.tsx).
 * 흰 바탕에 얇은 구분선만(상자·칩 없이), 남색 머리처럼 화면 폭 가득
 */
export function TodayAgenda({ agenda, premium }: { agenda: Agenda; premium: boolean }) {
  const { day, isToday, rows } = agenda;
  return (
    <section aria-label={isToday ? "오늘 일정" : "다음 일정"} className="-mx-[22px] flex items-start gap-3.5 border-b border-line px-5 py-3.5 lg:mx-0 lg:px-7">
      <DayMark date={day} />
      <ul className="min-w-0 flex-1">
        {rows.map((row) => (
          <li key={`${row.kind}:${row.title}`} className="border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
            {row.kind === "event" ? (
              <div className="flex items-center gap-2">
                <Link href={`/report?d=${row.event.start}&e=${row.event.index}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-ink no-underline active:bg-snow">
                  <RowText row={row} />
                  {row.event.clock && <span className="shrink-0 text-[17px] font-black tracking-[-0.03em] tabular-nums">{row.event.clock.text}</span>}
                </Link>
                <ResultFollowButton start={row.event.start} index={row.event.index} initialOn={row.event.on} premium={premium} />
              </div>
            ) : row.title.includes("배당락") ? (
              <ExDividendRow title={row.title} note={row.note} when={row.title.startsWith("내일") ? "내일" : row.date === day && isToday ? "오늘" : (row.title.split(" ")[0] ?? "오늘")} date={row.date} />
            ) : (
              <RowText row={row} wrap />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 일정 이름과 덧붙임. 시각·종이 옆에 있는 줄은 한 줄로 자르고(길면 …), 시장 운영 소식은 다 보인다(wrap) */
function RowText({ row, wrap = false }: { row: AgendaRow; wrap?: boolean }) {
  const cut = wrap ? "break-keep" : "truncate";
  return (
    <span className="block min-w-0 flex-1">
      <span className={`block text-[16.5px] font-extrabold leading-[1.4] tracking-[-0.035em] ${cut}`}>{row.title}</span>
      {row.note && <span className={`mt-px block text-[14px] font-semibold leading-[1.5] tracking-[-0.02em] text-sub tabular-nums ${cut}`}>{row.note}</span>}
    </span>
  );
}

/** 날짜 숫자가 적힌 망고 달력(앱 받기 화면의 휴대폰도 쓴다, components/app-install/BriefingPeek.tsx) */
export function DayMark({ date }: { date: string }) {
  const [, m, d] = date.split("-").map(Number);
  return (
    <svg role="img" aria-label={`${m}월 ${d}일`} viewBox="0 0 42 42" className="size-[42px] shrink-0">
      <rect x="2" y="5" width="38" height="35" rx="9" fill="var(--color-paper)" stroke="#FFC23D" strokeWidth="2.5" />
      <path d="M2 14a9 9 0 0 1 9-9h20a9 9 0 0 1 9 9v2.5H2z" fill="#FFC23D" />
      <path d="M13 2.2v6.4M29 2.2v6.4" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
      <text x="21" y="34.2" textAnchor="middle" fontSize="18" fontWeight="900" letterSpacing="-0.6" fill="var(--color-ink)">
        {d}
      </text>
    </svg>
  );
}
