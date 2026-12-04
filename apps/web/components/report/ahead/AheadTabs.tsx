"use client";

import {
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type TouchEvent,
} from "react";
import { IconCheck } from "@/components/icons";
import { subscribeTour, tourState } from "@/lib/premium-tour";
import type { WeekRow } from "@/lib/report-view";

/**
 * 이번 주 리포트 탭(2026-12-04 시안 report2, 사용자 '이번 주 리포트도 애널리스트가 작성, 스크롤이 길면 탭으로 분리'):
 * 이번 주(코스피 지난주 마감부터·이번 주 일정 상태 줄) / 일정 분석(일정 고르기 → 그 일정의 숫자·결과에 따라·딥리서치) / 수치로 보면 / 결과 기록.
 * 탭 내용은 서버가 그려 넘기고(근거 소식 링크 토큰·딥리서치는 서버에서만), 여기서는 보이는 탭·고른 일정만 바꾼다.
 * 이번 주 탭의 일정 줄을 누르면 일정 분석 탭에서 그 일정을 연다. Premium 혜택 보기 1단계(가려진 일정이 풀리는 장면)로 오면 일정 분석 탭부터
 */

export type AheadTab = "week" | "events" | "numbers" | "results";
const TABS: { key: AheadTab; label: string }[] = [
  { key: "week", label: "이번 주" },
  { key: "events", label: "일정 분석" },
  { key: "numbers", label: "수치로 보면" },
  { key: "results", label: "결과 기록" },
];

/** 일정 분석 탭에서 고를 일정 하나(서버가 그린 내용 panel) */
export interface EventPanel {
  k: number;
  /** 날짜 숫자와 요일·'오늘' */
  day: number;
  sub: string;
  today: boolean;
  /** 고르기 칸의 짧은 이름 */
  short: string;
  done: boolean;
  panel: ReactNode;
}

export function AheadTabs({
  weekTop,
  weekBottom,
  rows,
  rowDate,
  events,
  firstEvent,
  numbers,
  results,
}: {
  /** 이번 주 탭 위(코스피 그래프) */
  weekTop?: ReactNode;
  /** 이번 주 탭 아래(관심사별로 보면) */
  weekBottom?: ReactNode;
  rows: WeekRow[];
  /** 줄 왼쪽 날짜 글(날짜 → { day, sub }) */
  rowDate: Record<string, { day: number; sub: string; today: boolean }>;
  events: EventPanel[];
  /** 처음 고른 일정(아직 지나지 않은 첫 일정) */
  firstEvent: number;
  numbers: ReactNode;
  results: ReactNode;
}) {
  /** 고른 탭(아직 안 골랐으면 null) */
  const [chosen, setTab] = useState<AheadTab | null>(null);
  const [picked, setPicked] = useState(firstEvent);
  // 혜택 보기 1단계는 일정 분석의 가려졌던 일정이 풀리는 장면이라 그 탭부터 연다(components/premium/PremiumTour.tsx가 300ms 뒤 그 일정으로 내려 준다)
  const tour = useSyncExternalStore(
    subscribeTour,
    () => tourState()?.step === 1,
    () => false,
  );
  const tab: AheadTab = chosen ?? (tour ? "events" : "week");
  // 좌우로 밀면 옆 탭으로(2026-12-04 사용자 '탭으로 나눴는데 좌우 스와이프가 안 된다'). 탭마다 길이가 달라 장을 옆으로 붙이지 않고 손짓만 본다:
  // 옆으로 60px 넘게, 위아래보다 1.5배 넘게 밀었을 때만. 가로로 스크롤하는 곳(일정 고르기 줄)에서 시작한 손짓은 그 줄 몫이라 넘기지 않는다
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    const t = e.touches[0];
    start.current =
      t && e.touches.length === 1 && !target?.closest("[data-x-scroll]")
        ? { x: t.clientX, y: t.clientY }
        : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = start.current;
    const t = e.changedTouches[0];
    start.current = null;
    if (!s || !t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const k = TABS.findIndex((x) => x.key === tab) + (dx < 0 ? 1 : -1);
    if (TABS[k]) setTab(TABS[k].key);
  };
  const open = (k: number) => {
    setPicked(k);
    setTab("events");
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  };
  return (
    <>
      <div
        role="tablist"
        aria-label="리포트 나눠 보기"
        className="mt-1.5 flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`ahead-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`ahead-panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`h-[46px] shrink-0 text-[15.5px] tracking-[-0.02em] ${tab === t.key ? "font-extrabold text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "font-semibold text-sub"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div
          role="tabpanel"
          id="ahead-panel-week"
          aria-labelledby="ahead-tab-week"
          hidden={tab !== "week"}
          className="pt-4"
        >
          {weekTop}
          {rows.length > 0 && (
            <section
              aria-labelledby="ahead-rows"
              className={weekTop ? "mt-5" : ""}
            >
              <h2
                id="ahead-rows"
                className="text-[15.5px] font-extrabold tracking-[-0.03em]"
              >
                이번 주 일정
              </h2>
              <ul className="mt-0.5">
                {rows.map((r) => {
                  const d = rowDate[r.date];
                  return (
                    <li
                      key={r.k}
                      className="border-t border-line first:border-t-0"
                    >
                      <button
                        type="button"
                        onClick={() => open(r.k)}
                        className="grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 py-3 text-left"
                      >
                        <span className="text-center">
                          <b
                            className={`block text-[21px] font-extrabold leading-[1.1] tracking-[-0.04em] tabular-nums ${d?.today ? "text-mango-deep" : ""}`}
                          >
                            {d?.day}
                          </b>
                          <span
                            className={`block text-[11.5px] font-bold ${d?.today ? "text-mango-deep" : "text-sub"}`}
                          >
                            {d?.sub}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block break-keep text-[15.5px] font-extrabold leading-[1.35] tracking-[-0.03em]">
                            {r.title}
                          </span>
                          <span className="mt-0.5 line-clamp-2 break-keep text-[13px] font-semibold leading-[1.45] text-ink/80 tabular-nums">
                            {r.sub}
                          </span>
                        </span>
                        <RowStatus row={r} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {weekBottom}
        </div>

        <div
          role="tabpanel"
          id="ahead-panel-events"
          aria-labelledby="ahead-tab-events"
          hidden={tab !== "events"}
          className="pt-3.5"
        >
          {events.length > 0 && (
            <div
              role="group"
              aria-label="일정 고르기"
              data-x-scroll
              className="-mx-5 flex overflow-x-auto border-b border-line px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {events.map((e) => {
                const on = e.k === picked;
                return (
                  <button
                    key={e.k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(e.k)}
                    className={`flex min-w-[96px] max-w-[132px] shrink-0 flex-col items-start px-1 pb-2.5 pt-1 text-left ${on ? "shadow-[inset_0_-3px_0_var(--color-ink)]" : ""}`}
                  >
                    <b
                      className={`text-[18px] font-extrabold leading-[1.2] tracking-[-0.03em] tabular-nums ${e.today ? "text-mango-deep" : on ? "text-ink" : "text-ink/70"}`}
                    >
                      {e.day}일
                      <small className="ml-1 text-[12px] font-bold">
                        {e.sub}
                      </small>
                    </b>
                    <span
                      className={`mt-0.5 flex max-w-full items-center gap-1 text-[13px] ${on ? "font-extrabold text-ink" : "font-semibold text-sub"}`}
                    >
                      <span className="truncate">{e.short}</span>
                      {e.done && (
                        <>
                          <IconCheck className="size-3 shrink-0 text-mango-dark [stroke-width:3.2]" />
                          <span className="sr-only">결과 나옴</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {events.map((e) => (
            <div key={e.k} hidden={e.k !== picked}>
              {e.panel}
            </div>
          ))}
        </div>

        <div
          role="tabpanel"
          id="ahead-panel-numbers"
          aria-labelledby="ahead-tab-numbers"
          hidden={tab !== "numbers"}
          className="pt-4"
        >
          {numbers}
        </div>
        <div
          role="tabpanel"
          id="ahead-panel-results"
          aria-labelledby="ahead-tab-results"
          hidden={tab !== "results"}
          className="pt-4"
        >
          {results}
        </div>
      </div>
    </>
  );
}

/** 줄 오른쪽 상태: 결과 나옴(망고 체크 + '결과'), 오늘(망고 점), D-n·결과 대기(흐린 글) */
function RowStatus({ row }: { row: WeekRow }) {
  if (row.state === "done")
    return (
      <span className="flex items-center gap-1 whitespace-nowrap text-[12.5px] font-extrabold text-mango-deep">
        <IconCheck className="size-[13px] [stroke-width:3]" />
        {row.status}
      </span>
    );
  if (row.state === "today")
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-extrabold text-ink/85">
        <i
          aria-hidden="true"
          className="block size-[7px] rounded-full bg-mango-dark"
        />
        {row.status}
      </span>
    );
  return (
    <span className="whitespace-nowrap text-[12.5px] font-bold text-sub tabular-nums">
      {row.status}
    </span>
  );
}
