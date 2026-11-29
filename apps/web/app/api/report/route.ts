import { isReportPeriod } from "@maengo/core/report";
import { buildReport } from "@maengo/pipeline/reports";
import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { entitlements } from "@/lib/server/profile";
import { makeableStart } from "@/lib/server/report";
import { currentProfile } from "@/lib/server/session";

// 리포트 '지금 만들기'(2026-11-10): 이번 주 리포트가 아직 없을 때 그 자리에서 만든다(2026-11-29부터 지난주 정리가 아니라 이번 주 미리 보기).
// 아침 작업(08:00 KST 월~목)보다 먼저 연 사람, 그 뒤에 가입한 사람, 지난 7일에 앱을 안 열어 아침 작업이 건너뛴 Free가 바로 볼 수 있게. 푸시는 보내지 않는다.
// Free는 AI 없이 만든다(그 주 일정·정리가 아직 없으면 그것만 gpt-6-luna로 한 번 만든다). Free 때 만든 리포트를 Premium이 되어 누르면 '관심사별로 보면'을 더한다(처리방침 시행일부터).
export const maxDuration = 60;

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { period?: unknown } | null;
  const period = body?.period;
  if (!isReportPeriod(period)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const start = makeableStart(period);
  try {
    const r = await buildReport(profile.id, period, start, { premium: entitlements(profile).reports });
    return NextResponse.json({ status: r.status, period, start });
  } catch (e) {
    Sentry.captureException(e);
    console.error("[report] 만들기 실패", String((e as Error).message ?? e).slice(0, 200));
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
