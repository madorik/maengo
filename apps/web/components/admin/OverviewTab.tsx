import { type AdminRange, adminHref, trendRange } from "@/lib/admin-range";
import type { AdminHeard, AdminOverview, AdminRates, AdminStay } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { OverviewView } from "./OverviewView";

// 관리자 한눈에 탭(처음 여는 탭, 2026-12-03 개편). DB 함수 admin_overview와 admin_rates(재방문율·리텐션·결제 전환율, 2026-12-08)를 부르고 그리기는 OverviewView.
// 맨 위 전체 가입자 중 들은 사람은 admin_heard, 첫날 들은 사람이 더 남나·매주 온 회원·언제 떠나나는 admin_stay(2026-12-29). 추이는 기간이 짧아도 끝날까지 30일(trendRange).

export async function OverviewTab({ range, today }: { range: AdminRange; today: string }) {
  const trend = trendRange(range);
  const [overview, ratesRes, heardRes, stayRes] = await Promise.all([
    db.rpc("admin_overview", { p_from: range.from, p_to: range.to, p_trend_from: trend.from, p_watch_from: range.from }),
    // 재방문율·리텐션·결제 전환율(2026-12-08). 함수가 아직 없거나 실패해도 탭은 그리고 그 구역만 안내한다
    db.rpc("admin_rates", { p_from: range.from, p_to: range.to, p_trend_from: trend.from }),
    // 전체 가입자 중 들은 사람(2026-12-29). 없거나 실패하면 그 자리만 안내한다
    db.rpc("admin_heard", { p_from: range.from, p_to: range.to }),
    // 첫날 들은 사람이 더 남나, 매주 온 회원, 언제 떠나나(2026-12-29). 위와 같다
    db.rpc("admin_stay"),
  ]);
  const data = must(overview, "admin_overview") as AdminOverview;
  if (ratesRes.error) console.warn("[admin] admin_rates", ratesRes.error.message);
  const rates = ratesRes.error ? null : (ratesRes.data as AdminRates);
  if (heardRes.error) console.warn("[admin] admin_heard", heardRes.error.message);
  if (stayRes.error) console.warn("[admin] admin_stay", stayRes.error.message);
  return (
    <OverviewView
      data={data}
      heard={heardRes.error ? null : (heardRes.data as AdminHeard)}
      stay={stayRes.error ? null : (stayRes.data as AdminStay)}
      rates={rates}
      range={range}
      today={today}
      trend={trend}
      salesHref={adminHref("sales", range)}
      nowIso={new Date().toISOString()}
    />
  );
}
