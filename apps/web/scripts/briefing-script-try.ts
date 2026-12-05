// 브리핑 듣기 대본 시안 뽑기(2026-12-05, 시험용). 로컬 개발 서버의 /api/insight/briefing(세션 쿠키)으로 그 브리핑의 이슈 분석·소식을 받아
// gpt-6-luna로 대본을 쓰고 다듬은 결과·글자 수·어림 시간을 찍는다. DB에 쓰지 않는다(사용량 기록도 남기지 않는다).
// 실행(apps/web에서): node --env-file=.env.local --import tsx scripts/briefing-script-try.ts <쿠키 파일> <YYYY-MM-DD> <am|pm>
import { readFileSync } from "node:fs";
import { OPENAI_MODELS } from "@maengo/core/ai";
import { BRIEFING_EDIT_SYSTEM, BRIEFING_SCRIPT_SCHEMA, briefingEditPrompt, briefingScriptPrompt, briefingScriptSystem, briefingScriptSeconds, cleanBriefingScript, type BriefingScriptInput } from "@maengo/core/briefing-script";
import { openaiChatJson } from "@maengo/core/openai";

const [, , tokenFile, date = "2026-12-02", slot = "am"] = process.argv;
const token = readFileSync(tokenFile!, "utf8").trim();
const res = await fetch(`http://localhost:3200/maengo/api/insight/briefing?d=${date}&slot=${slot}`, { headers: { cookie: `maengo_session=${token}; maengo_signed_in=1` } });
if (!res.ok) throw new Error(`briefing ${res.status}`);
type Flow = { title: string; claim?: string; fact?: string; effect?: string; figure?: { label: string; value: string }; watch?: string[]; watchDates?: string[] };
const got = (await res.json()) as { items: { title: string; short: string; body: string[] }[]; insight: { headline?: string; flows: Flow[] } | null };
const d = new Date(`${date}T00:00:00Z`);
const input: BriefingScriptInput = {
  dateLabel: `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${"일월화수목금토"[d.getUTCDay()]}요일`,
  slotLabel: slot === "pm" ? "퇴근길" : "출근길",
  headline: got.insight?.headline ?? "",
  issues: (got.insight?.flows ?? []).map((f) => ({
    title: f.title,
    claim: f.claim,
    fact: f.fact,
    effect: f.effect,
    figure: f.figure,
    watch: (f.watch ?? []).map((text, k) => ({ text, date: f.watchDates?.[k] || undefined })),
  })),
  items: got.items.map((i) => ({ title: i.title, short: i.short, body: i.body })),
};
const source = briefingScriptPrompt(input);
const t0 = Date.now();
let usage = { input: 0, output: 0 };
const raw = await openaiChatJson<unknown>({
  apiKey: process.env.OPENAI_API_KEY!.trim(),
  model: OPENAI_MODELS.summary,
  kind: "briefing_script",
  system: briefingScriptSystem(),
  user: source,
  schema: BRIEFING_SCRIPT_SCHEMA,
  name: "briefing_script",
  timeoutMs: 90_000,
  effort: "medium",
  onUsage: (u) => (usage = { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0 }),
});
const draft = ((raw as { paragraphs?: string[] }).paragraphs ?? []).map((p) => p.trim());
// 두 번째: 데스크 다듬기
const edited = await openaiChatJson<unknown>({
  apiKey: process.env.OPENAI_API_KEY!.trim(),
  model: OPENAI_MODELS.summary,
  kind: "briefing_script_edit",
  system: BRIEFING_EDIT_SYSTEM,
  user: briefingEditPrompt(draft),
  schema: BRIEFING_SCRIPT_SCHEMA,
  name: "briefing_script_edit",
  timeoutMs: 90_000,
  effort: "medium",
  onUsage: (u) => (usage = { input: usage.input + (u.inputTokens ?? 0), output: usage.output + (u.outputTokens ?? 0) }),
});
const ms = Date.now() - t0;
if (process.env.SHOW_DRAFT) console.log(`--- 초안 ---\n${draft.join("\n\n")}\n--- 다듬은 뒤 ---`);
const all = ((edited as { paragraphs?: string[] }).paragraphs ?? []).map((p) => p.trim());
const clean = cleanBriefingScript(edited, source);
console.log(`자료 ${source.length}자 · 이슈 ${input.issues.length}개 · 소식 ${input.items.length}개 · ${OPENAI_MODELS.summary} ${(ms / 1000).toFixed(1)}초 · 토큰 ${usage.input}/${usage.output}`);
console.log(`AI 문단 ${all.length}개 ${all.reduce((n, p) => n + p.length, 0)}자 → 다듬은 뒤 ${clean ? `${clean.length}개 ${clean.reduce((n, p) => n + p.length, 0)}자, 어림 ${Math.floor(briefingScriptSeconds(clean) / 60)}분 ${briefingScriptSeconds(clean) % 60}초` : "버림(null)"}`);
// 최종 원고를 찍고, 다듬기에서 빠진 문장을 따로 찍는다(가운뎃점은 쉼표로 바뀌므로 기호·띄어쓰기를 빼고 견준다)
const key = (p: string) => p.replace(/[\s,·]/g, "");
const keptText = key((clean ?? []).join(""));
for (const p of clean ?? []) console.log(`${p}\n`);
const dropped = all.flatMap((p) => p.split(/(?<=[.?])\s+/)).filter((x) => !keptText.includes(key(x)));
if (dropped.length) console.log(`[빠진 문장]\n${dropped.join("\n")}`);
