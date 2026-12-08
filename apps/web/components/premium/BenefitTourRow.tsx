"use client";

import { useRouter } from "next/navigation";
import { IconChevronRight } from "@/components/icons";
import { track } from "@/lib/analytics";
import { startTour } from "@/lib/premium-tour";

/** 설정 > 플랜의 'Premium 혜택 보기'(Premium만): 결제 직후의 혜택 보기를 다시 돈다(lib/premium-tour.ts) */
export function BenefitTourRow() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        startTour();
        track("premium_tour", { step: 1, where: "settings" });
        router.push("/report");
      }}
      className="tile mt-4 flex w-full items-center gap-3 p-4 text-left hover:bg-snow"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-extrabold tracking-[-0.02em]">Premium 혜택 보기</span>
        <span className="mt-0.5 block text-[13.5px] font-semibold text-sub">열린 리포트, 결과 알림, 새 목소리</span>
      </span>
      <IconChevronRight className="size-5 shrink-0 text-sub" />
    </button>
  );
}
