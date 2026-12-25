// 오늘의 증시 예상 채점(2026-12-25 사용자 '모두 다 해', 맹고-문서/reports/맹고 새 방향 투자자 요구 기능.md 제안 1).
// 예상은 약 20거래일 화면에 내지 않은 채 기록하고(core/market-call PREVIEW_PUBLIC), 이 스크립트로 기준선 셋과 견준다:
// ① 언제나 보합권 ② 전 거래일 종가 방향 그대로 ③ 밤사이 한국 ETF 방향 그대로. 맹고 예상이 셋보다 나으면 연다.
// 같이 보는 것: 상승 출발 예상일에 종가가 시초가보다 낮았던 비율(높으면 '반대 신호' 줄이 맞다), 보합권 띠별 결과와 시초 갭 크기 분포(띠를 공개 전에 못 박는다).
// 채점 기준은 시초가가 전 거래일 종가 대비 몇 %였는지(네이버 증권 코스피 일별 시세). 운영 DB는 읽기만 한다(공통 이슈 분석 briefing_insights의 preview).
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/preview-score.ts [거래일 수=40]
import { FLAT_BAND, gapSpread, scoreCalls, type CallDir, type CallRecord, type DailyBar } from "@maengo/core/market-call";
import { isMarketClosedDate } from "@maengo/core/kst";
import { db } from "@/lib/server/db";

// 네이버 일별 시세는 한 번에 60줄까지 준다
const DAYS = Math.min(58, Number(process.argv[2] ?? 40));

const num = (s: unknown) => Number(String(s ?? "").replaceAll(",", ""));

async function kospiBars(n: number): Promise<DailyBar[]> {
  const res = await fetch(`https://m.stock.naver.com/api/index/KOSPI/price?pageSize=${n}&page=1`, { cache: "no-store" });
  if (!res.ok) throw new Error(`네이버 일별 시세 HTTP ${res.status}`);
  const rows = (await res.json()) as { localTradedAt?: string; openPrice?: string; closePrice?: string }[];
  return rows.map((r) => ({ day: String(r.localTradedAt ?? "").slice(0, 10), open: num(r.openPrice), close: num(r.closePrice) })).filter((b) => b.day && b.open > 0 && b.close > 0);
}

async function records(since: string): Promise<CallRecord[]> {
  const { data, error } = await db
    .from("briefing_insights")
    .select("date,data->preview")
    .eq("slot", "am")
    .like("ids", "%|common")
    .gte("date", since)
    .not("data->preview", "is", null)
    .order("date");
  if (error) throw new Error(error.message);
  const byDay = new Map<string, CallRecord>();
  for (const r of (data ?? []) as { date: string; preview: { dir?: CallDir; quotes?: { name: string; pct: number }[] } | null }[]) {
    if (!r.preview?.dir || byDay.has(r.date) || isMarketClosedDate(r.date)) continue;
    const ewy = r.preview.quotes?.find((q) => q.name === "한국 ETF")?.pct;
    byDay.set(r.date, { day: r.date, dir: r.preview.dir, ewy: typeof ewy === "number" ? ewy : null });
  }
  return [...byDay.values()];
}

const pct = (a: number, n: number) => (n ? `${a}/${n} (${Math.round((a / n) * 100)}%)` : "0/0");

const bars = await kospiBars(DAYS + 2);
const since = bars.map((b) => b.day).sort()[0] ?? "2026-12-01";
const list = await records(since);
const spread = gapSpread(bars.slice(0, 21));
console.log(`기록한 아침 예상 ${list.length}일 (${since}부터), 코스피 일별 시세 ${bars.length}일`);
console.log(`최근 20거래일 시초 갭 크기: 중앙값 ${spread.median.toFixed(2)}%, 상위 25% ${spread.p75.toFixed(2)}% → 보합권 띠 후보`);
for (const band of [0.3, FLAT_BAND, 1.0, 1.5]) {
  const s = scoreCalls(list, bars, band);
  console.log(
    `\n보합권 ±${band}%${band === FLAT_BAND ? " (지금 기준)" : ""}: 채점 ${s.n}일\n` +
      `  맹고 예상      ${pct(s.mango, s.n)}\n` +
      `  언제나 보합권  ${pct(s.flat, s.n)}\n` +
      `  전날 방향      ${pct(s.prev, s.n)}\n` +
      `  한국 ETF 방향  ${pct(s.ewy, s.n)}\n` +
      `  상승 출발 예상일에 종가 < 시초가: ${pct(s.upFaded[0], s.upFaded[1])}`,
  );
}
if (list.length < 20) console.log(`\n아직 ${20 - list.length}거래일 더 모아야 판단할 수 있어요(20거래일 이상).`);
process.exit(0);
