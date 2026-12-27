// '결과에 따라' 시험(2026-12-27 사용자 '응 세 가지 다 고쳐', @maengo/core/issue-watch). 최근 브리핑의 흐름으로 시트 안 항목을 다시 받아 갈래가 어떻게 바뀌는지 본다.
// 운영 DB는 읽기만 하고 만든 글은 저장하지 않는다. 브리핑마다 AI 한두 번, 몇 원(사용 기록에는 남는다: insight_detail).
// 실행(apps/web): node --conditions=react-server --env-file=.env.local --import tsx scripts/eval-outcome.ts [2026-12-26:pm,…]
import { addDays, kstDate } from "@maengo/core/kst";
import { branchFault } from "@maengo/core/issue-watch";
import { fitFlowWatch, fixInsightDates } from "@/lib/issue-outcome";
import { fillDetails, type BriefingInsight } from "@/lib/server/briefing-insight";
import { db } from "@/lib/server/db";
import { pastBriefingItems } from "@/lib/server/feed";
import { loadProfile } from "@/lib/server/profile";

const today = kstDate();
const KEYS = (process.argv[2]?.split(",").filter(Boolean) ?? [`${addDays(today, -1)}:am`, `${addDays(today, -1)}:pm`, `${today}:am`]).map((x) => x.split(":") as [string, "am" | "pm"]);
type Row = { user_id: string; date: string; slot: "am" | "pm"; ids: string; data: BriefingInsight };
/** 그 브리핑 줄 몇 개(공통 줄 먼저). 소식을 다시 읽을 수 있는 회원 것을 쓴다 */
async function rowsOf(date: string, slot: "am" | "pm"): Promise<Row[]> {
  const { data, error } = await db.from("briefing_insights").select("user_id,date,slot,ids,data").eq("date", date).eq("slot", slot).order("created_at", { ascending: true }).limit(8);
  if (error) throw new Error(error.message);
  return (data as Row[]).filter((r) => r.data?.flows?.length).sort((a, b) => Number(b.ids?.endsWith("|common")) - Number(a.ids?.endsWith("|common")));
}
async function read(date: string, slot: "am" | "pm") {
  for (const r of await rowsOf(date, slot)) {
    const profile = await loadProfile(r.user_id, { provider: "google", email: null, avatarUrl: null, demo: false });
    const items = profile && (await pastBriefingItems(profile, date, slot).catch(() => null));
    if (items && items.length >= 2) return { r, items };
  }
  return null;
}
const show = (b: BriefingInsight["flows"][number]["branches"]) => (b ?? []).map((x) => `      ${x.when} → ${x.then}`).join("\n") || "      (없음)";
await Promise.all(
  KEYS.map(async ([date, slot]) => {
    const k = `${date}:${slot}`;
    const found = await read(date, slot);
    if (!found) return console.log(`== ${k} 소식을 다시 읽을 수 없음`);
    const { r, items } = found;
    const byItem = new Map(items.map((i) => [i.clusterId, i]));
    const dated = fixInsightDates(r.data, r.date);
    const bare = {
      ...dated,
      flows: dated.flows.map((f) => {
        const g = { ...fitFlowWatch(f, f.ids.map((id) => byItem.get(id)).filter(Boolean).map((i) => `${i!.title} ${i!.short} ${i!.body.join(" ")}`).join(" ")) };
        for (const key of ["reasons", "counter", "numbers", "branches", "checklist", "numberNote"] as const) delete g[key];
        return g;
      }),
    };
    const got = await fillDetails(bare, items, r.date, r.slot, r.ids?.endsWith("|common"));
    const out = [`== ${k}`];
    r.data.flows.forEach((f, i) => {
      const g = got?.merged[i];
      out.push(`  ${f.title}`, `    볼 것: ${(f.watch ?? []).join(" / ") || "없음"}${JSON.stringify(f.watch) === JSON.stringify(bare.flows[i]!.watch) ? "" : ` → ${(bare.flows[i]!.watch ?? []).join(" / ") || "없음"}`}`, `    전(${branchFault(f.branches) ?? "그대로 둠"})`, show(f.branches), "    뒤", show(g?.branches));
    });
    console.log(out.join("\n"));
  }),
);
process.exit(0);
