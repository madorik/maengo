"use client";

import { useEffect, useRef, useState } from "react";

/** 줄 높이(px). 다섯 줄이 보이고 가운데 줄이 고른 값 */
export const TIME_WHEEL_ROW = 56;
const VISIBLE = 5;
/** 끝없이 도는 열은 목록을 이만큼 이어 붙인다. 멈췄을 때 양 끝 벌에 있으면 가운데 벌의 같은 자리로 몰래 옮긴다 */
const LOOPS = 7;

/**
 * 알람 시간처럼 위아래로 굴려 고르는 바퀴 한 열(2026-12-08 알림 시각 고르기, 12-03에 지운 WheelColumn을 시트용으로 되살림).
 * 브라우저 스크롤 스냅이라 관성·튕김은 기기 그대로다. 멈추면 onChange(목록 칸 번호). 줄을 누르면 그 줄로, 위·아래 화살표 키로 한 칸씩.
 * 시트(components/ui/Sheet) 안에서만 쓴다: 설정 화면에 바로 두면 화면을 스크롤하다 시각이 바뀌었다(2026-12-01 그래서 뺐다).
 * data-no-sheet-drag라 바퀴를 아래로 굴려도 시트가 끌려 내려가지 않는다.
 * 바깥에서 index가 바뀌면(고를 수 없는 시각을 범위 끝으로 되돌릴 때) 그 줄로 부드럽게 굴러간다.
 */
export function TimeWheel({
  items,
  index,
  onChange,
  loop = false,
  disabled,
  label,
}: {
  items: string[];
  index: number;
  onChange: (index: number) => void;
  loop?: boolean;
  /** 고를 수 없는 칸(흐리게). 멈췄을 때 고를 수 없는 칸이면 바깥이 index를 고쳐 준다 */
  disabled?: (index: number) => boolean;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const n = items.length;
  const copies = loop ? LOOPS : 1;
  const mid = loop ? Math.floor(LOOPS / 2) * n : 0;
  // 화면 가운데 줄(이어 붙인 목록 기준). 굴리는 동안 가운데로 올수록 크고 진하게 보여 준다
  const [center, setCenter] = useState(mid + index);
  const settled = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  const settleRef = useRef<() => void>(() => {});
  const indexRef = useRef(index);

  const smooth = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

  // 지금 자리에서 to 칸으로 굴러간다. 끝없이 도는 열은 위아래 벌 중 가장 가까운 같은 칸으로(20:50 → 20:00이면 한 칸 아래 벌의 00)
  const goTo = (to: number) => {
    const el = ref.current;
    if (!el) return;
    settled.current = to;
    const raw = Math.round(el.scrollTop / TIME_WHEEL_ROW);
    const base = raw - (((raw % n) + n) % n) + to;
    const target = loop ? [base - n, base, base + n].reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)) : to;
    el.scrollTo({ top: target * TIME_WHEEL_ROW, behavior: smooth() });
    setCenter(target);
  };

  // 처음엔 그 줄에 바로 두고, 그 뒤 바깥에서 값이 바뀌면(범위 끝으로 되돌리기) 굴러간다
  useEffect(() => {
    const el = ref.current;
    if (!el || settled.current === index) return;
    if (settled.current !== null) {
      goTo(index);
      return;
    }
    settled.current = index;
    const target = mid + index;
    // 시트(<dialog>)는 부모 effect에서 열려서, 처음 그릴 때는 아직 닫혀(보이지 않아) scrollTop이 먹지 않는다: 다음 프레임에 한 번 더 둔다
    const place = () => {
      el.scrollTop = target * TIME_WHEEL_ROW;
    };
    place();
    requestAnimationFrame(() => {
      place();
      requestAnimationFrame(place);
    });
    setCenter(target);
    // goTo는 그릴 때마다 새로 만들어지지만 ref·loop·n만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, mid]);

  const settle = () => {
    const el = ref.current;
    if (!el) return;
    const raw = Math.round(el.scrollTop / TIME_WHEEL_ROW);
    const i = ((raw % n) + n) % n;
    const band = Math.floor(raw / n);
    if (loop && (band <= 0 || band >= copies - 1)) {
      el.scrollTop = (mid + i) * TIME_WHEEL_ROW;
      setCenter(mid + i);
    }
    if (i !== settled.current) {
      settled.current = i;
      onChangeRef.current(i);
      // 고를 수 없는 칸(7:00)에서 멈추면 바깥이 범위 끝(7:10)으로 고치는데, 고친 값이 전과 같으면 다시 그리지 않아 위 effect가 안 돈다.
      // 잠깐 뒤에도 바깥 값과 어긋나 있으면 그 칸으로 굴러간다(2026-12-08 화면 확인에서 00에 멈춰 있던 것)
      window.setTimeout(() => {
        if (settled.current !== indexRef.current) goTo(indexRef.current);
      }, 80);
    }
  };

  // 타이머·scrollend가 부르는 건 늘 마지막으로 그린 때의 settle·onChange
  useEffect(() => {
    onChangeRef.current = onChange;
    settleRef.current = settle;
    indexRef.current = index;
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // scrollend를 아는 브라우저는 바로, 아니면 onScroll의 타이머가 잠잠해진 뒤에 정한다
    const onEnd = () => settleRef.current();
    el.addEventListener("scrollend", onEnd);
    return () => {
      el.removeEventListener("scrollend", onEnd);
      window.clearTimeout(timer.current);
    };
  }, []);

  const current = ((center % n) + n) % n;
  const pad = ((VISIBLE - 1) / 2) * TIME_WHEEL_ROW;

  return (
    <div
      ref={ref}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuetext={items[current]}
      data-no-sheet-drag
      data-no-swipe
      onScroll={(e) => {
        const raw = Math.round(e.currentTarget.scrollTop / TIME_WHEEL_ROW);
        setCenter((c) => (c === raw ? c : raw));
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => settleRef.current(), 150);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        e.currentTarget.scrollBy({ top: e.key === "ArrowUp" ? -TIME_WHEEL_ROW : TIME_WHEEL_ROW, behavior: smooth() });
      }}
      className="group relative snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none] focus-visible:outline-none [&::-webkit-scrollbar]:hidden"
      style={{ height: TIME_WHEEL_ROW * VISIBLE, touchAction: "pan-y" }}
    >
      {/* 키보드로 들어오면 이 열의 가운데 줄 위아래 선만 진하게(테두리 상자는 바퀴 흐림에 잘려 보여서 쓰지 않는다). 손가락으로 누를 땐 안 보인다 */}
      <div
        aria-hidden="true"
        className="pointer-events-none sticky z-10 border-y-2 border-ink opacity-0 group-focus-visible:opacity-100"
        style={{ top: pad, height: TIME_WHEEL_ROW, marginBottom: -TIME_WHEEL_ROW }}
      />
      {/* 첫 줄·끝 줄도 가운데에 올 수 있게 위아래를 비운다 */}
      <div aria-hidden="true" style={{ height: pad }} />
      {Array.from({ length: n * copies }, (_, k) => {
        const d = Math.min(Math.abs(k - center), 3);
        const off = disabled?.(k % n) ?? false;
        return (
          <div
            key={k}
            aria-hidden="true"
            onClick={() => ref.current?.scrollTo({ top: k * TIME_WHEEL_ROW, behavior: smooth() })}
            className={`font-round flex snap-center items-center justify-center font-black tabular-nums transition-[font-size,opacity] duration-150 select-none motion-reduce:transition-none ${
              off ? "text-line-dark" : "text-ink"
            } ${d === 0 ? "text-[40px]" : "text-[32px]"} ${d === 0 ? "opacity-100" : d === 1 ? "opacity-[0.42]" : "opacity-[0.18]"}`}
            style={{ height: TIME_WHEEL_ROW }}
          >
            {items[k % n]}
          </div>
        );
      })}
      <div aria-hidden="true" style={{ height: pad }} />
    </div>
  );
}
