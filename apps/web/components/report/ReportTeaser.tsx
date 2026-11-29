import Link from "next/link";
import { CalendarDate, EventWhen } from "./blocks";
import { Outcome } from "./Outcome";
import { VerdictFrame } from "./parts";

// Free가 리포트 메뉴를 열었는데 아직 리포트가 없으면: 어떤 리포트인지 예시 한 장과 Premium 안내(요금 페이지로). 예시 일정·문구는 지어낸 것이라 '예시'로 표시한다.
// 2026-11-29 이번 주 리포트로 바꿈(사용자: 이번 주에 어떤 이슈가 있을지 미리 알려 주는 것): 남색 '이번 주 한 줄' 상자 → 달력 아이콘(CalendarDate)을 붙인 일정 두 줄(첫 줄만 '결과에 따라'까지)

const SAMPLE = {
  headline: "금요일 미국 고용보고서가 이번 주 증시의 분기점이에요",
  events: [
    {
      date: "2026-12-04",
      rel: "5일 뒤",
      tags: ["국내 주식", "금리·대출"],
      title: "미국 고용보고서, 코스피 반등을 가를 숫자",
      paths: [
        { when: "예상보다 강하면", moves: [{ what: "대출 금리", dir: "up" as const }, { what: "성장주", dir: "down" as const }], why: "금리 인하 기대가 줄어 금리 부담이 다시 커져요" },
        { when: "예상보다 약하면", moves: [{ what: "원·달러 환율", dir: "down" as const }, { what: "미국 주식", dir: "up" as const }], why: "금리 인하 기대가 살아나 달러가 약해져요" },
      ],
    },
    { date: "2026-12-10", rel: "11일 뒤", tags: ["금리·대출", "환율"], title: "FOMC 결정, 원·달러 환율의 다음 방향" },
  ],
};

export function ReportTeaser() {
  return (
    <div>
      <ul className="flex flex-col gap-2 text-[16px] font-bold leading-relaxed">
        <li>매주 월요일 아침, 이번 주에 나올 경제 일정과 결과에 따라 달라지는 것을 미리 정리해 드려요</li>
        <li className="text-sub">Free는 이번 주 한 줄과 일정 하나를 먼저 보여 드려요. 일정 전부와 결과에 따라 달라지는 것, 관심사별로 보면, 지난주 일정의 결과는 Premium에서 한 장에</li>
      </ul>

      {/* 예시. 화면 읽기 프로그램에는 숨기고 위 설명으로 대신한다 */}
      <div aria-hidden="true" className="relative mt-7 select-none">
        <span className="absolute -top-3 left-4 z-10 rounded-full bg-ink px-2.5 py-1 text-[12px] font-bold text-paper">예시</span>
        <VerdictFrame label="이번 주 한 줄" headline={SAMPLE.headline} />
        <ul className="mt-4">
          {SAMPLE.events.map((e) => (
            <li key={e.title} className="border-t border-line py-4 first:border-t-0">
              <span className="flex gap-3.5">
                <CalendarDate date={e.date} />
                <span className="min-w-0 flex-1">
                  <EventWhen date={e.date} rel={e.rel} tags={e.tags} />
                  <span className="mt-0.5 block text-[17px] font-extrabold leading-[1.4] tracking-[-0.03em]">{e.title}</span>
                </span>
              </span>
              {"paths" in e && <Outcome paths={e.paths} detail="" />}
            </li>
          ))}
        </ul>
      </div>

      <Link href="/premium" className="btn mt-8 w-full">
        Premium으로 받기
      </Link>
    </div>
  );
}
