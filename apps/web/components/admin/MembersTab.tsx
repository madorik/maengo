import { type AdminRange, trendRange } from "@/lib/admin-range";
import type { AdminHeard, AdminMembers } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { MembersView } from "./MembersView";

// 관리자 회원 탭(2026-12-03 개편, 사용자 '사람은 회원'). DB 함수 admin_members와 가입한 주별 들은 사람(admin_heard, 2026-12-29)을 부르고 그리기는 MembersView.

export async function MembersTab({ range, today }: { range: AdminRange; today: string }) {
  const trend = trendRange(range);
  const [members, heardRes] = await Promise.all([
    db.rpc("admin_members", { p_from: range.from, p_to: range.to, p_trend_from: trend.from }),
    db.rpc("admin_heard", { p_from: range.from, p_to: range.to }),
  ]);
  const data = must(members, "admin_members") as AdminMembers;
  if (heardRes.error) console.warn("[admin] admin_heard", heardRes.error.message);
  return <MembersView data={data} heard={heardRes.error ? null : (heardRes.data as AdminHeard)} range={range} today={today} trend={trend} />;
}
