"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { setBreakingPush } from "@/app/actions";
import { IconBell } from "@/components/icons";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";

// Premium에게 장중 급변 알림 권하기(2026-12-05 분석: Premium 전용인데 기본 꺼짐이라 켠 사람이 0명 → 사용자 '남은 것도 해').
// 오늘 화면 앵커 브리핑 아래 한 줄. 권유는 묻고 답하기(사용자 2026-12-02 '…알려 드릴까요?' + '네, 받을게요'). '괜찮아요'면 이 기기에서 다시 묻지 않는다.
// 보이는 조건(Premium·알림 켬·아직 안 켬)은 서버가 정한다(app/(app)/(main)/today/page.tsx). 상자 없이 줄로(사용자 '회색·남색 상자 싫어')

const KEY = "maengo_breaking_offer";

function dismissed(): boolean {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return false;
  }
}

export function BreakingOffer() {
  const toast = useToast();
  // 이 기기에서 이미 답했는지(서버에서 그릴 땐 숨긴 채로, 화면에서 확인)
  const answered = useSyncExternalStore(
    () => () => {},
    dismissed,
    () => true,
  );
  const [gone, setGone] = useState(false);
  const [busy, start] = useTransition();
  if (answered || gone) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    setGone(true);
  };
  return (
    <section aria-label="장중 급변 알림" className="mt-4 border-y border-line py-3.5">
      {/* 질문은 한 줄로, 답 버튼은 그 아래 오른쪽(나란히 두면 질문이 세 줄로 꺾였다) */}
      <p className="flex items-center gap-2.5 break-keep text-[15px] font-bold leading-[1.45]">
        <IconBell className="size-6 shrink-0 text-mango-deep" />
        장중에 증시가 크게 흔들리면 바로 알려 드릴까요?
      </p>
      <span className="mt-2 flex items-center justify-end gap-1">
        <button type="button" onClick={close} className="min-h-11 px-2 text-[13.5px] font-bold text-sub">
          괜찮아요
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const res = await setBreakingPush(true).catch(() => ({ on: false }));
              track("breaking_toggle", { on: res.on, where: "today_offer" });
              if (res.on) {
                toast.showError("장중 급변이 있으면 바로 알려 드릴게요");
                close();
              } else toast.showError("설정을 바꾸지 못했어요");
            })
          }
          className="btn min-h-10 px-3.5 text-[14px]"
        >
          네, 받을게요
        </button>
      </span>
    </section>
  );
}
