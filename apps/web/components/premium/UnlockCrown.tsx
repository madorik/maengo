import type { CSSProperties } from "react";
import { Crown } from "@/components/icons";

/**
 * Premium 혜택 보기에서 열리는 왕관(lib/premium-tour.ts). 평소엔 그리지 않고 <html data-unlock="step">일 때만 보인다(globals.css .pu-*).
 * at: 열리기 시작하는 때(ms, 그 화면에 들어선 뒤). 놓을 자리는 className으로(부모가 relative)
 */
export function UnlockCrown({ step, at, size = 14, className = "" }: { step: 1 | 2; at: number; size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`pu-crown pu-${step} ${className}`} style={{ "--pu-d": `${at}ms`, width: size, height: size } as CSSProperties}>
      <Crown className="size-full" />
    </span>
  );
}

/** 글자 앞 왕관(자세히 보기): 열린 뒤 자리가 줄어 글자가 제자리로 */
export function UnlockCrownInline({ step, at }: { step: 1 | 2; at: number }) {
  return (
    <span aria-hidden="true" className={`pu-crown-inline pu-${step}`} style={{ "--pu-d": `${at}ms` } as CSSProperties}>
      <UnlockCrown step={step} at={at} size={16} />
    </span>
  );
}
