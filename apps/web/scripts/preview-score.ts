// 오늘 국내 증시 비율 채점(2026-12-25 사용자 '모두 다 해', 맹고-문서/reports/맹고 새 방향 투자자 요구 기능.md 제안 1).
// 2026-12-29부터 화면에는 한쪽을 고른 예상 대신 코스피 종가가 오를·내릴 비율을 막대로 보인다(core/market-call closeOdds·PREVIEW_PUBLIC). 화면의 맞음·빗나감은 하루치라, 비율이 제대로인지는 모아서 본다:
// ① 60%라고 한 날들이 정말 60%쯤 그렇게 끝났는지 ② 늘 지난 비율만 말하는 것보다 어긋남(브라이어)이 작은지. 어긋남이 더 큰 채 이어지면 PREVIEW_PUBLIC을 끈다.
// 채점 기준은 코스피 종가가 전 거래일 종가 대비 몇 %였는지(네이버 증권 일별 시세). 운영 DB는 읽기만 한다(공통 이슈 분석 briefing_insights의 preview.odds, 12-29 전에 저장한 것은 비율이 없어 뺀다).
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/preview-score.ts [거래일 수=60]
import { isMarketClosedDate } from "@maengo/core/kst";
import { ODDS_WINDOW, isOdds, scoreOdds, type DailyBar, type MarketOdds } from "@maengo/core/market-call";
import { db } from "@/lib/server/db";

const DAYS = Math.max(1, Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 60));

const num = (s: unknown) => Number(String(s ?? "").replaceAll(",", ""));

/** 네이버 일별 시세는 한 번에 60줄까지 준다 */
async function kospiBars(n: number): Promise<DailyBar[]> {
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(n / 60) }, async (_, i) => {
      const res = await fetch(`https://m.stock.naver.com/api/index/KOSPI/price?pageSize=60&page=${i + 1}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`네이버 일별 시세 HTTP ${res.status}`);
      return (await res.json()) as { localTradedAt?: string; openPrice?: string; closePrice?: string }[];
    }),
  );
  return pages.flat().map((r) => ({ day: String(r.localTradedAt ?? "").slice(0, 10), open: num(r.openPrice), close: num(r.closePrice) })).filter((b) => b.day && b.close > 0);
}

async function records(since: string): Promise<{ day: string; odds: MarketOdds }[]> {
  const { data, error } = await db
    .from("briefing_insights")
    .select("date,odds:data->preview->odds")
    .eq("slot", "am")
    .like("ids", "%|common")
    .gte("date", since)
    .not("data->preview->odds", "is", null)
    .order("date");
  if (error) throw new Error(error.message);
  const byDay = new Map<string, { day: string; odds: MarketOdds }>();
  for (const r of (data ?? []) as { date: string; odds: unknown }[]) if (isOdds(r.odds) && !byDay.has(r.date) && !isMarketClosedDate(r.date)) byDay.set(r.date, { day: r.date, odds: r.odds });
  return [...byDay.values()];
}

const bars = await kospiBars(DAYS + ODDS_WINDOW + 1);
const since = bars.map((b) => b.day).sort().at(-DAYS) ?? "2026-12-29";
const list = await records(since);
const s = scoreOdds(list, bars);
console.log(`비율을 보인 아침 ${list.length}일 (${since}부터), 채점 ${s.n}일`);
if (s.n) {
  console.log(`어긋남(작을수록 좋음): 맹고 ${s.brier.toFixed(3)}, 늘 지난 비율만 말하면 ${s.baseBrier.toFixed(3)}`);
  console.log(`큰 쪽으로 끝난 날: ${s.top}/${s.n} (${Math.round((s.top / s.n) * 100)}%)`);
  for (const b of s.bins) console.log(`  큰 쪽을 ${b.from}%대${b.from === 70 ? " 이상" : ""}로 말한 ${b.n}일: 말한 몫 평균 ${Math.round(b.said)}%, 실제 ${Math.round((b.hit / b.n) * 100)}%`);
}
if (s.n < 20) console.log(`\n아직 ${20 - s.n}거래일 더 모아야 판단할 수 있어요(20거래일 이상).`);
process.exit(0);
