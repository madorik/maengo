"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setBreakingPush } from "@/app/actions";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Toggle } from "@/components/ui/Switch";
import { track } from "@/lib/analytics";

/**
 * 설정 > 알림 > 장중 급변 알림(Premium, 2026-12-04 사용자 '장중 속보알림은 따로 설정에 두자. 켜는 사람만' → '프리미엄 기능으로').
 * Premium은 켜고 끄기, Free는 왕관과 함께 결제 화면으로(스위치 자리는 꺼진 채 잠김). 보내기는 pipeline/src/breaking.ts
 */
export function BreakingToggle({ on: initial, premium, pushOn = true }: { on: boolean; premium: boolean; pushOn?: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, start] = useTransition();
  const name = (
    <span className="flex items-center gap-1.5 text-[15px] font-semibold">
      장중 급변 알림
      <PremiumBadge />
    </span>
  );
  if (!premium) {
    return (
      <Link href="/premium?from=breaking" aria-label="장중 급변 알림, Premium에서 켤 수 있어요" className="flex min-h-12 items-center justify-between gap-3 border-t border-line text-ink no-underline">
        {name}
        {/* 모양만(누를 수도 탭으로 갈 수도 없게) */}
        <span aria-hidden="true" inert className="pointer-events-none opacity-50">
          <Toggle label="" checked={false} onChange={() => {}} />
        </span>
      </Link>
    );
  }
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-t border-line">
      {name}
      {/* 계정 알림을 꺼 두면 받을 수 없으니 잠가 둔다(위 '알림' 스위치를 켜면 풀린다, 2026-12-04 리뷰) */}
      <Toggle
        label="장중 급변 알림"
        checked={on && pushOn}
        disabled={busy || !pushOn}
        onChange={(next) =>
          start(async () => {
            setOn(next);
            const res = await setBreakingPush(next).catch(() => ({ on: !next }));
            setOn(res.on);
            track("breaking_toggle", { on: res.on, where: "settings" });
          })
        }
      />
    </div>
  );
}
