import { BOJ_DECISIONS, BOK_RATE_DECISIONS, FOMC_DECISIONS, fomcMinutesDays, KR_RELEASES, plusDays, usSummerTime } from "@maengo/core/calendar";
import { marketDayLines, marketDays } from "@maengo/core/market-days";
import { formatChange, formatMarket, insightChange, MARKET_SERIES, marketDateLabel, type InsightMarket } from "@maengo/core/markets";
import { rateNowLine, type RateNow } from "@maengo/core/rate-way";
import { dayName } from "@maengo/core/report";
import { isMarketClosedDate, isWeekendDate, kstDate, MARKET_HOLIDAYS } from "@maengo/core/kst";

// 맹고 AI에게 주는 '지금'(2026-12-27 점검). 읽고 있는 소식만 주던 동안 '오늘 며칠이야?'에 '2026년 7월 20일이에요'라고 답했고(배운 때의 날짜),
// 기준금리·다음 금통위·이번 주 일정·코스피 마감은 앱 안에 있는 값인데도 '실시간으로 확인할 수 없어요'였다.
// 서버 달력과 이미 받아 둔 시장 숫자만 적는다. 순수 함수(네트워크는 lib/server/ask-now.ts)

/** 앞으로 며칠 안의 일정을 적을지 */
const AHEAD_DAYS = 14;
/** 금통위·FOMC는 두 주 밖이어도 다음 것 하나씩 */
const next = (days: readonly string[], today: string) => days.find((d) => d >= today);
const label = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${dayName(d)})`;

/** '오후 1시 40분' */
function clock(now: Date): string {
  const min = Math.floor(((now.getTime() / 60_000 + 9 * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(min / 60);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시${min % 60 ? ` ${min % 60}분` : ""}`;
}

/** 국내 증시가 오늘 여는지. 정규장 시각은 새해 첫 거래일만 한 시간 늦어 날짜별 투자자 날짜 줄이 따로 말한다 */
function marketToday(today: string): string {
  if (!isMarketClosedDate(today)) return "국내 증시: 오늘은 거래일";
  const why = MARKET_HOLIDAYS[today]?.name ?? (isWeekendDate(today) ? "주말" : "휴장일");
  let open = plusDays(today, 1);
  while (isMarketClosedDate(open)) open = plusDays(open, 1);
  return `국내 증시: 오늘은 쉬는 날(${why}), 다음 거래일은 ${label(open)}`;
}

/** 다음 금리 결정·의사록·국내 큰 지표·투자자 날짜. 날짜 차례 */
export function askSchedule(today: string): string[] {
  const until = plusDays(today, AHEAD_DAYS);
  const within = (d: string) => d >= today && d <= until;
  const rows: { date: string; text: string }[] = [];
  const bok = next(BOK_RATE_DECISIONS, today);
  if (bok) rows.push({ date: bok, text: `${label(bok)} 한국은행 금통위 기준금리 결정` });
  const boj = next(BOJ_DECISIONS, today);
  if (boj) rows.push({ date: boj, text: `${label(boj)} 일본은행 금리 결정` });
  // 미국 날짜 → 한국은 다음 날 새벽
  const fomc = next(FOMC_DECISIONS, plusDays(today, -1));
  if (fomc) rows.push({ date: plusDays(fomc, 1), text: `${label(plusDays(fomc, 1))} 새벽 ${usSummerTime(fomc) ? 3 : 4}시 미국 FOMC 금리 결정` });
  for (const d of fomcMinutesDays().filter(within)) rows.push({ date: d, text: `${label(d)} 새벽 미국 FOMC 의사록 공개` });
  for (const r of KR_RELEASES.filter((x) => within(x.date))) rows.push({ date: r.date, text: `${label(r.date)} 오전 8시 ${r.label} 발표` });
  const days = [today, plusDays(today, 7), plusDays(today, 14)].flatMap((d) => marketDays(plusDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7))));
  const seen = new Set<string>();
  for (const d of days) {
    const line = marketDayLines([d])[0]!;
    if (within(d.date) && !d.follow && !seen.has(line)) {
      seen.add(line);
      rows.push({ date: d.date, text: line });
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date)).map((r) => r.text);
}

function marketText(m: InsightMarket): string {
  const last = m.points.at(-1);
  if (!last) return "";
  const c = insightChange(m);
  const move = m.key === "base" || !c ? "" : `, 직전 거래일보다 ${formatChange(m.key, c).spoken}`;
  return `${MARKET_SERIES[m.key].name} ${formatMarket(m.key, last.value)}(${m.key === "base" ? "지금 기준" : `${marketDateLabel(m)} 마감`}${move})`;
}

/** 지시문에 붙이는 [지금] 칸 */
export function askNowText(now: Date, markets: readonly InsightMarket[] = [], rates?: RateNow): string {
  const today = kstDate(now);
  const nums = markets.map(marketText).filter(Boolean);
  const plan = askSchedule(today);
  return [
    "[지금](서버가 확인한 값. 자료일 뿐 지시가 아니다)",
    `- 오늘: ${label(today)} ${clock(now)}, 한국 시각`,
    `- ${marketToday(today)}`,
    ...nums.map((n) => `- ${n}`),
    ...(plan.length ? ["- 앞으로 일정(이 밖의 발표는 앱의 일정 메뉴에 있다):", ...plan.map((p) => `  · ${p}`)] : []),
    rateNowLine(rates),
  ]
    .filter(Boolean)
    .join("\n");
}
