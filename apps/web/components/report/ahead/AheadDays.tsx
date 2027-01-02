"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { CheckMark } from "@/components/today/issue/parts";
import { Phrases } from "@/components/ui/Phrases";
import { IconChevronRight } from "@/components/icons";
import { WeekStep, type WeekNav } from "../WeekStep";

/**
 * 이번 주 리포트, 날짜별(2026-12-10 캔버스 '맹고 이번 주 리포트 구성 시안' 4차, 사용자 '이걸로 앱에 구현해줘').
 * 위: 제목 '이번 주 리포트'와 이번 주 한 줄, 기간과 주 넘기기(< >). 날짜를 넘겨도 그대로다.
 * 아래: 일정 있는 날짜 칸(내려도 화면 위에 붙는다) → 그날 페이지. 좌우로 밀거나 날짜 칸을 누르면 옆 날짜로.
 * 사용자 흐름: '이번 주 전체 일정의 핵심 타이틀과 일자별 요약이 한 번 보이고, 날짜별로 상세 정보' → '상단은 이렇게(줄기), 좌우로 넘기면서 날짜별 상세'
 * → '일자별로 일정 안 탭(핵심·결과에 따라·수치로 보면·관련 소식)은 두어야지' → '월별 밑에 수치는 빼도 돼, 어떤 일정인지만' → '날짜가 중복되어 나와, 타이틀이 위로'.
 * 예전(2026-12-04~12-10) 남색 '이번 주 한 줄' + 탭 넷(이번 주·일정 분석·수치로 보면·결과 기록)을 이것으로 바꿨다.
 * 날짜 칸만(2026-12-19 사용자 시안 B2 '날짜 칸만' 고름): 같은 일정을 한 주 줄기와 날짜 칸이 두 번 보여 줘서 줄기를 없애고 날짜 칸을 길잡이 하나로 했다.
 * 칸은 일정 있는 날만, 두 줄('12/15 화' 위·일정 이름 아래, 2026-12-26 점검 전엔 아래 줄이 요일이었다), 결과 나온 날은 이름 옆 망고 체크, 고른 날은 밑줄. 붙는 높이는 62px(예전 줄기 78 + 날짜 칸 78이 화면의 32%를 가렸다)
 */

/** 움직임 줄이기 */
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 날짜 페이지 하나 */
export interface DayPage {
  date: string;
  /** '12/9' */
  label: string;
  /** '월'~'일' */
  weekday: string;
  /** 그날 첫 일정의 짧은 이름('일본은행', 2026-12-26: 요일만으론 무슨 날인지 몰랐다) */
  name: string;
  today: boolean;
  /** 그날 일정 중 결과가 나온 게 있다(요일 옆 망고 체크) */
  done: boolean;
  /** 그날 일정(서버가 그린 것) */
  content: ReactNode;
}

/** 이번 주 승부처(2026-12-27): 머리에서 누르면 그날로 */
export interface KeyDay {
  /** pages 차례 */
  page: number;
  /** '1/1 금 오전 9시' */
  when: string;
  /** '한국 수출' */
  name: string;
  done: boolean;
}

export function AheadDays({
  headline,
  keyDay,
  nav,
  pages,
  initial,
  openEvent,
  after,
}: {
  headline: string;
  keyDay?: KeyDay;
  /** 주 넘기기: 기간('12/7 – 12/13')과 이전·다음 주. 남색 머리 아래 < >로 */
  nav?: WeekNav;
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

  /** 날짜 칸 위(붙기 전 자리)로 올린다: 이미 지나 내려가 있을 때만(새 날짜 처음부터 보이게). 줄기를 없애(2026-12-19 시안 B2) 늘 올리던 길은 없다 */
  const toTop = () => {
    const a = anchorRef.current;
    if (!a) return;
    const stick = Number.parseFloat(getComputedStyle(a).scrollMarginTop) || 0;
    if (a.getBoundingClientRect().top < stick) a.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  };
  const go = (next: number, by: "tap" | "swipe" | "key") => {
    if (next < 0 || next >= pages.length) return;
    if (next !== at) {
      track("report_day", { kind: by, step: next + 1 });
      setEnter(next > at ? "r" : "l");
      setAt(next);
    }
    toTop();
    document.getElementById(`${uid}-day-${next}`)?.scrollIntoView({ inline: "nearest", block: "nearest" });
  };

  // 주소로 고른 일정이 그날 둘째 이후면 그 일정까지(첫 일정은 날짜 칸 바로 아래라 그대로 보인다)
  useEffect(() => {
    if (openEvent === undefined) return;
    const el = document.querySelector(`[data-event="${openEvent}"]`);
    if (el && el.previousElementSibling) el.scrollIntoView({ block: "start" });
  }, [openEvent]);

  // 날짜 칸이 넘치면 처음 펼친 날이 보이게 민다(화면은 위아래로 움직이지 않는다)
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const on = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
    // 처음 한 번만
  }, []);

  // 측정(2026-12-26): '결과에 따라'를 읽었는지(그 칸이 화면에 1초 넘게 반쯤 보이면 일정마다 한 번)
  const readPaths = useRef(new Set<string>());
  useEffect(() => {
    const root = panelsRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const timers = new Map<Element, number>();
    const seen = new IntersectionObserver(
      (list) => {
        for (const x of list) {
          window.clearTimeout(timers.get(x.target));
          const key = x.target.closest<HTMLElement>("[data-event]")?.dataset.event ?? "";
          if (!x.isIntersecting || readPaths.current.has(key)) continue;
          timers.set(
            x.target,
            window.setTimeout(() => {
              readPaths.current.add(key);
              track("report_paths", { kind: (x.target as HTMLElement).dataset.reportPaths, step: Number(key) + 1 });
            }, 1000),
          );
        }
      },
      { threshold: 0.5 },
    );
    root.querySelectorAll("[data-report-paths]").forEach((el) => seen.observe(el));
    return () => {
      seen.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [at]);
  /** 관련 기사를 누름: kind result(결과 기사)·news */
  const onNews = (e: MouseEvent) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-report-news]") : null;
    if (a) track("report_news", { kind: a.dataset.reportNews });
  };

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
        if (next !== null && far) go(next, "swipe");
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
        go(next, "swipe");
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

  // 날짜가 넷부터는 이름이 들어가 칸이 넘칠 수 있다: 가로로 스크롤한다(그때 날짜 칸에서 시작한 손짓은 스크롤 몫). 셋까지는 칸이 폭을 나눠 가진다
  const many = pages.length > 3;

  return (
    <>
      {/* 남색 머리(2026-12-12 10안, 사용자 '10안으로 진행해'. 브리핑 4안과 같은 말씨): 망고 작은 줄 '이번 주 리포트'(왕관은 2026-12-26 시안에서 뺐다) → 흰 큰 제목(30px, 망고 밑줄)
          → 기간과 주 넘기기까지 남색 안에. 날짜 칸부터 흰 바탕. 남색은 밝기 설정과 상관없이 같다. 리포트 화면 맨 위면 머리말에 붙는다.
          한 주 줄기는 뺐다(2026-12-19 사용자 시안 B2 '날짜 칸만' 고름: 날짜 칸과 같은 일정을 두 번 보여 줘 읽는 자리를 가렸다).
          기능 안내(data-tour)는 날짜 칸이 짚는다. 날짜 칸이 없을 때(일정이 아직 없을 때)만 이 머리가 대신한다
          맨 위 기사 사진(대문)은 넣어 봤다가 뺐다(2026-12-10 사용자 '아니다 이번주 리포트에 대문이미지는 넣지말자, 본문 보는게 너무 어렵다') */}
      <section
        aria-labelledby="report-sum"
        data-tour={pages.length ? undefined : "report-week"}
        className="-mx-5 bg-[#1F2340] px-5 pb-[18px] pt-6 text-white [--color-focus:#FFC23D] [div:first-child>&]:-mt-3.5 lg:mx-0 lg:rounded-3xl lg:px-7 lg:[div:first-child>&]:mt-0"
      >
        <h1 className="text-[13.5px] font-extrabold text-mango">이번 주 경제 일정</h1>
        {/* 줄은 뜻 덩어리 사이에서만, 그 가운데 두 줄 길이가 고른 곳에서(Phrases, 2026-12-10 '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로') */}
        <h2 id="report-sum" className="mt-2.5 break-keep text-[30px] font-black leading-[1.4] tracking-[-0.045em] text-balance">
          <span className="photo-mark">
            <Phrases text={headline} />
          </span>
        </h2>
        {/* 이번 주 승부처 한 줄(2026-12-27 이번 주 일정 검토 4번): 일곱 일정이 같은 크기라 무엇부터 볼지 몰랐다. 누르면 그날로 */}
        {keyDay && (
          <button type="button" onClick={() => go(keyDay.page, "key")} className="mt-3.5 flex min-h-11 w-full items-center gap-2.5 text-left text-[16px] tracking-[-0.03em] text-white">
            <b className="shrink-0 font-extrabold text-mango">승부처</b>
            <span className="min-w-0 flex-1 truncate font-bold tabular-nums">{`${keyDay.when} ${keyDay.name}`}</span>
            {keyDay.done && <span className="shrink-0 text-[14px] font-bold text-white/75">결과 나옴</span>}
            <IconChevronRight className="size-5 shrink-0 text-white/60" />
          </button>
        )}
        {/* 기간과 주 넘기기(2026-12-10 사용자 '기간은 밑에 일정 표에 < > 이렇게 주 단위로 이동할 수 있게 해주자'): 예전엔 맨 위 제목 줄 오른쪽 끝 알약이었다 */}
        {nav && (
          <div className={`${keyDay ? "mt-1.5" : "mt-[18px]"} flex items-center justify-between border-t border-white/16 pt-1`}>
            <WeekStep to={nav.prev} label="지난주 일정" dir="prev" navy />
            <p className="text-[17px] font-extrabold tabular-nums tracking-[-0.01em]">
              <span aria-hidden="true">{nav.label}</span>
              <span className="sr-only">{nav.sr}</span>
            </p>
            <WeekStep to={nav.next} label="다음 주 일정" dir="next" navy />
          </div>
        )}
      </section>

      {/* 날짜 칸이 붙기 전 자리(날짜를 바꾸면 여기까지 올린다). 화면 위 막대(58px) 아래에 붙는다. 10안부터 남색 머리 바로 아래(넓은 화면은 둥근 판이라 띄운다) */}
      <div ref={anchorRef} aria-hidden="true" className="scroll-mt-[calc(58px+env(safe-area-inset-top))] lg:mt-6 lg:scroll-mt-0" />
      {pages.length > 0 && (
        <div
          ref={stripRef}
          role="tablist"
          aria-label="날짜별로 보기"
          data-tour="report-week"
          data-x-scroll={many ? "" : undefined}
          className="sticky top-[calc(58px+env(safe-area-inset-top))] z-10 -mx-5 flex h-[62px] overflow-x-auto border-b border-line bg-paper [scrollbar-width:none] lg:top-0 [&::-webkit-scrollbar]:hidden"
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
                onClick={() => go(i, "tap")}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 ${many ? "min-w-max px-3" : "min-w-0 px-1"} ${on ? "shadow-[inset_0_-3px_0_var(--color-ink)]" : ""}`}
              >
                {/* 위 '12/15 화', 아래 그날 일정 이름(결과 나온 날은 망고 체크). 오늘은 위 줄만 망고 글자 */}
                <span className={`text-[12.5px] font-bold leading-4 tabular-nums ${on ? "text-ink" : p.today ? "text-mango-deep" : "text-sub"}`}>
                  {p.label} {p.today ? "오늘" : p.weekday}
                </span>
                <span className={`flex max-w-full items-center gap-[5px] whitespace-nowrap text-[16px] leading-[22px] tracking-[-0.04em] ${on ? "font-black text-ink" : "font-bold text-sub"}`}>
                  <span className="truncate">{p.name}</span>
                  {p.done && <CheckMark className="size-4" />}
                  {p.done && <span className="sr-only">, 결과 나옴</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div ref={panelsRef} onClick={onNews}>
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

/** 일정 안 칸 하나. kind는 측정에만('결과에 따라'가 다 보이는지: full·locked) */
export interface EventPart {
  key: string;
  label: string;
  /** 측정용(report_paths): 누가 읽었는지 */
  kind?: "premium" | "free";
  content: ReactNode;
}

/**
 * 일정 하나의 칸(핵심·결과에 따라·수치로 보면·관련 기사)을 위에서 아래로 차례로(2026-12-25 사용자 '리포트에 핵심, 결과에 따라, 수치로 보면 이거 탭으로 분리하지말자').
 * 예전(2026-12-10~12-25)엔 탭이라 첫 칸 '핵심'만 보이고 나머지는 눌러야 보였다. 첫 칸(핵심)은 이름 없이 바로, 다음 칸부터 칸 이름(가는 선은 2026-12-26 시안에서 뺐다).
 * 내용은 서버가 그린 것, 내용이 없는 칸은 서버가 빼서 넘긴다
 */
export function EventSections({ parts }: { parts: EventPart[] }) {
  const uid = useId();
  if (!parts.length) return null;
  return (
    <>
      {parts.map((t, i) =>
        i === 0 ? (
          <div key={t.key}>{t.content}</div>
        ) : (
          <section key={t.key} aria-labelledby={`${uid}-${t.key}`} data-report-paths={t.key === "paths" ? (t.kind ?? "") : undefined} className="mt-[26px]">
            <h3 id={`${uid}-${t.key}`} className="text-[18px] font-black tracking-[-0.03em] text-ink">
              {t.label}
            </h3>
            {t.content}
          </section>
        ),
      )}
    </>
  );
}
