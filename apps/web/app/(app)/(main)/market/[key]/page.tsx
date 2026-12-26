import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconBack, IconExternal } from "@/components/icons";
import { BigDays, MarketChart, Move } from "@/components/market/MarketParts";
import { isMarketKey, MARKET_NAME } from "@/lib/market-board";
import { publishedLabel } from "@maengo/core/kst";
import { marketDetail } from "@/lib/server/market-board";
import { entitlements } from "@/lib/server/profile";
import { requireProfile } from "@/lib/server/session";

type Props = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params;
  return { title: isMarketKey(key) ? MARKET_NAME[key] : "증시" };
}

// 시장 하나(2026-12-26 시안 '지수를 누르면'): 값과 까닭, 한 달 그래프, 크게 움직인 날, 까닭의 근거 기사
export default async function MarketDetailPage({ params }: Props) {
  const [profile, { key }] = await Promise.all([requireProfile(), params]);
  if (!isMarketKey(key)) notFound();
  const data = await marketDetail(key, entitlements(profile).reports);
  const name = MARKET_NAME[key];
  return (
    <div className="mx-auto max-w-[640px]">
      <header className="flex min-h-14 items-center gap-1 px-2.5">
        <Link href="/market" aria-label="증시로" className="flex size-11 items-center justify-center text-ink">
          <IconBack className="size-6" />
        </Link>
        <h1 className="text-[18px] font-extrabold tracking-[-0.03em]">{name}</h1>
      </header>
      {!data ? (
        <p className="px-5 pt-4 text-[16px] font-bold leading-relaxed">지금은 시세를 받지 못했어요. 잠시 뒤 다시 열어 주세요</p>
      ) : (
        <>
          <section aria-label={`${name} 지금`} className="px-5 pt-2">
            <p className="text-[13.5px] font-semibold tabular-nums text-sub">{data.focus.when}</p>
            <p className="mt-1.5 flex items-baseline gap-2.5">
              <span className="text-[32px] font-extrabold tabular-nums tracking-[-0.03em]">{data.focus.value}</span>
              <Move row={data.focus} className="text-[19px]" />
            </p>
            {data.focus.why && (
              <p className="mt-1 text-[18px] font-bold leading-[1.45] tracking-[-0.03em]">
                <span className="outcome-mark">{data.focus.why}</span>
              </p>
            )}
            {data.focus.chart && (
              <div className="mt-3">
                <MarketChart geo={data.focus.chart} name={name} />
              </div>
            )}
          </section>
          <BigDays days={data.focus.big} />
          {data.articles.length > 0 && (
            <section aria-labelledby="market-articles" className="border-t-[9px] border-band px-5 pb-3 pt-6">
              <h2 id="market-articles" className="text-[19px] font-extrabold tracking-[-0.035em]">{`관련 기사 ${data.articles.length}개`}</h2>
              <ul className="mt-1.5">
                {data.articles.map((a) => {
                  const cls = "flex items-start gap-3 py-3 text-ink no-underline";
                  const body = (
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-keep text-[15px] font-bold leading-[1.45] tracking-[-0.02em]">{a.title}</span>
                      <span className="mt-0.5 block truncate text-[13px] font-medium text-sub">{[a.outlet, publishedLabel(a.at)].filter(Boolean).join(", ")}</span>
                    </span>
                  );
                  return (
                    <li key={a.url} className="border-t border-line first:border-t-0">
                      {a.token ? (
                        <Link href={`/article/${a.token}`} className={cls}>{body}</Link>
                      ) : (
                        <a href={a.url} target="_blank" rel="noopener noreferrer" className={cls}>
                          {body}
                          <IconExternal aria-label="언론사 원문" className="mt-1 size-4 shrink-0 text-sub" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
