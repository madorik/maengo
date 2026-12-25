import { type AdminRange, trendRange } from "@/lib/admin-range";
import type { AdminMembers } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { MembersView } from "./MembersView";

// 관리자 회원 탭(2026-12-03 개편, 사용자 '사람은 회원'). DB 함수 admin_members 하나만 부르고 그리기는 MembersView.

export async function MembersTab({ range, today }: { range: AdminRange; today: string }) {
  const trend = trendRange(range);
  const data = must(await db.rpc("admin_members", { p_from: range.from, p_to: range.to, p_trend_from: trend.from }), "admin_members") as AdminMembers;
  return <MembersView data={data} range={range} today={today} trend={trend} />;
}
