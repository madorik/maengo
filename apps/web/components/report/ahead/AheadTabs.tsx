"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { IconCheck } from "@/components/icons";
import { subscribeTour, tourState } from "@/lib/premium-tour";
import { splitTitle, type WeekRow } from "@/lib/report-view";

/**
 * 이번 주 리포트 탭(2026-12-04 시안 report2, 사용자 '이번 주 리포트도 애널리스트가 작성, 스크롤이 길면 탭으로 분리'):
 * 이번 주(코스피 지난주 마감부터·이번 주 일정 상태 줄) / 일정 분석(일정 고르기 → 그 일정의 숫자·결과에 따라·딥리서치) / 수치로 보면 / 결과 기록.
 * 탭 내용은 서버가 그려 넘기고(근거 소식 링크 토큰·딥리서치는 서버에서만), 여기서는 보이는 탭·고른 일정만 바꾼다.
 * 이번 주 탭의 일정 줄을 누르면 일정 분석 탭에서 그 일정을 연다. Premium 혜택 보기 1단계(가려진 일정이 풀리는 장면)로 오면 일정 분석 탭부터.
 * 2026-12-07 가독성(캔버스 '맹고 이번 주 리포트 가독성 시안'): 줄 왼쪽 날짜는 작은 회색 '12/9'에 요일을 그 아래 가운데로, 제목은 이름(굵게)·관점(보통) 두 줄,
 * 줄마다 한 줄씩(넘치면 …, 사용자 '이렇게 줄 넘어가면 안돼'), 고르기 칸은 '12/9 수'
 */

/** 움직임 줄이기 */
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type AheadTab = "week" | "events" | "numbers" | "results";
const TABS: { key: AheadTab; label: string }[] = [
  { key: "week", label: "이번 주" },
  { key: "events", label: "일정 분석" },
  { key: "numbers", label: "수치로 보면" },
  { key: "results", label: "결과 기록" },
];

/** 줄·고르기 칸 왼쪽 날짜: '12/9'와 요일·'오늘' */
export interface DateMark {
  date: string;
  sub: string;
  today: boolean;
}

/** 일정 분석 탭에서 고를 일정 하나(서버가 그린 내용 panel) */
export interface EventPanel extends DateMark {
  k: number;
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
  rowValue = {},
  events,
  firstEvent,
  openEvent,
  numbers,
  results,
}: {
  /** 이번 주 탭 위(코스피 그래프) */
  weekTop?: ReactNode;
  /** 이번 주 탭 아래(관심사별로 보면) */
  weekBottom?: ReactNode;
  rows: WeekRow[];
  /** 줄 왼쪽 날짜 글(날짜 → { date, sub }) */
  rowDate: Record<string, DateMark>;
  /** 볼 숫자 값(서버가 증감 색까지 그린 것, 일정 차례 → 값) */
  rowValue?: Record<number, ReactNode>;
  events: EventPanel[];
  /** 처음 고른 일정(아직 지나지 않은 첫 일정) */
  firstEvent: number;
  /** 주소(?e=일정 차례)로 고른 일정: 일정 분석 탭에서 그 일정을 연다(오늘 화면 '이번 주 일정' 줄을 눌러 옴, 2026-12-09) */
  openEvent?: number;
  numbers: ReactNode;
  results: ReactNode;
}) {
  const linked = openEvent !== undefined && events.some((e) => e.k === openEvent);
  /** 고른 탭(아직 안 골랐으면 null) */
  const [chosen, setTab] = useState<AheadTab | null>(linked ? "events" : null);
  const [picked, setPicked] = useState(linked ? openEvent! : firstEvent);
  // 혜택 보기 1단계는 일정 분석의 가려졌던 일정이 풀리는 장면이라 그 탭부터 연다(components/premium/PremiumTour.tsx가 300ms 뒤 그 일정으로 내려 준다)
  const tour = useSyncExternalStore(
    subscribeTour,
    () => tourState()?.step === 1,
    () => false,
  );
  const tab: AheadTab = chosen ?? (tour ? "events" : "week");
  /** 옆 탭이 들어오는 쪽(오른쪽 탭이면 r: 오른쪽에서 들어온다). 처음 열 때는 움직이지 않는다 */
  const [enter, setEnter] = useState<"l" | "r" | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const go = (next: AheadTab) => {
    const from = TABS.findIndex((x) => x.key === tab);
    const to = TABS.findIndex((x) => x.key === next);
    if (from === to) return;
    setEnter(to > from ? "r" : "l");
    setTab(next);
    // 탭 줄이 화면 위로 지나가 있으면 탭 줄까지 올려 새 탭 처음부터 보이게, 고른 탭 이름이 탭 줄 밖이면 보이게
    const bar = tabsRef.current;
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
    document.getElementById(`ahead-tab-${next}`)?.scrollIntoView({ inline: "nearest", block: "nearest" });
  };
  // 좌우로 밀면 옆 탭으로(2026-12-04 사용자 '탭으로 나눴는데 좌우 스와이프가 안 된다' → 같은 날 '좌우로 밀면 탭 이동이 잘 안 돼').
  // 예전엔 내용 칸에서 손을 뗄 때만 보고(60px·세로의 1.5배) 아무 움직임이 없었고, 화면 전체에 걸린 앱 탭 넘기기(SwipePager)와 겹쳐
  // 내용 밖(남색 머리·짧은 탭 아래 빈 곳)에서 밀면 옆 메뉴로 넘어갔다. 이제 이 탭이 떠 있는 동안 리포트 화면(main) 어디서 밀든 이 탭 몫이고
  // (main에 data-no-swipe, 앱 탭은 아래 메뉴로), 내용이 손가락을 따라 밀리다가 화면 폭의 22%(최대 90px)를 넘기거나 빠르게 튕기면 옆 탭으로(덜 밀면 제자리로).
  // 맨 끝 탭에서는 4분의 1만 끌린다. 처음 10px에서 가로가 세로보다 크면 가로 손짓, 아니면 스크롤에 양보한다.
  // 가로로 스크롤하는 곳(일정 고르기 줄)·창(dialog)·입력 칸·떠 있는 플레이어에서 시작한 손짓은 그쪽 몫
  useEffect(() => {
    const main = tabsRef.current?.closest("main");
    const el = panelsRef.current;
    if (!main || !el) return;
    main.setAttribute("data-no-swipe", "");
    const order = TABS.findIndex((x) => x.key === tab);
    const neighbor = (dx: number) => TABS[order + (dx < 0 ? 1 : -1)];
    let d: { x: number; y: number; at: number; dx: number; side: boolean | null } | null = null;
    const skip = (t: Element) => {
      const own = t.closest("[data-no-swipe]");
      return (own && own !== main) || !!t.closest("dialog, input, textarea, select, [contenteditable='true'], [data-x-scroll]");
    };
    const onStart = (e: globalThis.TouchEvent) => {
      const t = e.touches[0];
      const target = e.target instanceof Element ? e.target : null;
      d = t && e.touches.length === 1 && target && !skip(target) ? { x: t.clientX, y: t.clientY, at: e.timeStamp, dx: 0, side: null } : null;
    };
    const onMove = (e: globalThis.TouchEvent) => {
      const t = e.touches[0];
      if (!d || !t) return;
      const dx = t.clientX - d.x;
      const dy = t.clientY - d.y;
      if (d.side === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        d.side = Math.abs(dx) > Math.abs(dy);
        if (!d.side) {
          d = null;
          return;
        }
      }
      d.dx = dx;
      el.style.transition = "none";
      el.style.transform = `translateX(${neighbor(dx) ? dx : dx / 4}px)`;
    };
    const onEnd = (e: globalThis.TouchEvent) => {
      const g = d;
      d = null;
      if (!g?.side) return;
      const next = neighbor(g.dx);
      const speed = Math.abs(g.dx) / Math.max(1, e.timeStamp - g.at);
      const far = Math.abs(g.dx) > Math.min(90, el.clientWidth * 0.22) || (speed > 0.45 && Math.abs(g.dx) > 30);
      if (!next || !far || reduced()) {
        el.style.transition = reduced() ? "none" : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "";
        if (next && far) go(next.key);
        return;
      }
      // 민 쪽으로 빠지며 흐려진 뒤 옆 탭이 반대쪽에서 미끄러져 들어온다(globals.css .tab-in-l·.tab-in-r)
      el.style.transition = "transform 150ms ease-in, opacity 150ms ease-in";
      el.style.transform = `translateX(${Math.sign(g.dx) * el.clientWidth * 0.3}px)`;
      el.style.opacity = "0";
      window.setTimeout(() => {
        el.style.transition = "none";
        el.style.transform = "";
        el.style.opacity = "";
        go(next.key);
      }, 140);
    };
    main.addEventListener("touchstart", onStart, { passive: true });
    main.addEventListener("touchmove", onMove, { passive: true });
    main.addEventListener("touchend", onEnd, { passive: true });
    main.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      main.removeEventListener("touchstart", onStart);
      main.removeEventListener("touchmove", onMove);
      main.removeEventListener("touchend", onEnd);
      main.removeEventListener("touchcancel", onEnd);
      main.removeAttribute("data-no-swipe");
    };
  });
  /** 보이는 탭이 들어올 때의 움직임 */
  const enterClass = (key: AheadTab) => (enter && tab === key ? (enter === "r" ? "tab-in-r" : "tab-in-l") : "");
  const open = (k: number) => {
    setPicked(k);
    go("events");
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
        ref={tabsRef}
        role="tablist"
        aria-label="리포트 나눠 보기"
        className="mt-1.5 flex scroll-mt-16 gap-5 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`ahead-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`ahead-panel-${t.key}`}
            onClick={() => go(t.key)}
            className={`h-[46px] shrink-0 text-[15.5px] tracking-[-0.02em] ${tab === t.key ? "font-extrabold text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "font-semibold text-sub"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div ref={panelsRef}>
        <div
          role="tabpanel"
          id="ahead-panel-week"
          aria-labelledby="ahead-tab-week"
          hidden={tab !== "week"}
          className={`pt-4 ${enterClass("week")}`}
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
                  const t = splitTitle(r.title);
                  const value = r.value !== undefined ? rowValue[r.k] : undefined;
                  return (
                    <li
                      key={r.k}
                      className="border-t border-line first:border-t-0"
                    >
                      <button
                        type="button"
                        onClick={() => open(r.k)}
                        className="grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 pb-3.5 pt-[13px] text-left"
                      >
                        {d && <DateCell d={d} />}
                        <span className="min-w-0">
                          <span className="block truncate text-[16.5px] font-extrabold leading-[1.35] tracking-[-0.035em]">
                            {t.name}
                          </span>
                          {t.angle && (
                            <span className="mt-px block truncate text-[14px] font-medium leading-[1.45] text-ink/72">
                              {t.angle}
                            </span>
                          )}
                          <span className="mt-1.5 line-clamp-2 break-keep text-[13.5px] font-semibold leading-[1.45] text-sub tabular-nums">
                            {r.sub}
                            {value && (
                              <b className={`font-extrabold text-ink ${r.sub ? "ml-1" : ""}`}>
                                {value}
                              </b>
                            )}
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
          className={`pt-3.5 ${enterClass("events")}`}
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
                    className={`flex min-w-[96px] max-w-[132px] shrink-0 flex-col items-start pb-2.5 pl-0.5 pr-3.5 pt-1 text-left ${on ? "shadow-[inset_0_-3px_0_var(--color-ink)]" : ""}`}
                  >
                    <b
                      className={`text-[14.5px] font-extrabold leading-[1.3] tabular-nums ${e.today ? "text-mango-deep" : on ? "text-ink" : "text-ink/62"}`}
                    >
                      {e.date}
                      <small className="ml-1 text-[13px] font-semibold">
                        {e.sub}
                      </small>
                    </b>
                    <span
                      className={`mt-0.5 flex max-w-full items-center gap-1 text-[14.5px] tracking-[-0.03em] ${on ? "font-extrabold text-ink" : "font-bold text-sub"}`}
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
          className={`pt-4 ${enterClass("numbers")}`}
        >
          {numbers}
        </div>
        <div
          role="tabpanel"
          id="ahead-panel-results"
          aria-labelledby="ahead-tab-results"
          hidden={tab !== "results"}
          className={`pt-4 ${enterClass("results")}`}
        >
          {results}
        </div>
      </div>
    </>
  );
}

/** 줄 왼쪽 날짜: 작은 회색 '12/9', 그 아래 가운데 요일(오늘은 '오늘', 망고). 결과 기록·수치 탭 줄도 같은 모양(AheadReport DateCell) */
export function DateCell({ d }: { d: DateMark }) {
  return (
    <span className={`flex flex-col items-center text-center leading-[1.35] tabular-nums ${d.today ? "text-mango-deep" : "text-sub"}`}>
      <b className="text-[12.5px] font-bold">{d.date}</b>
      <span className="text-[11.5px] font-medium">{d.sub}</span>
    </span>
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
