import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { IconBack } from "@/components/icons";
import { Move, WhyDetail } from "@/components/market/MarketParts";
import { MarketVisit } from "@/components/market/MarketVisit";
import { isMarketKey, MARKET_NAME, slashDay } from "@/lib/market-board";
import { marketDay } from "@/lib/server/market-board";
import { entitlements } from "@/lib/server/profile";
import { requireProfile } from "@/lib/server/session";

type Props = { params: Promise<{ key: string; day: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: isMarketKey(key) ? MARKET_NAME[key] : "증시" };
}

// '크게 움직인 날'을 누르면: 그날 값, 까닭, 기사로 쓴 분석, 읽은 기사(지난 날은 Premium만, 2026-12-26)
export default async function MarketDayPage({ params }: Props) {
  const [profile, { key, day }] = await Promise.all([requireProfile(), params]);
  if (!isMarketKey(key) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) notFound();
  const data = await marketDay(key, day, entitlements(profile).reports);
  // 14일이 지났거나 까닭이 없는 날이면 그 시장 화면으로
  if (!data) redirect(`/market/${key}`);
  const name = MARKET_NAME[key];
  return (
    <div className="mx-auto max-w-[640px]">
      <header className="flex min-h-14 items-center gap-1 px-2.5">
        <Link href={`/market/${key}`} aria-label={`${name} 화면으로`} className="flex size-11 items-center justify-center text-ink">
          <IconBack className="size-6" />
        </Link>
        <h1 className="text-[18px] font-extrabold tracking-[-0.03em]">{name}</h1>
      </header>
      <section aria-label={`${name} ${slashDay(day)}`} className="px-5 pb-6 pt-2">
        <p className="text-[13.5px] font-semibold tabular-nums text-sub">{`${slashDay(day)} 마감`}</p>
        <p className="mt-1.5 flex items-baseline gap-2.5">
          <span className="text-[32px] font-extrabold tabular-nums tracking-[-0.03em]">{data.value}</span>
          <Move row={data} className="text-[19px]" />
        </p>
      </section>
      <WhyDetail data={data} showWhy />
      {/* 까닭까지 가려진 지난 날만 센다(가장 최근 날은 까닭 한 줄이 보인다) */}
      {data.locked && !data.why && <MarketVisit market={key} day={day} />}
    </div>
  );
}
