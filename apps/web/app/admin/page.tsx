import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { kstDate } from "@maengo/core/kst";
import { AlertBell } from "@/components/admin/AlertBell";
import { FeaturesTab } from "@/components/admin/FeaturesTab";
import { InquiriesCard } from "@/components/admin/InquiriesCard";
import { MembersTab } from "@/components/admin/MembersTab";
import { CouponsTab } from "@/components/admin/CouponsTab";
import { OpsTab } from "@/components/admin/OpsTab";
import { OverviewTab } from "@/components/admin/OverviewTab";
import { RangeBar, Tabs } from "@/components/admin/parts";
import { SalesTab } from "@/components/admin/SalesTab";
import { parseAdminRange, parseAdminTab } from "@/lib/admin-range";
import { isAdmin } from "@/lib/server/admin";
import { adminAlerts } from "@/lib/server/admin-alerts";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "관리자", robots: { index: false, follow: false } };

// 관리자 통계(TODO.md 1번). 탭 일곱(?tab=): 한눈에(처음), 회원(members), 기능(features), 매출(sales), 운영(ops), 문의(inquiries, 문의하기 답장), 쿠폰(coupons, 2026-12-03 만들고 보류·2026-12-19 살림, 기간 막대 없음).
// 2026-12-03 개편(사용자 '통계 싹 갈아엎자'): 요약·가입·활동·매출·콘텐츠 → 한눈에·회원·기능·매출, 운영자·시험 계정은 모든 숫자에서 뺀다. 예전 주소(summary·growth·revenue)는 새 탭으로.
// 연 탭의 숫자만 DB 함수 하나로 센다(components/admin/*Tab.tsx → admin_overview·admin_members·admin_features·admin_sales, 운영은 admin_stats_ops). 날짜는 한국 시간.
// 기간(?from=&to=, 기본 오늘 하루)은 탭을 옮겨도 그대로. 운영 경고는 위 막대의 알림 종에 모은다(어느 탭에서나, 안 읽은 게 있으면 빨간 점).
// 개인을 알아볼 수 있는 값(이메일·이름)은 보여 주지 않는다.
// 앱·홈 화면 웹앱은 화면 끝까지 그리므로(viewportFit cover) 위는 노치·상태 표시줄, 아래는 홈 막대·내비게이션 바만큼 비운다.

type Props = { searchParams: Promise<{ tab?: string | string[]; from?: string | string[]; to?: string | string[] }> };

export default async function AdminPage({ searchParams }: Props) {
  const profile = await requireProfile();
  if (!isAdmin(profile)) notFound();
  const today = kstDate();
  const sp = await searchParams;
  const range = parseAdminRange(sp, today);
  const tab = parseAdminTab(sp);

  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-paper pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-[1120px] px-4 pt-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-[22px] font-extrabold tracking-[-0.03em]">맹고 관리자</h1>
              <p className="text-[13px] font-semibold text-sub">{today} 기준(한국 시간). 운영자·시험 계정은 숫자에서 빼요</p>
            </div>
            <div className="relative flex items-center gap-2">
              {/* 경고는 탭 숫자와 따로 읽는다(종이 늦게 떠도 화면은 먼저 보이게). 종 목록은 이 줄 오른쪽 끝에 붙는다 */}
              <Suspense fallback={<AlertBell alerts={[]} />}>
                <Alerts />
              </Suspense>
              <Link href="/today" className="btn btn-ghost min-h-11 px-4 text-[14px]">
                앱으로
              </Link>
            </div>
          </div>
          <div className="mt-3">
            <Tabs tab={tab} range={range} />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1120px] flex-col gap-10 px-4 pb-[calc(40px+env(safe-area-inset-bottom))] pt-5 sm:px-6">
        {tab !== "coupons" && <RangeBar tab={tab} range={range} today={today} />}
        {tab === "overview" && <OverviewTab range={range} today={today} />}
        {tab === "members" && <MembersTab range={range} today={today} />}
        {tab === "features" && <FeaturesTab range={range} today={today} />}
        {tab === "sales" && <SalesTab range={range} today={today} />}
        {tab === "ops" && <OpsTab range={range} />}
        {tab === "inquiries" && <InquiriesCard range={range} />}
        {tab === "coupons" && <CouponsTab />}
      </main>
    </div>
  );
}

/** 운영 경고 → 알림 종 */
async function Alerts() {
  return <AlertBell alerts={await adminAlerts()} />;
}
