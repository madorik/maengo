// 주말 브리핑 큰 제목 견주기(2026-12-13 사용자 '주말엔 어떤 헤드라인을 브리핑 해야 할 지 검토해봐' → '다해').
// 지난 주말 브리핑(같은 회원·같은 소식)을 새 지시(날짜·요일 줄, 주말 규칙, 앞선 큰 제목, 다음 주 일정)로 다시 만들어 그때 나간 큰 제목과 나란히 보인다.
// 운영 DB는 읽기만 한다(draftBriefingInsight는 저장하지 않고, 이슈 카드도 saveCards 없이 읽기만). 비용 기록만 usage_log에 insight_eval로 남는다. AI 호출은 브리핑마다 한 번(약 12번, 몇십 원)
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/eval-weekend-headline.ts [브리핑마다 회원 수=2]
import { OPENAI_MODELS } from "@maengo/core/ai";
import { draftBriefingInsight } from "@/lib/server/briefing-insight";
import { getUserContext } from "@/lib/server/user-context";
import { db } from "@/lib/server/db";
import { pastBriefingItems } from "@/lib/server/feed";
import { openAiKey, openaiJson } from "@/lib/server/openai";
import { loadProfile } from "@/lib/server/profile";
import type { TodayData } from "@/lib/types";

const PER = Number(process.argv[2] ?? 2);
/** 지난 주말 브리핑과, 견줄 평일 하나 */
const SLOTS: { date: string; slot: "am" | "pm" }[] = [
  { date: "2026-12-12", slot: "am" },
  { date: "2026-12-12", slot: "pm" },
  { date: "2026-12-13", slot: "am" },
  { date: "2026-12-06", slot: "am" },
  { date: "2026-12-06", slot: "pm" },
  { date: "2026-12-11", slot: "pm" },
];

const generate = (req: { system: string; user: string; schema: unknown }) =>
  openaiJson<Record<string, unknown>>({ apiKey: openAiKey()!, model: OPENAI_MODELS.insight, kind: "insight_eval", system: req.system, user: req.user, schema: req.schema as never, name: "briefing_insight", timeoutMs: 60_000 });

// 셋째 인자로 몇 개만: 2026-12-12:pm,2026-12-06:pm
const only = process.argv[3]?.split(",");
for (const { date, slot } of SLOTS.filter((x) => !only || only.includes(`${x.date}:${x.slot}`))) {
  const { data: rows, error } = await db.from("briefing_insights").select("user_id,headline:data->>headline").eq("date", date).eq("slot", slot).limit(40);
  if (error) throw new Error(error.message);
  // 서로 다른 큰 제목을 받은 회원부터(같은 제목만 여러 번 보지 않게)
  const seen = new Set<string>();
  const picks = (rows as { user_id: string; headline: string | null }[]).filter((r) => r.headline && !seen.has(r.headline) && !!seen.add(r.headline)).slice(0, PER);
  for (const r of picks) {
    const profile = await loadProfile(r.user_id, { provider: "google", email: null, avatarUrl: null, demo: false });
    if (!profile) continue;
    const items = await pastBriefingItems(profile, date, slot).catch(() => null);
    if (!items || items.length < 2) continue;
    const ctx = await getUserContext(profile.id).catch(() => ({}));
    const data = { date, slot, items, dailyLimit: items.length } as unknown as TodayData;
    const t = Date.now();
    const made = await draftBriefingInsight(profile, data, ctx, generate).catch((e: unknown) => {
      console.error("만들기 실패", String((e as Error)?.message ?? e).slice(0, 160));
      return null;
    });
    console.log(`\n${date} ${slot} (${Date.now() - t}ms)`);
    console.log(`  그때: ${r.headline}`);
    console.log(`  새로: ${made?.headline ?? "(못 만듦)"}`);
    if (made) console.log(`        알림 "${made.push ?? ""}" · 첫 이슈 "${made.flows[0]?.title ?? ""}" · 둘째 "${made.flows[1]?.title ?? ""}"`);
  }
}
process.exit(0);
