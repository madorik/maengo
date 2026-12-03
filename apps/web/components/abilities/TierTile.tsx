import type { TierId } from "@maengo/core/abilities";
import { TierBadge } from "./TierBadge";

/**
 * 내 경제 능력치 맨 위 등급 아이콘의 틀: 흰 둥근 네모(카드)(2026-12-03 사용자, 테두리 시안 ②).
 * 얇은 회색 선과 옅은 그림자로 오늘 화면 카드와 같은 결. 안의 맹고는 테두리 없는 TierBadge 그대로
 */
export function TierTile({ tier, className = "size-[84px]" }: { tier: TierId; className?: string }) {
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-[27%] border-[1.5px] border-line bg-paper shadow-[0_4px_12px_rgb(31_35_64/0.08)] ${className}`}>
      <TierBadge tier={tier} className="size-[94%]" />
    </span>
  );
}
