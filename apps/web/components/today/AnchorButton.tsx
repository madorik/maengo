"use client";

import { IconHeadphones } from "@/components/icons";
import { useAnchor } from "@/components/providers/AnchorProvider";

/**
 * 오늘의 이슈 분석 제목 옆 '앵커 브리핑' 버튼(2026-12-06 사용자 '오늘의 이슈 분석 옆에 앵커 브리핑 듣기 버튼, 앞에 헤드셋 아이콘이랑 앵커 브리핑, 누르면 플레이어도 펼쳐지게').
 * 누르면 플레이어를 앵커 브리핑 쪽으로 바꾸고 막대로 펼친 뒤 재생한다(components/providers/AnchorProvider.tsx start). Free는 첫머리만 듣는다.
 * 듣는 중에 다시 누르면 멈추지 않고 플레이어만 펼친다(멈춤은 플레이어에서)
 */
export function AnchorButton() {
  const anchor = useAnchor();
  const on = anchor.status === "playing" || anchor.status === "loading";
  return (
    <button
      type="button"
      onClick={() => anchor.start("issue_button")}
      data-tour="anchor"
      aria-label={on ? "앵커 브리핑 듣는 중, 플레이어 펼치기" : "앵커 브리핑 듣기"}
      className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-mango py-1.5 pl-3 pr-3.5 text-[14px] font-extrabold tracking-[-0.03em] text-[#1F2340] active:scale-[0.97]"
    >
      <IconHeadphones className={`size-[18px] [stroke-width:2.2] ${on ? "bob" : ""}`} />
      앵커 브리핑
    </button>
  );
}
