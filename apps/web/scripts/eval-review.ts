// 브리핑 검수 시험(2026-12-26 사용자 '한번 만들어지면 한 번 검증하는게 필요하지 않나?', lib/briefing-review.ts).
// 최근 브리핑(그때 저장된 글, 공통 브리핑 전 날은 회원 한 사람 것)을 검수에 넣어 무엇을 짚고 어떻게 고치는지 본다. 운영 DB는 읽기만 하고 고친 글은 저장하지 않는다.
// AI 비용 기록(usage_log)도 남기지 않는다(사용 기록 없는 호출을 넘긴다). 브리핑마다 AI 한 번, 몇 원.
// 손으로 고치기 전 글(BEFORE_HAND_FIX)은 그 글로 바꿔 넣어 검수가 잡았을지 본다.
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/eval-review.ts [며칠=14] [2026-12-26:am,…]
import { OPENAI_MODELS } from "@maengo/core/ai";
import { marketFactLine } from "@maengo/core/issue";
import { addDays, kstDate } from "@maengo/core/kst";
import { openaiChatJson } from "@maengo/core/openai";
import { advises, dayLine, type BriefingInsight } from "@/lib/server/briefing-insight";
import { reviewBriefing, type ReviewAsk } from "@/lib/server/briefing-review";
import { db } from "@/lib/server/db";
import { pastBriefingItems } from "@/lib/server/feed";
import { ratesNow } from "@/lib/server/markets";
import { loadProfile } from "@/lib/server/profile";
import type { TodayData } from "@/lib/types";
import type { TapeQuote } from "@/lib/market-tape";

const DAYS = Number(process.argv[2] ?? 14);
const ONLY = process.argv[3]?.split(",").filter(Boolean) ?? null;

/** 운영에서 손으로 고치기 전 글(그때 나간 글) */
const BEFORE_HAND_FIX: Record<string, Partial<BriefingInsight>> = {
  // 12-26 사용자 '오늘 제목이 아래인데, 문맥이 어색하잖아' → 회원 36명 줄을 손으로 고쳤다
  "2026-12-26:am": { headline: "비트코인 5만 달러 돌파 뒤 후퇴, 해킹에 상승폭 반납…" },
};

const ask: ReviewAsk = (req) =>
  openaiChatJson({ apiKey: process.env.OPENAI_API_KEY!.trim(), model: OPENAI_MODELS.insight, kind: "insight_review_eval", system: req.system, user: req.user, schema: req.schema, name: "briefing_review", timeoutMs: 35_000, effort: "medium" });

const quoteLine = (q: TapeQuote) => `${q.name} ${q.value} ${q.pct}`.trim();
/** 그때 서버가 준 숫자 대신 저장된 숫자 칸·흐름 시장 숫자로(시험에서 '소식에 없는 숫자'로 잘못 짚지 않게) */
function knownOf(x: BriefingInsight): string[] {
  return [
    ...(x.overnight?.quotes ?? []).map(quoteLine),
    ...(x.preview?.quotes ?? []).map(quoteLine),
    ...(x.close?.quotes ?? []).map(quoteLine),
    x.close ? `${x.close.who} ${x.close.where}` : "",
    ...x.flows.flatMap((f) => (f.markets ?? []).map((m) => marketFactLine(m) ?? "")),
    ...(x.ops ?? []),
  ].filter(Boolean);
}

const today = kstDate();
const { data: rows, error } = await db
  .from("briefing_insights")
  .select("user_id,date,slot,created_at,ids,data")
  .gte("date", addDays(today, -(DAYS - 1)))
  .order("created_at", { ascending: true })
  .limit(3000);
if (error) throw new Error(error.message);
// 공통 브리핑(12-25 오후부터) 전 날은 회원마다 만든 분석이라 브리핑마다 먼저 만든 줄 하나를 본다(검수할 칸은 같다)
type Row = { user_id: string; date: string; slot: "am" | "pm"; data: BriefingInsight };
const byBriefing = new Map<string, Row[]>();
for (const r of [...(rows as (Row & { ids: string })[])].sort((a, b) => Number(b.ids?.endsWith("|common")) - Number(a.ids?.endsWith("|common")))) {
  const k = `${r.date}:${r.slot}`;
  if (ONLY && !ONLY.includes(k)) continue;
  if (!r.data?.flows?.length) continue;
  byBriefing.set(k, [...(byBriefing.get(k) ?? []), r]);
}

const tally = { briefings: 0, failed: 0, fixed: 0, dropped: 0, kept: 0, ms: [] as number[] };
const out: unknown[] = [];
for (const [k, list] of [...byBriefing].sort((a, b) => a[0].localeCompare(b[0]))) {
  const [date, slot] = k.split(":") as [string, "am" | "pm"];
  let items: TodayData["items"] | null = null;
  let base: BriefingInsight | null = null;
  // 그 브리핑 소식을 다시 읽을 수 있는 회원 줄 하나(보관 기간이 짧은 회원은 건너뛴다)
  for (const r of list.slice(0, 8)) {
    const profile = await loadProfile(r.user_id, { provider: "google", email: null, avatarUrl: null, demo: false });
    if (!profile) continue;
    const got = (await pastBriefingItems(profile, date, slot).catch(() => null)) as TodayData["items"] | null;
    if (got && got.length >= 2) {
      items = got;
      base = r.data;
      break;
    }
  }
  if (!items || !base) {
    console.log(`\n${k}: 소식을 다시 못 읽어 건너뜀`);
    continue;
  }
  const insight = { ...base, ...(BEFORE_HAND_FIX[k] ?? {}) } as BriefingInsight;
  delete (insight as { review?: unknown }).review;
  const reviewed = await reviewBriefing(insight, { items, known: knownOf(insight), date, pm: slot === "pm", dayLine: dayLine(date, slot === "pm"), advises, rates: await ratesNow(date), ask });
  const r = reviewed.review;
  tally.briefings++;
  if (!r || r.error) {
    tally.failed++;
    console.log(`\n${k}: 검수 못 함 ${r?.error ?? ""}`);
    continue;
  }
  tally.ms.push(r.ms);
  console.log(`\n${k} (${r.ms}ms) 큰 제목: ${insight.headline}${BEFORE_HAND_FIX[k] ? "  [손으로 고치기 전 글]" : ""}`);
  if (!r.notes.length) console.log("  짚은 곳 없음");
  for (const n of r.notes) {
    tally[n.action]++;
    console.log(`  ${n.action === "fixed" ? "고침" : n.action === "dropped" ? "뺌" : "그대로"} ${n.key} [${n.kind}] ${n.problem}\n      '${n.before}'${n.after ? `\n    → '${n.after}'` : ""}`);
  }
  out.push({ briefing: k, ms: r.ms, notes: r.notes });
}
const ms = tally.ms.sort((a, b) => a - b);
console.log(
  `\n브리핑 ${tally.briefings}개(검수 못 함 ${tally.failed}) · 고침 ${tally.fixed} · 뺌 ${tally.dropped} · 그대로 ${tally.kept} · 걸린 시간 가운데 ${ms[Math.floor(ms.length / 2)] ?? 0}ms, 가장 김 ${ms.at(-1) ?? 0}ms`,
);
if (process.env.REVIEW_OUT) await import("node:fs").then((fs) => fs.writeFileSync(process.env.REVIEW_OUT!, JSON.stringify(out, null, 2)));
process.exit(0);
