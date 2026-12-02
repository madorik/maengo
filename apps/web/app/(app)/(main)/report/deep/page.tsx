import { deepPreview } from "@maengo/core/deep";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconBack } from "@/components/icons";
import { AbilityPing } from "@/components/abilities/AbilityPing";
import { ReportDeep, ReportDeepFree } from "@/components/report/ReportDeep";
import { entitlements } from "@/lib/server/profile";
import { deepOf, outlookOf } from "@/lib/server/report";
import { eventFollowState } from "@/lib/server/result-follows";
import { addDays, kstDate } from "@maengo/core/kst";
import { followable } from "@maengo/core/result";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "딥리서치 · 이번 주 리포트" };

/**
 * 이번 주 리포트 '딥리서치'(2026-12-01 사용자: 블로그 분석 글처럼 '전문 애널리스트가 정리해 주는 방식'으로). ?d=그 주 월요일&e=일정 차례 번호(Outlook.events).
 * Premium은 전부, Free는 세 줄 요약·숫자로 보기·참고한 기사까지(서버가 deepPreview로 추려 보낸다). 글은 모두에게 같다. 규칙 core/deep.ts, 만들기 pipeline/src/report-deep.ts
 */
export default async function ReportDeepPage({ searchParams }: { searchParams: Promise<{ d?: string; e?: string }> }) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  const view = await deepOf(sp.d ?? "", Number(sp.e));
  if (!view) notFound();
  const premium = entitlements(profile).reports;
  // 결과 알림(2026-12-01): Premium은 이 일정 알림을 받는지(딥리서치 일정은 처음부터 켜짐), Free는 걸 수 있는 일정이면 왕관 버튼
  const outlook = premium ? await outlookOf(view.start) : null;
  const follow = outlook ? (await eventFollowState(profile.id, view.start, outlook))[view.index] : undefined;
  const today = kstDate();
  const followOpen = !premium && followable(view.event, !!view.result, today, (new Date().getUTCHours() + 9) % 24, addDays(today, -1));
  return (
    <div className="mx-auto max-w-[640px] px-5 pb-8 pt-3.5 lg:pb-10 lg:pt-10">
      <Link href={`/report?d=${view.start}#ev-${view.event.date}`} className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-[14px] font-bold text-sub no-underline hover:text-ink">
        <IconBack className="size-4" />
        이번 주 리포트
      </Link>
      {/* 경제 능력치: Premium이 딥리서치를 열면 분석력(하루 한 번, 2026-12-02) */}
      {premium && <AbilityPing kind="deep" />}
      <div className="mt-2">{premium ? <ReportDeep start={view.start} index={view.index} event={view.event} deep={view.deep} result={view.result} follow={follow} /> : <ReportDeepFree start={view.start} event={view.event} preview={deepPreview(view.deep)} result={view.result} followOpen={followOpen} />}</div>
    </div>
  );
}
