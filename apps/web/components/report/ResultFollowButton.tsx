"use client";

import Link from "next/link";
import { useState } from "react";
import { Crown, IconBell, IconCheck } from "@/components/icons";
import { withBase } from "@/lib/base-path";

// 이번 주 리포트 일정·딥리서치의 결과 알림(2026-12-01 사용자 '이번 주 일정 리서치에서도 결과 알림 받기 같은 기능', app/api/report/follow).
// Premium: 누르면 켜고 끈다(딥리서치가 있는 일정은 처음부터 켜져 있다, 사용자 결정 '자동 유지 + 끌 수 있게').
// Free: 바로 알림은 Premium이라 왕관을 붙이고 누르면 Premium 안내로 간다(결과는 Free도 리포트에서 본다).
// 모양은 오늘의 이슈 분석 '다음에 확인할 것'의 결과 알림과 같다(켜면 남색 알약 '알림 받는 중')

const PILL = "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[13px] font-bold";

export function ResultFollowButton({ start, index, initialOn = false, premium }: { start: string; index: number; initialOn?: boolean; premium: boolean }) {
  const [on, setOn] = useState(initialOn);
  const [busy, setBusy] = useState(false);
  if (!premium) {
    return (
      <Link href="/premium?from=result_follow" className="-my-1.5 flex min-h-11 shrink-0 items-center no-underline">
        <span className={`${PILL} border border-line bg-paper text-ink/80 hover:bg-snow`}>
          <IconBell className="size-3.5" />
          결과 알림
          <Crown className="size-3.5" />
          <span className="sr-only">(Premium)</span>
        </span>
      </Link>
    );
  }
  const toggle = async () => {
    if (busy) return;
    const next = !on;
    setOn(next);
    setBusy(true);
    const ok = await fetch(withBase("/api/report/follow"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ start, k: index, on: next }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (!ok) setOn(!next);
    setBusy(false);
  };
  return (
    <button type="button" aria-pressed={on} onClick={toggle} className="-my-1.5 flex min-h-11 shrink-0 items-center">
      <span className={`${PILL} ${on ? "bg-ink text-paper" : "border border-line bg-paper text-ink/80 hover:bg-snow"}`}>
        {on ? <IconCheck className="size-3.5 [stroke-width:3]" /> : <IconBell className="size-3.5" />}
        {on ? "알림 받는 중" : "결과 알림"}
      </span>
    </button>
  );
}
