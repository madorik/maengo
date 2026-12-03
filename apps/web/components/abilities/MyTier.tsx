"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { TierId } from "@maengo/core/abilities";
import { MangoIcon } from "@/components/MangoIcon";
import { useProfileMaybe } from "@/components/providers/ProfileProvider";
import { TIER_EVENT } from "@/lib/gains";
import { TierBadge } from "./TierBadge";

const MyTierContext = createContext<TierId | null>(null);

/**
 * 내 등급(2026-12-03 사용자 '맹고 아이콘을 자신의 등급으로 보여지게 하자'). (app) 레이아웃이 서버에서 처음 등급을 주고,
 * 도장 때 등급이 바뀌면(StampToast가 TIER_EVENT를 보낸다) 그 자리에서 바꾼다
 */
export function MyTierProvider({ initial, children }: { initial: TierId; children: React.ReactNode }) {
  const [tier, setTier] = useState<TierId>(initial);
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<TierId>).detail;
      if (t) setTier(t);
    };
    window.addEventListener(TIER_EVENT, on);
    return () => window.removeEventListener(TIER_EVENT, on);
  }, []);
  return <MyTierContext.Provider value={tier}>{children}</MyTierContext.Provider>;
}

export const useMyTier = () => useContext(MyTierContext);

/**
 * 듣기 화면의 맹고 아이콘: 앱 아이콘과 같은 남색 바탕에 내 등급의 소리 막대 맹고(그린은 초록 세 막대 … 골드는 금빛).
 * 등급을 모르는 곳(레이아웃 밖)에선 원래 앱 아이콘. 로그인·소개 같은 브랜드 자리는 MangoIcon 그대로 쓴다
 */
export function MyMangoIcon({ className = "size-8", round = false }: { className?: string; round?: boolean }) {
  const tier = useMyTier();
  // Premium은 모든 맹고 아이콘이 골드 맹고(2026-12-03 사용자 '프리미엄은 모든 아이콘 영역에 골드맹고를')
  const premium = useProfileMaybe()?.plan === "plus";
  if (premium) return <TierMango tier="gold" className={className} round={round} />;
  if (!tier) return <MangoIcon className={className} round={round} />;
  return <TierMango tier={tier} className={className} round={round} />;
}

/**
 * 앱 안의 브랜드 맹고 자리(오늘 화면 준비 중, 데스크톱 로고, 알림 목록 등): Free는 원래 앱 아이콘, Premium은 골드 맹고(2026-12-03 사용자).
 * 앱 받기 안내·소개·로그인처럼 밖으로 보이는 자리는 MangoIcon 그대로 쓴다
 */
export function BrandMango({ className = "size-8", round = false }: { className?: string; round?: boolean }) {
  const premium = useProfileMaybe()?.plan === "plus";
  return premium ? <TierMango tier="gold" className={className} round={round} /> : <MangoIcon className={className} round={round} />;
}

/** 앱 아이콘과 같은 남색 바탕 위 소리 막대 맹고 */
function TierMango({ tier, className, round }: { tier: TierId; className: string; round: boolean }) {
  return (
    <span aria-hidden="true" className={`relative inline-grid shrink-0 place-items-center overflow-hidden bg-[#1B1F3B] ${round ? "rounded-full" : "rounded-[22.5%]"} ${className}`}>
      <TierBadge tier={tier} className="size-[86%]" />
    </span>
  );
}
