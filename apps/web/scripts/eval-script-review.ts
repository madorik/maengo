// 앵커 원고 재검토 시험(2026-12-26 사용자 '응 원고 재검토도 넣어', lib/script-review.ts). 저장된 공통 원고(14일)를
// ① 그대로 넣어 무엇을 짚는지(헛짚음을 눈으로 본다) ② 한 문장의 방향을 뒤집어 넣어 그 문장을 짚는지 본다.
// 운영 DB는 읽기만 하고 고친 원고도 사용 기록도 남기지 않는다. 원고마다 AI 두 번(동시에), 모두 1분 안쪽.
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/eval-script-review.ts [며칠=10]
import { OPENAI_MODELS } from "@maengo/core/ai";
import { briefingScriptPrompt } from "@maengo/core/briefing-script";
import { addDays, kstDate } from "@maengo/core/kst";
import { openaiChatJson } from "@maengo/core/openai";
import { scriptSentences } from "@/lib/script-review";
import { sharedInput } from "@/lib/server/anchor";
import { dayLine } from "@/lib/server/briefing-insight";
import { db } from "@/lib/server/db";
import { ratesNow } from "@/lib/server/markets";
import { reviewScript, type ScriptReviewAsk } from "@/lib/server/script-review";

const ask: ScriptReviewAsk = (req) =>
  openaiChatJson({ apiKey: process.env.OPENAI_API_KEY!.trim(), model: OPENAI_MODELS.insight, kind: "anchor_review_eval", system: req.system, user: req.user, schema: req.schema, name: "script_review", timeoutMs: 35_000, effort: "medium" });

const FLIPS: [RegExp, string][] = [
  [/순매수/, "순매도"],
  [/순매도/, "순매수"],
  [/올랐/, "내렸"],
  [/상승/, "하락"],
  [/하락/, "상승"],
  [/늘었/, "줄었"],
  [/줄었/, "늘었"],
  [/동결/, "인상"],
  [/확대/, "축소"],
];

/** 앞에서부터 방향 말이 있는 첫 문장을 뒤집는다 */
function flip(paragraphs: string[]): { paragraphs: string[]; key: string } | null {
  for (const [key, s] of scriptSentences(paragraphs)) {
    const f = FLIPS.find(([re]) => re.test(s));
    if (!f || key.startsWith("1-")) continue;
    return { key, paragraphs: paragraphs.map((p) => p.replace(s, s.replace(f[0], f[1]))) };
  }
  return null;
}

const { data } = await db.from("briefing_anchors").select("date,slot,data").gte("date", addDays(kstDate(), -Number(process.argv[2] ?? 10))).order("date");
const rows = (data ?? []) as { date: string; slot: "am" | "pm"; data: { paragraphs: string[] } }[];
const out = await Promise.all(
  rows.map(async (r) => {
    const input = (await sharedInput(r.date, r.slot).catch(() => null))?.input;
    if (!input) return null;
    const source = briefingScriptPrompt(input);
    const bad = flip(r.data.paragraphs);
    const opts = { ask, rates: await ratesNow(r.date) };
    const [plain, flipped] = await Promise.all([reviewScript(r.data.paragraphs, source, dayLine(r.date, r.slot === "pm"), opts), bad ? reviewScript(bad.paragraphs, source, dayLine(r.date, r.slot === "pm"), opts) : null]);
    return { r, plain, bad, flipped };
  }),
);
const ok = out.filter((x) => !!x);
let hit = 0;
let planted = 0;
for (const { r, plain, bad, flipped } of ok) {
  console.log(`\n## ${r.date} ${r.slot} ${plain.review.ms}ms ${plain.review.error ?? ""}`);
  for (const n of plain.review.notes) console.log(`  [${n.action}/${n.kind}] ${n.key} ${n.problem}\n     전: ${n.before}${n.after ? `\n     후: ${n.after}` : ""}\n     자료: ${n.evidence ?? "-"}`);
  if (!bad || !flipped) continue;
  planted++;
  const n = flipped.review.notes.find((x) => x.key === `원고 ${bad.key}`);
  if (n) hit++;
  console.log(`  뒤집은 문장 ${bad.key}: ${n ? `${n.action} → ${n.after ?? "뺌"}` : `놓침: ${scriptSentences(bad.paragraphs).get(bad.key)}`}`);
}
const ms = ok.map((x) => x.plain.review.ms).sort((a, b) => a - b);
console.log(`\n원고 ${ok.length}편, 원본에서 짚은 곳 ${ok.reduce((t, x) => t + x.plain.review.notes.length, 0)}, 뒤집은 문장 잡음 ${hit}/${planted}, 가운데 ${ms[Math.floor(ms.length / 2)]}ms·가장 김 ${ms.at(-1)}ms`);
process.exit(0);
