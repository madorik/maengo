import { type AdminRange, trendRange } from "@/lib/admin-range";
import type { AdminSales } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { SalesView } from "./SalesView";

// 관리자 매출 탭(2026-12-03 개편, 사용자 '돈 말고 매출'). DB 함수 admin_sales 하나만 부르고 그리기는 SalesView.

export async function SalesTab({ range, today }: { range: AdminRange; today: string }) {
  const trend = trendRange(range);
  const data = must(await db.rpc("admin_sales", { p_from: range.from, p_to: range.to, p_trend_from: trend.from }), "admin_sales") as AdminSales;
  return <SalesView data={data} range={range} today={today} trend={trend} nowIso={new Date().toISOString()} />;
}
