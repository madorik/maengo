// 브리핑 큰 제목 견주기(2026-12-13 주말 큰 제목 '다해' → '더 남은 개선사항들 찾아봐. 이런것들을 하는 전문가의 스킬이나 도구를 찾아서 활용해봐' → '진행해').
// 지난 브리핑(같은 회원·같은 소식)을 지금 지시로 다시 만들어 그때 나간 큰 제목과 나란히 보이고, 둘 다 같은 기준으로 채점한다.
// 기준(애널리스트 틀·뉴스룸 자료): ① 문장 제목(해요체) ② 퇴근길 장중 숫자(마감 값이 있는데 '장중') ③ 바로 앞 브리핑 큰 제목 되풀이
// ④ 장 쉬는 날 지금 일처럼 쓴 분위기 말 ⑤ 예상대로 나온 결과에 '예상대로'가 없거나 쇼크·공포를 붙임. 하루 알림 열람이 0~3명이라 A/B 대신 이것으로 본다.
// 운영 DB는 읽기만 한다(draftBriefingInsight는 저장하지 않고, 이슈 카드도 saveCards 없이 읽기만). 비용 기록만 usage_log에 insight_eval로 남는다(브리핑마다 AI 한 번, 몇십 원)
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/eval-headline.ts [브리핑마다 회원 수=2] [2026-12-11:pm,2026-12-10:am]
import { OPENAI_MODELS } from "@maengo/core/ai";
import { isMarketClosedDate } from "@maengo/core/kst";
import { COMMON_BRIEFING } from "@maengo/core/sections";
import { draftBriefingInsight } from "@/lib/server/briefing-insight";
import { getUserContext } from "@/lib/server/user-context";
import { db } from "@/lib/server/db";
import { pastBriefingItems } from "@/lib/server/feed";
import { openAiKey, openaiJson } from "@/lib/server/openai";
import { loadProfile } from "@/lib/server/profile";
import type { TodayData } from "@/lib/types";

const PER = Number(process.argv[2] ?? 2);
/** 기본: 주말 넷, 급락 날 퇴근길, 예상대로 나온 FOMC 다음 아침 둘 */
const DEFAULT = "2026-12-12:am,2026-12-12:pm,2026-12-13:am,2026-12-11:pm,2026-12-10:am,2026-12-11:am";
const SLOTS = (process.argv[3] ?? DEFAULT).split(",").map((x) => {
  const [date, slot] = x.split(":") as [string, "am" | "pm"];
  return { date, slot };
});

const generate = (req: { system: string; user: string; schema: unknown }) =>
  openaiJson<Record<string, unknown>>({ apiKey: openAiKey()!, model: OPENAI_MODELS.insight, kind: "insight_eval", system: req.system, user: req.user, schema: req.schema as never, name: "briefing_insight", timeoutMs: 60_000 });

/** 글자 두 개씩 겹침(띄어쓰기·문장부호 뺌): 짧은 쪽 기준 35% 넘게 겹치면 같은 이야기 */
const grams = (t: string) => {
  const s = t.replace(/[\s.,…·'"“”‘’[\]()<>!?-]/g, "");
  return new Set([...Array(Math.max(0, s.length - 1))].map((_, i) => s.slice(i, i + 2)));
};
function sameStory(a: string, b: string): boolean {
  const [x, y] = [grams(a), grams(b)];
  if (x.size < 3 || y.size < 3) return false;
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].filter((g) => large.has(g)).length / small.size >= 0.35;
}

const MOOD = /공포|휘청|출렁|패닉|비상|확산|얼어붙|직격탄|쇼크|충격/;
type Flag = "문장" | "장중" | "되풀이" | "쉬는날 분위기" | "예상대로 빠짐";
function flagsOf(h: string, o: { pm: boolean; closed: boolean; prior: string[]; expectedEvent: RegExp | null }): Flag[] {
  const out: Flag[] = [];
  if (/(?:요|니다)[.!]?$/.test(h)) out.push("문장");
  if (o.pm && !o.closed && /장중/.test(h)) out.push("장중");
  if (o.prior.some((p) => sameStory(h, p))) out.push("되풀이");
  if (o.closed && MOOD.test(h)) out.push("쉬는날 분위기");
  if (o.expectedEvent?.test(h) && (!/예상대로|예상 수준|예상과 같/.test(h) || /쇼크|충격|공포|날벼락/.test(h))) out.push("예상대로 빠짐");
  return out;
}

/** 바로 앞 브리핑 둘의 큰 제목(그때 나간 것) */
async function priorOf(userId: string, date: string, slot: "am" | "pm"): Promise<string[]> {
  const { data } = await db.from("briefing_insights").select("date,slot,headline:data->>headline").eq("user_id", userId).lte("date", date).order("date", { ascending: false }).limit(6);
  const key = (d: string, s: string) => `${d}|${s === "pm" ? 1 : 0}`;
  return ((data ?? []) as { date: string; slot: string; headline: string | null }[])
    .filter((r) => r.headline && key(r.date, r.slot) < key(date, slot))
    .sort((a, b) => key(b.date, b.slot).localeCompare(key(a.date, a.slot)))
    .slice(0, 2)
    .map((r) => r.headline!);
}

/** 그 브리핑 앞 36시간 안에 '예상대로' 나온 결과의 일정 이름(FOMC·CPI 등). 없으면 null */
async function expectedEventOf(date: string, slot: "am" | "pm"): Promise<RegExp | null> {
  const at = Date.parse(`${date}T${slot === "pm" ? "17:10" : "07:10"}:00+09:00`);
  const { data } = await db.from("report_outlooks").select("data").gte("start_date", new Date(at - 14 * 86400_000).toISOString().slice(0, 10)).lte("start_date", date);
  const names: string[] = [];
  for (const row of (data ?? []) as { data: { events?: { title: string }[]; results?: Record<string, { at: string; call?: string }> } }[]) {
    for (const [k, r] of Object.entries(row.data.results ?? {})) {
      const t = Date.parse(r.at);
      if (t > at || t <= at - 36 * 3600_000 || !/예상대로/.test(r.call ?? "")) continue;
      const title = row.data.events?.[Number(k)]?.title ?? "";
      if (/FOMC|연준/.test(title)) names.push("연준", "FOMC", "기준금리");
      else if (/CPI|물가/.test(title)) names.push("CPI", "물가");
      else if (/고용/.test(title)) names.push("고용");
    }
  }
  return names.length ? new RegExp(names.join("|")) : null;
}

const tally = { old: new Map<Flag, number>(), new: new Map<Flag, number>(), n: 0 };
const add = (m: Map<Flag, number>, fs: Flag[]) => fs.forEach((f) => m.set(f, (m.get(f) ?? 0) + 1));

for (const { date, slot } of SLOTS) {
  const { data: rows, error } = await db.from("briefing_insights").select("user_id,headline:data->>headline").eq("date", date).eq("slot", slot).limit(40);
  if (error) throw new Error(error.message);
  // 서로 다른 큰 제목을 받은 회원부터(같은 제목만 여러 번 보지 않게)
  const seen = new Set<string>();
  const picks = (rows as { user_id: string; headline: string | null }[]).filter((r) => r.headline && !seen.has(r.headline) && !!seen.add(r.headline)).slice(0, PER);
  const expectedEvent = await expectedEventOf(date, slot);
  const closed = isMarketClosedDate(date);
  for (const r of picks) {
    const profile = await loadProfile(r.user_id, { provider: "google", email: null, avatarUrl: null, demo: false });
    if (!profile) continue;
    const items = await pastBriefingItems(profile, date, slot).catch(() => null);
    if (!items || items.length < 2) continue;
    const ctx = await getUserContext(profile.id).catch(() => ({}));
    const data = { date, slot, items, dailyLimit: items.length } as unknown as TodayData;
    const t = Date.now();
    const made = await draftBriefingInsight(profile, data, ctx, generate, { common: COMMON_BRIEFING }).catch((e: unknown) => {
      console.error("만들기 실패", String((e as Error)?.message ?? e).slice(0, 160));
      return null;
    });
    const prior = await priorOf(r.user_id, date, slot);
    const o = { pm: slot === "pm", closed, prior, expectedEvent };
    const before = flagsOf(r.headline!, o);
    const after = made ? flagsOf(made.headline, o) : [];
    tally.n++;
    add(tally.old, before);
    add(tally.new, after);
    console.log(`\n${date} ${slot} (${Date.now() - t}ms)`);
    console.log(`  그때: ${r.headline}${before.length ? `  [${before.join("·")}]` : ""}`);
    console.log(`  새로: ${made?.headline ?? "(못 만듦)"}${after.length ? `  [${after.join("·")}]` : ""}`);
    if (made) console.log(`        알림 "${made.push ?? ""}" · 첫 이슈 "${made.flows[0]?.title ?? ""}" · 둘째 "${made.flows[1]?.title ?? ""}"`);
  }
}
const FLAGS: Flag[] = ["문장", "장중", "되풀이", "쉬는날 분위기", "예상대로 빠짐"];
console.log(`\n채점(브리핑 ${tally.n}개, 그때 → 새로): ${FLAGS.map((f) => `${f} ${tally.old.get(f) ?? 0}→${tally.new.get(f) ?? 0}`).join(" · ")}`);
process.exit(0);
