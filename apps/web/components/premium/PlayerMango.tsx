"use client";

import { useEffect, useSyncExternalStore } from "react";
import { MyMangoIcon, useMyTier } from "@/components/abilities/MyTier";
import { playerMorphPending, setPlayerMorph, subscribeTour } from "@/lib/premium-tour";
import { FromMango, GoldMangoSvg } from "./GoldMangoArt";
import s from "./PlayerMango.module.css";

// 떠 있는 플레이어의 맹고(ListenWidget). 평소엔 내 맹고(MyMangoIcon, Premium이면 금빛 맹고).
// Premium 혜택 보기 마지막 '들어 보기'를 누르면(lib/premium-tour.ts setPlayerMorph) 한 번만 지금 맹고(내 등급) → 금빛 맹고로 바뀌는 움직임을
// 보여 주고(고마워요 화면과 같은 움직임, 2026-12-03 사용자 '오른쪽 하단 아이콘이 이렇게 변하는 모션'), 끝나면 원래 아이콘으로 돌아간다

/** 움직임이 끝나는 때(ms, PlayerMango.module.css 마지막 동작 2.1s + 여유) */
const MORPH_MS = 2400;

export function PlayerMango({ className = "", round = false }: { className?: string; round?: boolean }) {
  const morph = useSyncExternalStore(subscribeTour, playerMorphPending, () => false);
  const tier = useMyTier();
  useEffect(() => {
    if (!morph) return;
    const t = window.setTimeout(() => setPlayerMorph(false), MORPH_MS);
    return () => window.clearTimeout(t);
  }, [morph]);
  if (!morph) return <MyMangoIcon round={round} className={className} />;
  return (
    <span className={`${s.wrap} ${className}`}>
      <span aria-hidden="true" className={s.flash} />
      <span aria-hidden="true" className={s.wave} />
      <span aria-hidden="true" className={s.spark} />
      <span className={s.lift}>
        <span className={s.shake}>
          <FromMango tier={tier} className={s.from} />
          <GoldMangoSvg className={s.gold} at={1.1} bar={s.bar} leaf={s.leaf} spk={s.spk} label="맹고" />
        </span>
      </span>
    </span>
  );
}
