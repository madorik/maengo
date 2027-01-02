"use client";

import Link from "next/link";
import { PremiumBadge } from "@/components/ui/PremiumBadge";

/**
 * Free가 그날 두 번째 브리핑의 오늘 소식을 틀었을 때: 오늘 소식 이어 듣기는 하루 한 번(그날 먼저 들은 출근길·퇴근길 하나)만 무료(2026-12-05, lib/listen-free.ts).
 * 앵커 브리핑은 두 번 다 무료라(2027-01-02) '무료 브리핑은 하루 한 번'이라고 하지 않는다.
 * 플레이어는 그 소식 앞에서 멈추고 이 줄을 띄운다. 플레이어 창(ListenWidget)과 듣기 화면(ListenScreen)이 같이 쓴다. 누르면 결제 페이지로.
 * 회색 면은 뺐다(사용자 '회색 상자 싫어')
 */
export function ListenLimit({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 py-1 ${className}`}>
      <p role="status" className="min-w-0 flex-1 text-[13.5px] font-bold leading-relaxed">
        오늘 소식은 하루 한 번 무료예요
      </p>
      <Link href="/premium?from=listen_limit" className="btn btn-ink min-h-11 shrink-0 gap-1.5 px-3 text-[14px] no-underline">
        Premium으로 듣기
        <PremiumBadge />
      </Link>
    </div>
  );
}
