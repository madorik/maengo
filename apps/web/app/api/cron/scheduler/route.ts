import { runScheduler } from "@maengo/pipeline/scheduler";
import * as Sentry from "@sentry/nextjs";
import { after, NextResponse, type NextRequest } from "next/server";
import { billingConfigured, syncBilling } from "@/lib/server/billing";
import { deepAudioObject } from "@/lib/server/deep-audio";
import { prewarmUrgent } from "@/lib/server/urgent";

// Supabase pg_cron이 5분마다 보고 차례가 된 작업이 있을 때만 부른다(…_scheduler_tasks.sql, 2026-12-04 …_cron_scheduler_only_when_due.sql).
// 작업 표(scheduler_tasks)에서 차례가 된 것만 돌린다:
// 수집·임베딩·묶기·태그·중복 합치기(하루 한 번 06:00), Premium 기한 정리(하루). 요약은 미리 만들지 않고 알림 시각 배송이 그때 만든다(/api/cron/deliveries, 5분).
// pg_net은 응답을 오래 기다리지 않으니 바로 202로 답하고 일은 after에서 한다.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  after(async () => {
    try {
      // Premium 기한 정리 전에 RevenueCat에서 다시 읽는다(결제를 켰을 때만. 갱신 웹훅보다 먼저 돌아도 결제한 사람을 내리지 않게)
      await runScheduler(new Date(), {
        onTaskError: (task, e) => Sentry.captureException(e, { tags: { where: `scheduler:${task}` } }),
        // 딥리서치 듣기 음성을 여·남 목소리로 미리 만든다(처음 누른 사람이 1분쯤 기다렸다, 2026-12-04 음성 점검). 사용량은 사람 없이 남긴다
        onDeepSaved: async (deep) => void (await Promise.all((["f", "m"] as const).map((v) => deepAudioObject(deep, v, null)))),
        // 1분 긴급 브리핑 음성을 여·남 목소리로(전부·미리 듣기) 만든 뒤에 알림이 간다(누른 사람이 기다리지 않게, 2026-12-09)
        onUrgentSaved: async (_date, anchor) => prewarmUrgent(anchor),
        ...(billingConfigured() ? { recheckPremium: async (id) => void (await syncBilling(id, "renewal_check")) } : {}),
      });
    } catch (e) {
      console.error("[scheduler] 실패", String((e as Error)?.message ?? e).slice(0, 300));
      Sentry.captureException(e, { tags: { where: "cron:scheduler" } });
    } finally {
      await Sentry.flush(2000);
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
