"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { shownDelta, TIERS, tierUpLine, type AbilityScores, type TierId } from "@maengo/core/abilities";
import { kstDate } from "@maengo/core/kst";
import { TierBadge } from "./TierBadge";

/** 서버가 돌려주는 도장(lib/server/abilities.ts StampResult): 등급은 도장 찍은 날 수까지 넣어 서버가 매긴다 */
export type Stamp = { slot: "am" | "pm"; gain: number; before: AbilityScores; after: AbilityScores; stampDays: number; tierBefore: TierId; tierAfter: TierId };

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * 출퇴근 도장(2026-12-02 사용자 '출근하셨군요! 도장 하나 쾅 찍고 끝내는 식으로, 퇴근할 때는 적절한 거 찾아봐', '지구력 +n 보여 줘야 알지').
 * 그날 오전·오후에 처음 소리가 난 소식에서 서버가 도장을 찍으면(lib/server/abilities.ts noteListenRead) 잠깐 보이고 저절로 사라진다.
 * 오늘 화면에 출석판을 두지 않는다(사용자 '핵심 기능이 아니잖아'). 누르면 내 경제 능력치로. 등급이 오르면 그 줄을 더 보인다(내려갈 때는 알리지 않는다)
 */
export function StampToast({ stamp, onDone }: { stamp: Stamp; onDone: () => void }) {
  const router = useRouter();
  const before = TIERS.find((t) => t.id === stamp.tierBefore) ?? TIERS[0];
  const after = TIERS.find((t) => t.id === stamp.tierAfter) ?? TIERS[0];
  const up = TIERS.indexOf(after) > TIERS.indexOf(before) ? after : null;
  const upLine = up ? tierUpLine(before, up) : "";
  // 첫날 도장: 내일 또 오게(2026-12-02, 가입 다음 날 다시 듣는 비율)
  const tomorrow = !up && stamp.tierAfter === "green" && stamp.stampDays === 1 ? "내일도 들으면 라이트 맹고로 익어요" : "";
  useEffect(() => {
    const t = setTimeout(onDone, up || tomorrow ? 2800 : 1700);
    return () => clearTimeout(t);
  }, [onDone, up, tomorrow]);

  const am = stamp.slot === "am";
  const today = kstDate();
  const day = WEEKDAY[new Date(`${today}T00:00:00Z`).getUTCDay()];
  const message = am ? "출근하셨군요!" : "오늘도 수고하셨어요!";
  const gain = shownDelta(stamp.gain);
  const gainLine = gain > 0 ? `지구력 ${gain}점 올랐어요` : "이번 주 지구력은 다 채웠어요";
  return (
    <button
      type="button"
      onClick={() => {
        onDone();
        router.push("/abilities");
      }}
      aria-label={`${am ? "출근" : "퇴근"} 도장을 찍었어요. ${message} ${gainLine}${up ? `. ${upLine}` : tomorrow ? `. ${tomorrow}` : ""}. 누르면 내 경제 능력치를 봐요`}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-paper/85 pb-16 text-ink"
    >
      <svg viewBox="0 0 180 180" className={`stamp-in size-44 ${am ? "text-[#C9480C]" : "text-ink"}`} aria-hidden="true">
        <circle cx="90" cy="90" r="80" fill="none" stroke="currentColor" strokeWidth="6" />
        <circle cx="90" cy="90" r="68" fill="none" stroke="currentColor" strokeWidth="2" />
        <text x="90" y="62" textAnchor="middle" fontSize="13" fontWeight="800" fill="currentColor">
          {am ? "맹고 출근부" : "맹고 퇴근부"}
        </text>
        <text x="90" y="106" textAnchor="middle" fontSize="46" fontWeight="900" fill="currentColor">
          {am ? "출근" : "퇴근"}
        </text>
        <text x="90" y="134" textAnchor="middle" fontSize="15" fontWeight="800" fill="currentColor">
          {`${today.slice(5, 7)}.${today.slice(8)} ${day}`}
        </text>
      </svg>
      <span role="status" className="stamp-msg flex flex-col items-center gap-2">
        <span className="text-[26px] font-black tracking-[-0.04em]">{message}</span>
        <span className="text-[18px] font-extrabold">
          {gain > 0 ? (
            <>
              지구력 <span className="outcome-mark">+{gain}</span>
            </>
          ) : (
            gainLine
          )}
        </span>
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
    </button>
  );
}
