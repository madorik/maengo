"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { ABILITY, daysLeftLine, gainsBetween, shownDelta, stampLine, TIERS, tierUpLine, type AbilityScores, type TierId } from "@maengo/core/abilities";
import { kstDate } from "@maengo/core/kst";
import { track } from "@/lib/analytics";
import { TIER_EVENT } from "@/lib/gains";
import { RiseItems } from "./ScoreRise";
import { TierBadge } from "./TierBadge";

/** 서버가 돌려주는 도장(lib/server/abilities.ts StampResult): 등급은 도장 찍은 날 수까지 넣어 서버가 매긴다 */
export type Stamp = { slot: "am" | "pm"; gain: number; before: AbilityScores; after: AbilityScores; stampDays: number; tierBefore: TierId; tierAfter: TierId };

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * 출석체크(2026-12-06 사용자 '앱 로그인하면 출퇴근 도장이 아니라 앱 출석체크로 바꿔'. 처음엔 출퇴근 도장, 2026-12-02 사용자 '출근하셨군요! 도장 하나 쾅 찍고 끝내는 식으로, 퇴근할 때는 적절한 거 찾아봐', '지구력 +n 보여 줘야 알지').
 * 그날 처음 소리가 난 소식(또는 앱을 연 때)에서 서버가 도장을 찍으면(하루 한 번, 2026-12-12)(lib/server/abilities.ts noteListenRead) 잠깐 보이고 저절로 사라진다.
 * 오늘 화면에 출석판을 두지 않는다(사용자 '핵심 기능이 아니잖아'). 누르면 내 경제 능력치로. 등급이 오르면 그 줄을 더 보인다(내려갈 때는 알리지 않는다)
 */
export function StampToast({ stamp, onDone }: { stamp: Stamp; onDone: () => void }) {
  const router = useRouter();
  // 큰 플레이어(<dialog> showModal)가 열려 있으면 맨 위 층이라 고정 위치 도장이 가려진다(2026-12-03 사용자 '출근할 때 도장이 안 보이네').
  // 팝오버(맨 위 층)로 띄워 그 위로 올린다. 팝오버를 모르는 브라우저는 예전처럼 고정 위치로
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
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
  // 도장이 사라진 뒤(저절로든 눌러서든 한 번) 별점이 잘 나올 순간으로 묻는다(lib/native/review.ts, 2026-12-12). 도장 위에 창이 겹치지 않게 사라진 뒤에
  const asked = useRef(false);
  const close = useCallback(() => {
    onDone();
    if (asked.current) return;
    asked.current = true;
    void import("@/lib/native/review").then((m) => m.askReviewAt("stamp"));
  }, [onDone]);
  useEffect(() => {
    // 오른 점수가 도장 밑까지 올라왔다 사라질 때까지(2026-12-03) 조금 더 둔다
    const t = setTimeout(close, up || tomorrow ? 3200 : 2700);
    return () => clearTimeout(t);
  }, [close, up, tomorrow]);

  const am = stamp.slot === "am";
  const today = kstDate();
  const day = WEEKDAY[new Date(`${today}T00:00:00Z`).getUTCDay()];
  const message = stampLine(stamp.slot, today);
  const gain = shownDelta(stamp.gain);
  // 오른 점수(지구력, 같이 오른 청취력 등)는 아래에서 도장 밑까지 옆줄로 나눠 올라온다(2026-12-03 사용자)
  const gains = gainsBetween(stamp.before, stamp.after);
  const gainLine = gains.length ? gains.map((g) => `${ABILITY[g.ability].label} ${g.delta}점 올랐어요`).join(", ") : "이번 주 지구력은 다 채웠어요";
  return (
    <button
      ref={ref}
      type="button"
      data-bottom-toast=""
      onClick={() => {
        close();
        router.push("/abilities");
      }}
      aria-label={`출석체크했어요. ${message} ${gainLine}${up ? `. ${upLine}` : tomorrow ? `. ${tomorrow}` : ""}. 누르면 내 경제 능력치를 봐요`}
      className="fixed inset-0 z-[80] m-0 flex h-full max-h-none w-full max-w-none flex-col items-center justify-center gap-4 border-0 bg-paper/85 p-0 pb-16 text-ink"
    >
      <svg viewBox="0 0 180 180" className={`stamp-in size-44 ${am ? "text-[#C9480C]" : "text-ink"}`} aria-hidden="true">
        <circle cx="90" cy="90" r="80" fill="none" stroke="currentColor" strokeWidth="6" />
        <circle cx="90" cy="90" r="68" fill="none" stroke="currentColor" strokeWidth="2" />
        <text x="90" y="62" textAnchor="middle" fontSize="13" fontWeight="800" fill="currentColor">
          맹고 출석체크
        </text>
        <text x="90" y="106" textAnchor="middle" fontSize="46" fontWeight="900" fill="currentColor">
          출석
        </text>
        <text x="90" y="134" textAnchor="middle" fontSize="15" fontWeight="800" fill="currentColor">
          {`${today.slice(5, 7)}.${today.slice(8)} ${day}`}
        </text>
      </svg>
      <span role="status" className="stamp-msg flex flex-col items-center gap-2">
        <span className="text-[22px] font-black tracking-[-0.04em]">{message}</span>
        {gain <= 0 && <span className="text-[15px] font-bold text-sub">{gainLine}</span>}
        {tomorrow && (
          <span className="mt-1 flex items-center gap-2 text-[16px] font-bold text-ink/80">
            <TierBadge tier="light" className="size-7" />
            {tomorrow}
          </span>
        )}
        {up && (
          <span className="mt-1 flex items-center gap-2 text-[17px] font-extrabold">
            <TierBadge tier={up.id} className="size-8" />
            {upLine}
          </span>
        )}
      </span>
      <RiseItems gains={gains} place="stamp" delay={0.95} />
    </button>
  );
}
