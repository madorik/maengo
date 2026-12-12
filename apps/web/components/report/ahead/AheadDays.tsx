"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { IconCheck } from "@/components/icons";
import { CheckMark } from "@/components/today/issue/parts";
import { Phrases } from "@/components/ui/Phrases";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { WeekStep, type WeekNav } from "../WeekStep";
import { subscribeTour, tourState } from "@/lib/premium-tour";

/**
 * 이번 주 리포트, 날짜별(2026-12-10 캔버스 '맹고 이번 주 리포트 구성 시안' 4차, 사용자 '이걸로 앱에 구현해줘').
 * 위: 제목 '이번 주 리포트'와 이번 주 한 줄, 기간과 주 넘기기(< >), 한 주 줄기(요일 위에 그날 일정 이름, 오늘까지 망고 선, 결과 나온 날은 체크). 날짜를 넘겨도 그대로다.
 * 아래: 일정 있는 날짜 칸(내려도 화면 위에 붙는다) → 그날 페이지. 좌우로 밀거나 날짜 칸·줄기의 날을 누르면 옆 날짜로.
 * 사용자 흐름: '이번 주 전체 일정의 핵심 타이틀과 일자별 요약이 한 번 보이고, 날짜별로 상세 정보' → '상단은 이렇게(줄기), 좌우로 넘기면서 날짜별 상세'
 * → '일자별로 일정 안 탭(핵심·결과에 따라·수치로 보면·관련 소식)은 두어야지' → '월별 밑에 수치는 빼도 돼, 어떤 일정인지만' → '날짜가 중복되어 나와, 타이틀이 위로'.
 * 예전(2026-12-04~12-10) 남색 '이번 주 한 줄' + 탭 넷(이번 주·일정 분석·수치로 보면·결과 기록)을 이것으로 바꿨다.
 */

/** 움직임 줄이기 */
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 줄기 하루 */
export interface DayDot {
  date: string;
  /** '월'~'일' */
  name: string;
  past: boolean;
  today: boolean;
  /** 요일 위에 쓰는 그날 일정의 짧은 이름(둘까지, 셋 이상이면 둘째 자리에 '외 n') */
  labels: string[];
  /** 그날 일정 중 결과가 나온 게 있다 */
  done: boolean;
  /** 그날 페이지 차례(일정 없는 날은 null) */
  page: number | null;
}

/** 날짜 페이지 하나 */
export interface DayPage {
  date: string;
  /** '12/9' */
  label: string;
  /** 요일 또는 '오늘' */
  sub: string;
  today: boolean;
  /** 날짜 칸 아래 그날 일정의 짧은 이름(결과 나온 일정은 체크) */
  shorts: { name: string; done: boolean }[];
  /** 그날 일정(서버가 그린 것) */
  content: ReactNode;
}

export function AheadDays({
  headline,
  nav,
  days,
  pages,
  initial,
  openEvent,
  after,
}: {
  headline: string;
  /** 주 넘기기: 기간('12/7 – 12/13')과 이전·다음 주. 한 주 줄기 위에 < >로 */
  nav?: WeekNav;
  days: DayDot[];
  pages: DayPage[];
  /** 처음 펼칠 날짜 페이지(고른 일정의 날 → 아직 지나지 않은 첫 날) */
  initial: number;
  /** 주소(?e=)로 고른 일정: 그날 둘째 이후 일정이면 그 일정까지 내려 준다(오늘 화면 '이번 주 일정' 줄, 2026-12-09) */
  openEvent?: number;
  /** 날짜 페이지 아래 늘 보이는 것(지난주 일정 결과) */
  after?: ReactNode;
}) {
  const [at, setAt] = useState(Math.min(initial, Math.max(0, pages.length - 1)));
  /** 옆 날짜가 들어오는 쪽(오른쪽 날짜면 r). 처음 열 때는 움직이지 않는다 */
  const [enter, setEnter] = useState<"l" | "r" | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  /** 날짜 칸 위(붙기 전 자리)로 올린다: always면 늘(줄기에서 누름), 아니면 이미 지나 내려가 있을 때만(새 날짜 처음부터 보이게) */
  const toTop = (always: boolean) => {
    const a = anchorRef.current;
    if (!a) return;
    const stick = Number.parseFloat(getComputedStyle(a).scrollMarginTop) || 0;
    if (always || a.getBoundingClientRect().top < stick) a.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  };
  const go = (next: number, always = false) => {
    if (next < 0 || next >= pages.length) return;
    if (next !== at) {
      setEnter(next > at ? "r" : "l");
      setAt(next);
    }
    toTop(always);
    document.getElementById(`${uid}-day-${next}`)?.scrollIntoView({ inline: "nearest", block: "nearest" });
  };

  // 주소로 고른 일정이 그날 둘째 이후면 그 일정까지(첫 일정은 날짜 칸 바로 아래라 그대로 보인다)
  useEffect(() => {
    if (openEvent === undefined) return;
    const el = document.querySelector(`[data-event="${openEvent}"]`);
    if (el && el.previousElementSibling) el.scrollIntoView({ block: "start" });
  }, [openEvent]);

  // 좌우로 밀면 옆 날짜로(예전 탭 넘기기와 같은 손짓, 2026-12-04 '좌우로 밀면 탭 이동이 잘 안 돼'에서 다듬은 것): 리포트 화면(main) 어디서 밀든 이 몫이고
  // (main에 data-no-swipe, 앱 탭은 아래 메뉴로), 내용이 손가락을 따라 밀리다가 화면 폭의 22%(최대 90px)를 넘기거나 빠르게 튕기면 옆 날짜로(덜 밀면 제자리로).
  // 맨 끝 날짜에서는 4분의 1만 끌린다. 처음 10px에서 가로가 세로보다 크면 가로 손짓, 아니면 스크롤에 양보한다.
  // 가로로 스크롤하는 곳(날짜가 많아 넘치는 날짜 칸)·창(dialog)·입력 칸·떠 있는 플레이어에서 시작한 손짓은 그쪽 몫
  useEffect(() => {
    const el = panelsRef.current;
    const main = el?.closest("main");
    if (!main || !el) return;
    main.setAttribute("data-no-swipe", "");
    const neighbor = (dx: number) => {
      const n = at + (dx < 0 ? 1 : -1);
      return n >= 0 && n < pages.length ? n : null;
    };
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
      el.style.transform = `translateX(${neighbor(dx) !== null ? dx : dx / 4}px)`;
    };
    const onEnd = (e: globalThis.TouchEvent) => {
      const g = d;
      d = null;
      if (!g?.side) return;
      const next = neighbor(g.dx);
      const speed = Math.abs(g.dx) / Math.max(1, e.timeStamp - g.at);
      const far = Math.abs(g.dx) > Math.min(90, el.clientWidth * 0.22) || (speed > 0.45 && Math.abs(g.dx) > 30);
      if (next === null || !far || reduced()) {
        el.style.transition = reduced() ? "none" : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "";
        if (next !== null && far) go(next);
        return;
      }
      // 민 쪽으로 빠지며 흐려진 뒤 옆 날짜가 반대쪽에서 미끄러져 들어온다(globals.css .tab-in-l·.tab-in-r)
      el.style.transition = "transform 150ms ease-in, opacity 150ms ease-in";
      el.style.transform = `translateX(${Math.sign(g.dx) * el.clientWidth * 0.3}px)`;
      el.style.opacity = "0";
      window.setTimeout(() => {
        el.style.transition = "none";
        el.style.transform = "";
        el.style.opacity = "";
        go(next);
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

  const todayAt = days.findIndex((x) => x.today);
  // 지난 리포트면 줄기 전체가 지난 선, 앞 리포트면 전체가 앞 선
  const lit = todayAt >= 0 ? todayAt : days.every((x) => x.past) ? days.length : -1;
  const labelLines = Math.min(2, Math.max(0, ...days.map((x) => x.labels.length)));
  // 날짜가 넷 이상이면 칸이 넘쳐 가로로 스크롤한다(그때 날짜 칸에서 시작한 손짓은 스크롤 몫)
  const many = pages.length > 3;

  return (
    <>
      {/* 남색 머리(2026-12-12 10안, 사용자 '10안으로 진행해'. 브리핑 4안과 같은 말씨): 망고 작은 줄 '이번 주 리포트'(왕관은 Premium 기능 표시) → 흰 큰 제목(30px, 망고 밑줄)
          → 기간과 주 넘기기 → 한 주 줄기까지 남색 안에. 날짜 칸부터 흰 바탕. 남색은 밝기 설정과 상관없이 같다. 리포트 화면 맨 위면 머리말에 붙는다.
          맨 위 기사 사진(대문)은 넣어 봤다가 뺐다(2026-12-10 사용자 '아니다 이번주 리포트에 대문이미지는 넣지말자, 본문 보는게 너무 어렵다') */}
      <section
        aria-labelledby="report-sum"
        data-tour="report-week"
        className="-mx-5 bg-[#1F2340] px-5 pb-[18px] pt-6 text-white [--color-focus:#FFC23D] [div:first-child>&]:-mt-3.5 lg:mx-0 lg:rounded-3xl lg:px-7 lg:[div:first-child>&]:mt-0"
      >
        <h1 className="flex items-center gap-1.5 text-[13.5px] font-extrabold text-mango">
          <PremiumBadge className="[&_svg]:size-5" />
          이번 주 리포트
        </h1>
        {/* 줄은 뜻 덩어리 사이에서만, 그 가운데 두 줄 길이가 고른 곳에서(Phrases, 2026-12-10 '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로') */}
        <h2 id="report-sum" className="mt-2.5 break-keep text-[30px] font-black leading-[1.4] tracking-[-0.045em] text-balance">
          <span className="photo-mark">
            <Phrases text={headline} />
          </span>
        </h2>
        {/* 기간과 주 넘기기(2026-12-10 사용자 '기간은 밑에 일정 표에 < > 이렇게 주 단위로 이동할 수 있게 해주자'): 예전엔 맨 위 제목 줄 오른쪽 끝 알약이었다 */}
        {nav && (
          <div className="mt-5 flex items-center justify-between border-t border-white/16 pt-2.5">
            <WeekStep to={nav.prev} label="지난주 리포트" dir="prev" navy />
            <p className="text-[17px] font-extrabold tabular-nums tracking-[-0.01em]">
              <span aria-hidden="true">{nav.label}</span>
              <span className="sr-only">{nav.sr}</span>
            </p>
            <WeekStep to={nav.next} label="다음 주 리포트" dir="next" navy />
          </div>
        )}
        <ol aria-label="이번 주 일정 흐름" className={`${nav ? "mt-2" : "mt-5 border-t border-white/16 pt-3"} grid grid-cols-7`}>
          {days.map((x, i) => {
            // 남색 위(10안): 지난 선·점은 망고, 앞 선은 흐린 흰, 일정 있는 날은 속이 남색인 흰 테 동그라미, 결과 나온 날은 망고 체크
            const node = x.done ? (
              <CheckMark className="relative size-[22px]" />
            ) : x.page !== null ? (
              <i className={`relative block size-4 rounded-full ${x.today ? "bg-mango shadow-[0_0_0_3px_rgba(255,194,61,0.35)]" : "border-[2.5px] border-[#CECFD5] bg-[#1F2340]"}`} />
            ) : x.today ? (
              <i className="relative block size-3 rounded-full bg-mango" />
            ) : x.past ? (
              <i className="relative block size-2 rounded-full bg-mango" />
            ) : (
              <i className="relative block size-1.5 rounded-full bg-white/30" />
            );
            const inner = (
              <>
                <span className="flex w-full flex-col items-center justify-end pb-1 text-[12.5px] font-bold leading-[1.3] text-[#DFE1EA]" style={{ height: labelLines ? labelLines * 16.25 + 4 : 4 }}>
                  {x.labels.map((l) => (
                    <span key={l} className="max-w-full truncate px-0.5">
                      {l}
                    </span>
                  ))}
                </span>
                <span aria-hidden="true" className="relative flex h-[22px] w-full items-center justify-center">
                  {i > 0 && <i className={`absolute left-0 right-1/2 top-[9.5px] h-[3px] ${i <= lit ? "bg-mango" : "bg-white/22"}`} />}
                  {i < days.length - 1 && <i className={`absolute left-1/2 right-0 top-[9.5px] h-[3px] ${i < lit ? "bg-mango" : "bg-white/22"}`} />}
                  {node}
                </span>
                <span className={`mt-1.5 text-[14px] ${x.today ? "font-extrabold text-mango" : x.page !== null && !x.past ? "font-bold text-white" : "font-semibold text-[#CECFD5]"}`}>
                  {x.today ? "오늘" : x.name}
                </span>
                {x.done && <span className="sr-only">결과 나옴</span>}
              </>
            );
            return (
              <li key={x.date} aria-current={x.today ? "date" : undefined} className="flex min-w-0 flex-col items-center">
                {x.page !== null ? (
                  <button type="button" onClick={() => go(x.page!, true)} aria-label={`${x.today ? "오늘" : `${x.name}요일`} ${x.labels.join(", ")} 자세히 보기`} className="flex w-full flex-col items-center text-white">
                    {inner}
                  </button>
                ) : (
                  inner
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {/* 날짜 칸이 붙기 전 자리(날짜를 바꾸면 여기까지 올린다). 화면 위 막대(58px) 아래에 붙는다. 10안부터 남색 머리 바로 아래(넓은 화면은 둥근 판이라 띄운다) */}
      <div ref={anchorRef} aria-hidden="true" className="scroll-mt-[calc(58px+env(safe-area-inset-top))] lg:mt-6 lg:scroll-mt-0" />
      {pages.length > 0 && (
        <div
          role="tablist"
          aria-label="날짜별로 보기"
          data-x-scroll={many ? "" : undefined}
          className="sticky top-[calc(58px+env(safe-area-inset-top))] z-10 -mx-5 flex overflow-x-auto border-b border-line bg-paper px-3 [scrollbar-width:none] lg:top-0 [&::-webkit-scrollbar]:hidden"
        >
          {pages.map((p, i) => {
            const on = i === at;
            return (
              <button
                key={p.date}
                type="button"
                role="tab"
                id={`${uid}-day-${i}`}
                aria-selected={on}
                aria-controls={`${uid}-page-${i}`}
                onClick={() => go(i)}
                className={`flex min-w-[96px] flex-1 shrink-0 flex-col items-center gap-1 px-1 pb-3 pt-3.5 ${on ? "shadow-[inset_0_-3px_0_var(--color-ink)]" : ""}`}
              >
                <span className={`text-[18px] tracking-[-0.03em] tabular-nums ${p.today ? "text-mango-deep" : on ? "text-ink" : "text-sub"} ${on ? "font-black" : "font-bold"}`}>
                  {p.label} <span className={`text-[13.5px] ${on ? "font-extrabold" : "font-semibold"}`}>{p.sub}</span>
                </span>
                <span className={`flex max-w-full items-center gap-2 overflow-hidden whitespace-nowrap text-[13.5px] ${on ? "font-extrabold text-ink" : "font-semibold text-sub"}`}>
                  {p.shorts.map((s) => (
                    <span key={s.name} className="inline-flex min-w-0 items-center gap-[3px]">
                      {s.done && (
                        <>
                          <IconCheck className="size-[13px] shrink-0 text-mango-dark [stroke-width:3.2]" />
                          <span className="sr-only">결과 나옴</span>
                        </>
                      )}
                      <span className="truncate">{s.name}</span>
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div ref={panelsRef}>
        {pages.map((p, i) => (
          <div
            key={p.date}
            role="tabpanel"
            id={`${uid}-page-${i}`}
            aria-labelledby={`${uid}-day-${i}`}
            hidden={i !== at}
            className={enter && i === at ? (enter === "r" ? "tab-in-r" : "tab-in-l") : ""}
          >
            {p.content}
          </div>
        ))}
        {!pages.length && <p className="border-t border-line py-6 text-center text-[14px] font-medium text-sub">이번 주에 볼 일정이 아직 없어요.</p>}
      </div>
      {after}
    </>
  );
}

/**
 * 일정 하나의 탭(핵심·결과에 따라·수치로 보면, 2026-12-10 사용자 '일자별로 이거 나오는건 냅둬야지'). 내용은 서버가 그린 것, 여기서는 보이는 탭만 바꾼다.
 * 넷째 탭 '관련 소식'은 2026-12-12 없애고 핵심 아래 '관련 기사'로 옮겼다(AheadReport).
 * 내용이 없는 탭은 서버가 빼서 넘긴다. Premium 혜택 보기 1단계(가려졌던 일정이 풀리는 장면)엔 풀리는 칸(tourTab)부터
 */
export function EventTabs({ name, tabs, tourTab }: { name: string; tabs: { key: string; label: string; content: ReactNode }[]; tourTab?: string }) {
  const tour = useSyncExternalStore(
    subscribeTour,
    () => tourState()?.step === 1,
    () => false,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const uid = useId();
  const cur = chosen ?? (tour && tourTab && tabs.some((t) => t.key === tourTab) ? tourTab : tabs[0]?.key);
  if (!tabs.length) return null;
  return (
    <>
      <div role="tablist" aria-label={`${name} 나눠 보기`} className="mt-4 flex gap-[22px] overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${uid}-${t.key}`}
            aria-selected={cur === t.key}
            aria-controls={`${uid}-${t.key}-panel`}
            onClick={() => setChosen(t.key)}
            className={`h-[46px] shrink-0 text-[16px] tracking-[-0.02em] ${cur === t.key ? "font-extrabold text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "font-semibold text-sub"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${uid}-${t.key}-panel`} aria-labelledby={`${uid}-${t.key}`} hidden={cur !== t.key} className="pt-5">
          {t.content}
        </div>
      ))}
    </>
  );
}
