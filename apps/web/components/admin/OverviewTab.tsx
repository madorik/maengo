import { type AdminRange, adminHref, trendRange } from "@/lib/admin-range";
import { type AdminOverview, watchConfig } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { OverviewView } from "./OverviewView";

// 관리자 한눈에 탭(처음 여는 탭, 2026-12-03 개편). DB 함수 admin_overview 하나만 부르고 그리기는 OverviewView.
// 추이는 기간이 짧아도 끝날까지 30일(trendRange), 가장 먼저 보는 숫자는 12-24까지 2026-12-05 가입부터(watchConfig, 그 전 들은 기록 버그).

export async function OverviewTab({ range, today }: { range: AdminRange; today: string }) {
  const trend = trendRange(range);
  const watch = watchConfig(today);
  const data = must(
    await db.rpc("admin_overview", { p_from: range.from, p_to: range.to, p_trend_from: trend.from, p_watch_from: watch.from }),
    "admin_overview",
  ) as AdminOverview;
  return (
    <OverviewView
      data={data}
      range={range}
      today={today}
      trend={trend}
      watchLabel={watch.label}
      salesHref={adminHref("sales", range)}
      membersHref={adminHref("members", range)}
      nowIso={new Date().toISOString()}
    />
  );
}
