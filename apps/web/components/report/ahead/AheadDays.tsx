"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { IconCheck, IconChevronRight } from "@/components/icons";
import { CheckMark } from "@/components/today/issue/parts";
import { PhotoImg } from "@/components/ui/PhotoImg";
import { subscribeTour, tourState } from "@/lib/premium-tour";

/**
 * 이번 주 리포트, 날짜별(2026-12-10 캔버스 '맹고 이번 주 리포트 구성 시안' 4차, 사용자 '이걸로 앱에 구현해줘').
 * 위: 이번 주 한 줄(맞는 기사 사진이 있으면 사진 위에, 2026-12-10)과 한 주 줄기(요일 위에 그날 일정 이름, 오늘까지 망고 선, 결과 나온 날은 체크). 날짜를 넘겨도 그대로다.
 * 아래: 일정 있는 날짜 칸(내려도 화면 위에 붙는다) → 그날 페이지. 좌우로 밀거나 날짜 칸·줄기의 날을 누르면 옆 날짜로.
 * 사용자 흐름: '이번 주 전체 일정의 핵심 타이틀과 일자별 요약이 한 번 보이고, 날짜별로 상세 정보' → '상단은 이렇게(줄기), 좌우로 넘기면서 날짜별 상세'
 * → '일자별로 일정 안 탭(핵심·결과에 따라·수치로 보면·관련 소식)은 두어야지' → '월별 밑에 수치는 빼도 돼, 어떤 일정인지만' → '날짜가 중복되어 나와, 타이틀이 위로'.
 * 예전(2026-12-04~12-10) 남색 '이번 주 한 줄' + 탭 넷(이번 주·일정 분석·수치로 보면·결과 기록)을 이것으로 바꿨다.
 */

/** 움직임 줄이기 */
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 리포트 맨 위 제목 뒤 기사 사진(AheadReport headOf). page는 사진이 나온 일정의 날짜 페이지(없으면 누를 수 없다) */
export interface HeadPhoto {
  url: string;
  source: string;
  k: number;
  page: number | null;
  name: string;
}

/** 일정 하나로 내린다(그 일정 머리가 날짜 칸 바로 아래에 오게, 일정의 scroll-mt) */
function scrollToEvent(k: number) {
  document.querySelector(`[data-event="${k}"]`)?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
}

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
  head,
  days,
  pages,
  initial,
  openEvent,
  after,
}: {
  headline: string;
  /** 제목 뒤에 깔 기사 사진(제목과 맞는 사진이 없으면 없다: 사진 없이 제목만) */
  head?: HeadPhoto;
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

  // 머리 사진을 누르면 그 일정으로: 다른 날짜면 그 날짜를 펼친 뒤(at이 바뀐 다음) 내린다
  const jumpRef = useRef<number | null>(null);
  const openHead = () => {
    if (!head || head.page === null) return;
    document.getElementById(`${uid}-day-${head.page}`)?.scrollIntoView({ inline: "nearest", block: "nearest" });
    if (head.page === at) return scrollToEvent(head.k);
    jumpRef.current = head.k;
    setEnter(head.page > at ? "r" : "l");
    setAt(head.page);
  };
  useEffect(() => {
    const k = jumpRef.current;
    if (k === null) return;
    jumpRef.current = null;
    scrollToEvent(k);
  }, [at]);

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
      <section aria-labelledby="report-sum" data-tour="report-week" className={head ? "pt-3" : "pt-4"}>
        {head ? (
          // 맨 위 제목 + 관련 기사 사진(2026-12-10 사용자 '상단 메인 타이틀에 어울리는 이미지도 해당 관련 기사 이미지로'): 오늘 화면 머리 A와 같은 꼴.
          // 사진을 화면 폭 가득, 오른쪽 위 사진 출처, 아래에 흰 제목(얇은 망고 밑줄). 사진 전체가 그 일정으로 가는 버튼이고 글자는 그 위에 얹는다.
          // 제목을 왼쪽 위로 올려 봤다가 되돌렸다(2026-12-10 사용자 '응 리포트도 왼쪽 위로 맞춰줘' → 화면 보고 '아니다 위치는 예전처럼해줘')
          <div className="relative -mx-5 h-[248px] overflow-hidden bg-[#1F2340] text-white lg:mx-0 lg:rounded-3xl">
            <PhotoImg src={head.url} size="card" className="absolute inset-0 size-full" />
            <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,13,16,0.35)_0%,rgba(12,13,16,0.05)_32%,rgba(12,13,16,0.55)_62%,rgba(12,13,16,0.86)_100%)]" />
            {head.page !== null && <button type="button" onClick={openHead} aria-label={`${head.name || "이 일정"} 보기`} className="absolute inset-0 [--color-focus:#FFC23D]" />}
            {head.source && <p className="pointer-events-none absolute right-3 top-3.5 max-w-[60%] truncate text-[12px] font-semibold text-white/90 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]">사진: {head.source}</p>}
            <div className="pointer-events-none absolute inset-x-5 bottom-[18px] flex items-end gap-2">
              <h2 id="report-sum" className="min-w-0 flex-1 break-keep text-[23px] font-extrabold leading-[1.42] tracking-[-0.045em] text-balance [text-shadow:0_1px_8px_rgba(12,13,16,0.35)]">
                <span className="photo-mark">{headline}</span>
              </h2>
              {head.page !== null && <IconChevronRight className="mb-1.5 size-5 shrink-0 text-white/75 [stroke-width:2.4]" />}
            </div>
          </div>
        ) : (
          <h2 id="report-sum" className="break-keep text-[22px] font-extrabold leading-[1.42] tracking-[-0.045em] text-balance">
            {headline}
          </h2>
        )}
        <ol aria-label="이번 주 일정 흐름" className="mt-5 grid grid-cols-7">
          {days.map((x, i) => {
            const node = x.done ? (
              <CheckMark className="relative size-[18px]" />
            ) : x.page !== null ? (
              <i className={`relative block size-3.5 rounded-full ${x.today ? "bg-mango-dark shadow-[0_0_0_3px_rgba(255,194,61,0.35)]" : "border-2 border-line-dark bg-paper"}`} />
            ) : x.today ? (
              <i className="relative block size-[9px] rounded-full bg-mango-dark" />
            ) : x.past ? (
              <i className="relative block size-[7px] rounded-full bg-mango-dark" />
            ) : (
              <i className="relative block size-[5px] rounded-full bg-line-dark" />
            );
            const inner = (
              <>
                <span className="flex w-full flex-col items-center justify-end pb-1 text-[12px] font-bold leading-[1.3]" style={{ height: labelLines ? labelLines * 15.6 + 4 : 4 }}>
                  {x.labels.map((l) => (
                    <span key={l} className="max-w-full truncate px-0.5">
                      {l}
                    </span>
                  ))}
                </span>
                <span aria-hidden="true" className="relative flex h-[18px] w-full items-center justify-center">
                  {i > 0 && <i className={`absolute left-0 right-1/2 top-[7.5px] h-[3px] ${i <= lit ? "bg-mango-dark" : "bg-line"}`} />}
                  {i < days.length - 1 && <i className={`absolute left-1/2 right-0 top-[7.5px] h-[3px] ${i < lit ? "bg-mango-dark" : "bg-line"}`} />}
                  {node}
                </span>
                <span className={`mt-1.5 text-[13px] ${x.today ? "font-extrabold text-mango-deep" : x.page !== null && !x.past ? "font-bold text-ink" : "font-bold text-sub"}`}>
                  {x.today ? "오늘" : x.name}
                </span>
                {x.done && <span className="sr-only">결과 나옴</span>}
              </>
            );
            return (
              <li key={x.date} aria-current={x.today ? "date" : undefined} className="flex min-w-0 flex-col items-center">
                {x.page !== null ? (
                  <button type="button" onClick={() => go(x.page!, true)} aria-label={`${x.today ? "오늘" : `${x.name}요일`} ${x.labels.join(", ")} 자세히 보기`} className="flex w-full flex-col items-center text-ink">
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

      {/* 날짜 칸이 붙기 전 자리(날짜를 바꾸면 여기까지 올린다). 화면 위 막대(58px) 아래에 붙는다 */}
      <div ref={anchorRef} aria-hidden="true" className="mt-6 scroll-mt-[calc(58px+env(safe-area-inset-top))] lg:scroll-mt-0" />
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
                className={`flex min-w-[96px] flex-1 shrink-0 flex-col items-center gap-[3px] px-1 pb-3 pt-[11px] ${on ? "shadow-[inset_0_-3px_0_var(--color-ink)]" : ""}`}
              >
                <span className={`text-[16px] tracking-[-0.03em] tabular-nums ${p.today ? "text-mango-deep" : on ? "text-ink" : "text-sub"} ${on ? "font-black" : "font-bold"}`}>
                  {p.label} <span className={`text-[13.5px] ${on ? "font-extrabold" : "font-semibold"}`}>{p.sub}</span>
                </span>
                <span className={`flex max-w-full items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] ${on ? "font-bold text-ink/72" : "font-semibold text-sub"}`}>
                  {p.shorts.map((s) => (
                    <span key={s.name} className="inline-flex min-w-0 items-center gap-[3px]">
                      {s.done && (
                        <>
                          <IconCheck className="size-[11px] shrink-0 text-mango-dark [stroke-width:3.2]" />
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
 * 일정 하나의 탭(핵심·결과에 따라·수치로 보면·관련 소식, 2026-12-10 사용자 '일자별로 이거 나오는건 냅둬야지'). 내용은 서버가 그린 것, 여기서는 보이는 탭만 바꾼다.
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
      <div role="tablist" aria-label={`${name} 나눠 보기`} className="mt-3 flex gap-[18px] overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${uid}-${t.key}`}
            aria-selected={cur === t.key}
            aria-controls={`${uid}-${t.key}-panel`}
            onClick={() => setChosen(t.key)}
            className={`h-11 shrink-0 text-[15px] tracking-[-0.02em] ${cur === t.key ? "font-extrabold text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "font-semibold text-sub"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${uid}-${t.key}-panel`} aria-labelledby={`${uid}-${t.key}`} hidden={cur !== t.key} className="pt-4">
          {t.content}
        </div>
      ))}
    </>
  );
}
