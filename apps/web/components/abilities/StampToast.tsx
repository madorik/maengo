"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ABILITY, daysLeftLine, gainsBetween, shownDelta, stampLine, TIERS, tierUpLine, type AbilityScores, type Gain, type TierId } from "@maengo/core/abilities";
import { kstDate } from "@maengo/core/kst";
import { track } from "@/lib/analytics";
import { TIER_EVENT } from "@/lib/gains";
import { TierBadge } from "./TierBadge";

/** 서버가 돌려주는 도장(lib/server/abilities.ts StampResult): 등급은 도장도 찍은 날 수까지 넣어 서버가 매긴다 */
export type Stamp = { slot: "am" | "pm"; gain: number; before: AbilityScores; after: AbilityScores; stampDays: number; tierBefore: TierId; tierAfter: TierId };

/**
 * 위쪽 막대(components/app/TopBar.tsx)의 도장 자리: 종 왼쪽 마크 자리, 막대 바로 밑 점수 자리, 막대 안 왼쪽 한 줄 자리.
 * cx: 점수 자리 왼쪽 끝에서 도장 가운데까지(점수를 도장 바로 밑에 둔다). dark: 점수 자리 밑 화면이 어두운지(오늘·리포트의 남색 머리)
 */
type Slots = { mark: HTMLElement; note: HTMLElement; line: HTMLElement; cx: number; dark: boolean };

/** 이 점 밑 화면의 바탕이 어두운지: 바탕색이 있는 가장 가까운 조상의 밝기로 본다(점수 자리는 누를 수 없어 elementFromPoint가 건너뛴다) */
function darkAt(x: number, y: number): boolean {
  for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
    if (!m || (m.length > 3 && Number(m[3]) === 0)) continue;
    const [r, g, b] = m.map(Number) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
  }
  return false;
}

/**
 * 막대 안에 그릴 수 있으면 그 자리를, 아니면 null(떠 있는 작은 도장으로 위쪽에 그린다).
 * 못 그리는 때: 위쪽 막대가 없는 화면(소식 상세·듣기·Premium)과 데스크톱(막대 숨김), 그리고 모달 <dialog>(시트·큰 플레이어)가 열려 있을 때
 * (맨 위 층이라 막대가 가려진다, 2026-12-03 사용자 '출근할 때 도장이 안 보이네')
 */
function findSlots(): Slots | null {
  if (typeof document === "undefined") return null;
  if (document.querySelector("dialog[open]")) return null;
  const mark = document.querySelector<HTMLElement>("[data-stamp-mark]");
  const note = document.querySelector<HTMLElement>("[data-stamp-note]");
  const line = document.querySelector<HTMLElement>("[data-stamp-line]");
  if (!mark || !note || !line || mark.getClientRects().length === 0) return null;
  // 도장(44px)은 크기 0인 마크 자리의 왼쪽에 2px 띄워 붙는다(아래 right-0.5)
  const stampX = mark.getBoundingClientRect().left - 2 - 22;
  const box = note.getBoundingClientRect();
  return { mark, note, line, cx: stampX - box.left, dark: darkAt(stampX, box.top + 24) };
}

const RAYS = [0, 60, 120, 180, 240, 300];

/** 망고색 체크 도장. 쾅 찍히고(stamp-slam) 둘레에 짧은 선이 퍼진다(stamp-ray) */
function StampMark() {
  return (
    <span aria-hidden="true" className="keep-light relative flex size-11 items-center justify-center">
      {RAYS.map((a) => (
        <i key={a} className="stamp-ray" style={{ "--a": `${a}deg` } as React.CSSProperties} />
      ))}
      <svg viewBox="0 0 40 40" className="stamp-slam size-[34px] shrink-0">
        <circle cx="20" cy="20" r="17.5" fill="var(--color-mango)" stroke="currentColor" strokeWidth="2.6" />
        <circle cx="20" cy="20" r="12" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="m13.5 20.5 4.5 4.5 9-10" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** 오른 점수(위로 떠오름). 상자·띠 없이 글만: 어두운 바탕(남색 머리)이면 망고·흰 글, 밝은 바탕이면 진한 망고·남색 글(시안 D2) */
function StampGains({ gains, dark }: { gains: Gain[]; dark: boolean }) {
  return (
    <span className="flex items-end gap-4">
      {gains.map((g, i) => (
        <span key={g.ability} className="stamp-rise flex flex-col items-center" style={{ "--d": `${520 + i * 120}ms` } as React.CSSProperties}>
          <span className={`text-[12.5px] font-extrabold leading-[15px] ${dark ? "text-mango" : "text-mango-deep"}`}>{ABILITY[g.ability].label}</span>
          <span className={`text-[22px] font-black leading-[26px] tracking-[-0.03em] ${dark ? "text-white" : "text-ink"}`}>+{g.delta}</span>
        </span>
      ))}
    </span>
  );
}

/** 한 줄('2일 더 들으면 라이트 맹고로 익어요'·등급 소식·'이번 주 지구력은 다 채웠어요'). 등급 맹고 아이콘은 등급 줄일 때만 */
function StampLine({ text, tier, className }: { text: string; tier: TierId | null; className: string }) {
  return (
    <span className={`stamp-rise flex min-w-0 items-center gap-1.5 text-[13px] font-bold tracking-[-0.03em] text-ink ${className}`} style={{ "--d": "420ms" } as React.CSSProperties}>
      {tier && <TierBadge tier={tier} className="size-5 shrink-0" />}
      <span className="truncate">{text}</span>
    </span>
  );
}

/**
 * 출석체크(2026-12-06 사용자 '앱 로그인하면 출퇴근 도장이 아니라 앱 출석체크로 바꿔'. 처음엔 출퇴근 도장, 2026-12-02 사용자 '출근하셨군요! 도장 하나 쾅 찍고 끝내는 식으로, 퇴근할 때는 적절한 거 찾아봐', '지구력 +n 보여 줘야 알지').
 * 그날 처음 소리가 난 소식(또는 앱을 연 때)에서 서버가 도장을 찍으면(하루 한 번, 2026-12-12)(lib/server/abilities.ts noteListenRead) 잠깐 보이고 저절로 사라진다.
 * 오늘 화면에 출석판을 두지 않는다(사용자 '핵심 기능이 아니잖아').
 * 2026-12-19 사용자 시안 D2 '헤더 안 도장' 고름: 전엔 화면 전체를 2.7~3.2초 덮는 큰 도장이라 앱을 열고 처음 3초가 막히고 다른 권유가 줄줄이 뒤따랐다.
 * 이제 위쪽 막대 종 옆에 작은 망고 도장이 쾅 찍히고, 도장 밑에 오른 점수('지구력 +2', 띠 없이 바탕에 맞춘 색)가 떠오르고, 막대 안 로고 자리에 한 줄('2일 더 들으면 라이트 맹고로 익어요', 시안엔 없었지만 사용자가 살리라고 함)이 잠깐 보였다 같이 흐려진다.
 * 화면을 덮지도 누를 수도 없고(pointer-events 없음, 어둡게도 안 함) 그래서 data-bottom-toast도 달지 않는다: 다른 권유(알림 묻기·듣기 권유·핫부스터)가 도장을 기다리지 않는다.
 * 등급이 오르면 그 줄이 등급 소식으로 바뀐다(내려갈 때는 알리지 않는다). 움직임 줄이기면 움직임 없이 보인다
 */
export function StampToast({ stamp, onDone }: { stamp: Stamp; onDone: () => void }) {
  // 어디에 그릴지는 뜰 때 한 번 정한다(이 컴포넌트는 도장이 오고 나서야 그려져 서버 그림과 어긋나지 않는다)
  const [slots] = useState(findSlots);
  // 막대 밖에서는 맨 위 층(팝오버)에 작게 띄운다: 큰 플레이어(<dialog>)가 열려 있어도 보이게. 팝오버를 모르는 브라우저는 고정 위치로
  const floatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = floatRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    el.setAttribute("popover", "manual");
    el.showPopover();
    return () => {
      if (el.matches(":popover-open")) el.hidePopover();
    };
  }, []);
  const before = TIERS.find((t) => t.id === stamp.tierBefore) ?? TIERS[0];
  const after = TIERS.find((t) => t.id === stamp.tierAfter) ?? TIERS[0];
  const up = TIERS.indexOf(after) > TIERS.indexOf(before) ? after : null;
  const upLine = up ? tierUpLine(before, up) : "";
  // 등급이 바뀌면 듣기 화면의 내 등급 맹고 아이콘도 바로 바꾼다
  useEffect(() => {
    if (stamp.tierAfter !== stamp.tierBefore) window.dispatchEvent(new CustomEvent(TIER_EVENT, { detail: stamp.tierAfter }));
  }, [stamp.tierAfter, stamp.tierBefore]);
  // 도장이 뜰 때 한 번(2026-12-08): 몇 번째 도장인지(count)·등급(kind)·등급이 올랐는지(action)
  useEffect(() => {
    track("stamp", { slot: stamp.slot, count: stamp.stampDays, kind: stamp.tierAfter, action: stamp.tierAfter !== stamp.tierBefore ? "tier_up" : "stamp" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 라이트 맹고 전 도장: 내일 또 오게(2026-12-02, 가입 다음 날 다시 듣는 비율). 12-03부터 3일이라 '2일 더 들으면', '내일도 들으면'
  const lightDays = TIERS[1].need.days;
  const tomorrow = !up && stamp.tierAfter === "green" && stamp.stampDays >= 1 && stamp.stampDays < lightDays ? `${daysLeftLine(lightDays, stamp.stampDays)} 라이트 맹고로 익어요` : "";
  const line = up ? upLine : tomorrow;
  // 도장이 사라진 뒤(저절로 한 번) 별점이 잘 나올 순간으로 묻는다(lib/native/review.ts, 2026-12-12). 도장 위에 창이 겹치지 않게 사라진 뒤에
  const asked = useRef(false);
  const close = useCallback(() => {
    onDone();
    if (asked.current) return;
    asked.current = true;
    void import("@/lib/native/review").then((m) => m.askReviewAt("stamp"));
  }, [onDone]);
  // 마크·점수·한 줄이 같이 흐려지며 사라진다(시안 D2 2.5~3초): 한 줄이 있으면 읽을 틈을 조금 더(globals.css stamp-life)
  const life = line ? 3000 : 2600;
  useEffect(() => {
    const t = setTimeout(close, life);
    return () => clearTimeout(t);
  }, [close, life]);

  const message = stampLine(stamp.slot, kstDate());
  const gain = shownDelta(stamp.gain);
  // 오른 점수(지구력, 같이 오른 청취력 등)는 도장 밑에 나란히 떠오른다(2026-12-03 사용자). 여기서만 보인다: 도장일 때는 ScoreRise를 따로 띄우지 않는다
  const gains = gainsBetween(stamp.before, stamp.after);
  const gainLine = gains.length ? gains.map((g) => `${ABILITY[g.ability].label} ${g.delta}점 올랐어요`).join(", ") : "이번 주 지구력은 다 채웠어요";
  // 한 줄: 등급 소식이나 '2일 더 들으면 라이트 맹고로 익어요'(라이트 맹고 아이콘과), 점수가 안 올랐으면 '이번 주 지구력은 다 채웠어요'
  const text = line || (gain <= 0 ? gainLine : "");
  const textTier: TierId | null = up ? up.id : line ? "light" : null;
  const lifeStyle = { "--life": `${life}ms` } as React.CSSProperties;
  // 화면 읽기 프로그램용: 눈에 보이는 글은 가리고 한 문장으로 읽어 준다
  const spoken = (
    <span role="status" className="sr-only">
      {`출석체크했어요. ${message} ${gainLine}${line ? `. ${line}` : ""}`}
    </span>
  );

  if (slots) {
    return (
      <>
        {createPortal(
          <span data-stamp-live="" className="stamp-life pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2" style={lifeStyle}>
            <StampMark />
            {spoken}
          </span>,
          slots.mark,
        )}
        {/* 점수는 도장 바로 밑에, 띠·그림자 없이 바탕에 맞춘 색으로(시안 D2) */}
        {gains.length > 0 &&
          createPortal(
            <div aria-hidden="true" className="stamp-life absolute top-1 -translate-x-1/2" style={{ ...lifeStyle, left: slots.cx }}>
              <StampGains gains={gains} dark={slots.dark} />
            </div>,
            slots.note,
          )}
        {/* 한 줄은 막대 안 로고 자리를 잠깐 덮는다(막대 밑에 두면 남색 머리 큰 제목과 겹친다). 흐려지면 로고가 다시 보인다 */}
        {text &&
          createPortal(
            <span aria-hidden="true" className="stamp-life absolute inset-0 flex items-center bg-paper pl-5 pr-2" style={lifeStyle}>
              <StampLine text={text} tier={textTier} className="" />
            </span>,
            slots.line,
          )}
      </>
    );
  }
  // 막대가 없는 화면(큰 플레이어가 열렸을 때·데스크톱): 위쪽 오른쪽에 작게, 아래로 흐려지는 흰 빛 위에(화면을 덮지 않는다)
  return (
    <div
      ref={floatRef}
      data-stamp-live=""
      className="pointer-events-none fixed inset-x-0 bottom-auto top-0 z-[80] m-0 h-auto max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0"
    >
      <div className="stamp-life relative" style={lifeStyle}>
        <span aria-hidden="true" className="absolute inset-x-0 top-0 -bottom-3 bg-gradient-to-b from-paper from-55% to-transparent" />
        <div aria-hidden="true" className="relative mx-auto flex max-w-[640px] flex-col items-end gap-1.5 pb-3 pl-5 pr-3 pt-[calc(env(safe-area-inset-top,0px)+4px)]">
          <StampMark />
          {gains.length > 0 && <StampGains gains={gains} dark={false} />}
          {text && <StampLine text={text} tier={textTier} className="pr-0.5" />}
        </div>
        {spoken}
      </div>
    </div>
  );
}
