"use client";

import Link from "next/link";
import { PremiumBadge } from "@/components/ui/PremiumBadge";

/**
 * Free가 재생을 눌렀을 때: 브리핑 듣기는 Premium만(2026-12-05 사용자 '프리미엄만 브리핑 들을 수 있게'). 플레이어는 첫 소식 앞에서 멈추고 이 줄을 띄운다.
 * Free의 하루 무료 몫은 글 화면 '이 글 듣기'만. 플레이어 창(ListenWidget)과 듣기 화면(ListenScreen)이 같이 쓴다. 누르면 결제 페이지로.
 * 회색 면은 뺐다(사용자 '회색 상자 싫어')
 */
export function ListenLimit({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 py-1 ${className}`}>
      <p role="status" className="min-w-0 flex-1 text-[13.5px] font-bold leading-relaxed">
        브리핑 듣기는 Premium에서 들을 수 있어요
      </p>
      <Link href="/premium" className="btn btn-ink min-h-11 shrink-0 gap-1.5 px-3 text-[14px] no-underline">
        Premium으로 듣기
        <PremiumBadge />
      </Link>
    </div>
  );
}
