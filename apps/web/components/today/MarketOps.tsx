import { IconCalendar } from "@/components/icons";

/**
 * 시장 운영 소식 한 줄(2026-12-25 사용자 '모두 다 해', 보고서 제안 3): 국내·미국 휴장, 배당 막차·배당락, 미국 서머타임 전환, 선물·옵션 동시만기, 새해 첫 거래일 늦은 개장.
 * 해당하는 날에만(core/market-days). 이번 주 일정 화면의 날짜 칸이 쓴다(오늘 화면은 2026-12-29부터 머리 아래 오늘 일정 TodayAgenda.tsx). 설명 꼬리표 대신 달력 아이콘 하나, 상자 없이
 */
export function MarketOps({ ops }: { ops: readonly string[] }) {
  if (!ops.length) return null;
  return (
    <ul aria-label="시장 운영 소식" className="mt-5 space-y-1.5 px-1.5">
      {ops.map((o) => (
        <li key={o} className="flex items-baseline gap-2 break-keep text-[14px] font-semibold leading-[1.5] text-ink/80">
          <IconCalendar className="size-4 shrink-0 translate-y-[3px] text-sub" />
          <span>{o}</span>
        </li>
      ))}
    </ul>
  );
}
