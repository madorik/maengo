"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { UnlockCrown } from "@/components/premium/UnlockCrown";
import { Crown, IconBell } from "@/components/icons";
import { useToast } from "@/components/ui/Toast";
import { withBase } from "@/lib/base-path";

// 이번 주 리포트 일정·딥리서치의 결과 알림(2026-12-01 사용자 '이번 주 일정 리서치에서도 결과 알림 받기 같은 기능', app/api/report/follow).
// Premium: 누르면 켜고 끈다(딥리서치가 있는 일정은 처음부터 켜져 있다, 사용자 결정 '자동 유지 + 끌 수 있게').
// Free: 바로 알림은 Premium이라 왕관을 붙이고 누르면 Premium 안내로 간다(결과는 Free도 리포트에서 본다).
// 2026-12-02 사용자 '알림 받기 이거 너무 길어, 아이콘으로만, 알림 아이콘 활성화/비활성화로': 글자 없이 종 하나.
// 같은 날 '동그라미 영역은 제거해, 누르면 망고색, 취소하면 흰색': 둘레 원 없이 종만. 켜짐 = 망고색으로 칠한 종(테두리 진한 망고),
// 꺼짐 = 흰 속 선 종. 누르는 자리는 44px 그대로. 누르면 무엇이 됐는지 아래에 잠깐 글로 알린다(Toast)

/** 혜택 보기에서 이 종의 왕관이 열리기 시작하는 때(ms). 결과에 따라(1.2s) → 자세히 보기(3.2s) 다음 차례 */
const UNLOCK_BELL_AT = 4300;
const BELL = "size-6 transition-colors";
/** 결과 알림 종(꺼짐·켜짐). 오늘의 이슈 분석 '다음에 확인할 것'(BriefingInsight)도 같은 모양을 쓴다 */
export const BELL_OFF = `${BELL} fill-paper text-ink/55`;
export const BELL_ON = `${BELL} fill-mango text-mango-deep`;

export function ResultFollowButton({ start, index, initialOn = false, premium }: { start: string; index: number; initialOn?: boolean; premium: boolean }) {
  const [on, setOn] = useState(initialOn);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();
  if (!premium) {
    return (
      <Link href="/premium?from=result_follow" aria-label="결과 알림(Premium)" title="결과 알림은 Premium이에요" className="-my-1 flex size-11 shrink-0 items-center justify-center no-underline">
        <span className="relative">
          <IconBell className={BELL_OFF} />
          <Crown className="absolute -right-2 -top-1.5 size-3.5" />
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
    if (!ok) {
      setOn(!next);
      toast.showError("결과 알림을 바꾸지 못했어요");
    } else {
      toast.showError(next ? "결과 나오면 알려 드릴게요" : "결과 알림을 껐어요");
      // 아래 메뉴가 미리 받아 둔 리포트(바꾸기 전 종)를 비우고 새로 받는다(components/app/BottomNav.tsx)
      router.refresh();
    }
    setBusy(false);
  };
  // Premium 혜택 보기(lib/premium-tour.ts): 처음 올 때만 종 위 왕관이 열리고, 켜져 있으면 흰 종이 걷히며 망고색 + '결과 알림 켜짐'(globals.css .pu-*)
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="결과 알림"
      title={on ? "결과 알림 켜짐" : "결과 알림 꺼짐"}
      onClick={toggle}
      className="relative -my-1 flex size-11 shrink-0 items-center justify-center"
      style={{ "--pu-d": `${UNLOCK_BELL_AT}ms` } as CSSProperties}
    >
      <IconBell className={`${on ? BELL_ON : `${BELL_OFF} hover:text-ink`} pu-ring-1`} />
      {initialOn && (
        <span aria-hidden="true" className="pu-bell-off pu-1">
          <IconBell className={BELL_OFF} />
        </span>
      )}
      <UnlockCrown step={1} at={UNLOCK_BELL_AT} className="right-[7px] top-[6px]" />
      {initialOn && (
        <span aria-hidden="true" className="pu-tag pu-1">
          결과 알림 켜짐
        </span>
      )}
    </button>
  );
}
