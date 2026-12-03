import type { AdminRange } from "@/lib/admin-range";
import type { AdminFeatures } from "@/lib/admin-stats";
import { db, must } from "@/lib/server/db";
import { FeaturesView } from "./FeaturesView";

// 관리자 기능 탭(2026-12-03 개편). DB 함수 admin_features 하나만 부르고 그리기는 FeaturesView.

export async function FeaturesTab({ range, today }: { range: AdminRange; today: string }) {
  const data = must(await db.rpc("admin_features", { p_from: range.from, p_to: range.to }), "admin_features") as AdminFeatures;
  return <FeaturesView data={data} range={range} today={today} />;
}
