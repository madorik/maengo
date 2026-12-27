import type { Metadata } from "next";
import Link from "next/link";
import { BigDays, MarketChart, MarketRows, More, Move } from "@/components/market/MarketParts";
import { Phrases } from "@/components/ui/Phrases";
import { MARKET_NAME, OTHERS, US_INDEXES } from "@/lib/market-board";
import { marketBoard, type MarketRow } from "@/lib/server/market-board";
import { entitlements } from "@/lib/server/profile";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "증시" };

// 증시(2026-12-26 사용자 '1안으로 하자'): 코스피가 왜 움직였나(남색 머리·한 달 그래프) → 크게 움직인 날 → 미국 증시 → 환율·금리·유가.
// 앞날 예상은 싣지 않는다. 오늘 까닭은 모두에게, 지난 날 까닭은 Premium(lib/server/market-board.ts)
export default async function MarketPage() {
  const profile = await requireProfile();
  const { focus, rows } = await marketBoard(entitlements(profile).reports);
  const pick = (keys: readonly (keyof typeof rows)[]) => keys.map((k) => rows[k]).filter((r): r is MarketRow => !!r);
  const us = pick(US_INDEXES);
  const others = pick(OTHERS);
  const kosdaq = rows.kosdaq;
  const fx = rows.usdkrw;
  // 뉴욕 네 지수의 때가 같으면 제목 옆에 한 번만
  const usWhen = us.length && us.every((r) => r.when === us[0]!.when) ? us[0]!.when : undefined;

  if (!focus && !us.length && !others.length) {
    return <p className="mx-auto max-w-[640px] px-5 pt-10 text-[16px] font-bold leading-relaxed">지금은 시세를 받지 못했어요. 잠시 뒤 다시 열어 주세요</p>;
  }
  return (
    <div className="mx-auto max-w-[640px]">
      <h1 className="sr-only">증시</h1>
      {focus && (
        <section aria-label="코스피" className="bg-[#1F2340] px-5 pb-5 pt-5 text-white">
          <Link href="/market/kospi" className="block text-white no-underline">
            <p className="flex items-center justify-between text-[13.5px] font-semibold tabular-nums text-[#B9BED4]">
              {focus.when}
              <More />
            </p>
            <h2 className="mt-1.5 text-balance break-keep text-[26px] font-extrabold leading-[1.35] tracking-[-0.04em]">
              <Phrases text={focus.head} />
            </h2>
            <p className="mb-1.5 mt-3 flex items-baseline gap-2.5">
              <span className="text-[32px] font-extrabold tabular-nums tracking-[-0.03em]">{focus.value}</span>
              <Move row={focus} navy className="text-[19px]" />
            </p>
            {focus.chart && <MarketChart geo={focus.chart} name={MARKET_NAME.kospi} navy />}
            {focus.source && <p className="mt-1 text-[12px] text-[#B9BED4]">{focus.source}</p>}
          </Link>
          {(kosdaq || fx) && (
            <div className="mt-3.5 flex flex-wrap justify-between gap-x-3 gap-y-1.5 border-t border-white/15 pt-3.5 text-[14px] text-[#B9BED4]">
              {[kosdaq, fx].map(
                (r) =>
                  r && (
                    <Link key={r.key} href={`/market/${r.key}`} className="whitespace-nowrap text-[#B9BED4] no-underline">
                      {MARKET_NAME[r.key]} <b className="tabular-nums text-white">{r.value}</b> <Move row={r} navy />
                    </Link>
                  ),
              )}
            </div>
          )}
        </section>
      )}
      {focus && <BigDays market="kospi" days={focus.big} />}
      <MarketRows title="미국 증시" note={usWhen} rows={us} />
      <MarketRows title="환율·금리·유가" rows={others} />
    </div>
  );
}
