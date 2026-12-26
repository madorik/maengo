"use client";

import { useEffect, useRef } from "react";
import { noteMarketLocked } from "@/app/actions";
import { askBoosterAgain } from "@/lib/booster-check";
import type { MarketKey } from "@/lib/market-board";

/**
 * Free가 가려진 지난 날 분석을 열었다(핫부스터 신호, app/actions.ts noteMarketLocked, 2026-12-26 사용자 '증시 메뉴에도 넣어').
 * 미리 받기로 그려진 것은 세지 않게 화면에 뜬 뒤 부르고, 센 뒤 팝업이 다시 묻게 한다(이번이 두 번째면 바로 뜬다)
 */
export function MarketVisit({ market, day }: { market: MarketKey; day: string }) {
  const sent = useRef("");
  useEffect(() => {
    const key = `${market}/${day}`;
    if (sent.current === key) return;
    sent.current = key;
    void noteMarketLocked(market, day).then(askBoosterAgain, () => {});
  }, [market, day]);
  return null;
}
