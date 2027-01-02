import { runDeliveryTick } from "@maengo/pipeline/deliveries";
import * as Sentry from "@sentry/nextjs";
import { after, NextResponse, type NextRequest } from "next/server";
import { prewarmInsights, pushInsightFor } from "@/lib/server/insight-prewarm";
import { prewarmFirstAudio } from "@/lib/server/episode";
import { prewarmAnchors } from "@/lib/server/anchor";
import { writeMarketNotes } from "@/lib/server/market-notes";

// Supabase pg_cron이 5분마다 할 일이 있는지 보고, 있을 때와 매시 정각(살아 있음 확인)에만 부른다
// (2026-12-04 20261204191100_cron_deliveries_only_when_due.sql. 전엔 5분마다 무조건 불러 7일 2,016번 중 97%가 빈 틱이었다).
// 알림 시각이 된 사람 중 오늘 소식을 아직 못 받은 사람에게만, 관심사에 맞는 소식을 골라(모자라면 석 달까지) 그때 요약해 지급하고 알린다.
// 알림 본문은 첫 소식 제목이 아니라 그 사람 사정에 닿는 오늘의 흐름 큰 제목(또는 확인할 것)으로 보낸다(2026-11-19, pushInsightFor). 못 만들면 첫 소식 제목.
// 수집·임베딩은 /api/cron/scheduler가 하루 한 번(06:00) 따로 한다. pg_net은 응답을 오래 기다리지 않으니 바로 202로 답한다.
// 요약이 많은 시각(여러 사람이 같은 시각)은 길어질 수 있어 300초까지 둔다(겹치지 않게 runDeliveryTick이 잠근다)
export const maxDuration = 300;

/** Sentry Crons 감시는 매시 정각 틱만 체크인한다(할 일이 있을 때 부르는 틱은 시각이 들쭉날쭉해서 감시에 넣지 않는다) */
const DELIVERIES_MONITOR = {
  schedule: { type: "crontab" as const, value: "0 * * * *" },
  checkinMargin: 5,
  maxRuntime: 6,
  failureIssueThreshold: 1,
  recoveryThreshold: 1,
  timezone: "Asia/Seoul",
};
/** 매시 정각 틱인지(pg_cron은 :00에 부른다. 요청이 조금 늦어도 되게 5분 안) */
const isHourlyTick = (now: Date) => now.getUTCMinutes() < 5;

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Sentry Crons: 정각 틱이 안 오거나 실패하면 알림이 온다(pg_cron·pg_net·rewrite가 깨져도 알 수 있게). 다른 틱의 실패는 아래 captureException으로
  const started = Date.now();
  const hourly = isHourlyTick(new Date(started));
  after(async () => {
    try {
      const tick = () => runDeliveryTick(new Date(), { insightFor: pushInsightFor });
      const result = hourly ? await Sentry.withMonitor("deliveries", tick, DELIVERIES_MONITOR) : await tick();
      if (result !== "busy" && result.failed > 0) Sentry.captureMessage("배송 실패가 있어요", { level: "warning", extra: { ...result } });
      // 오늘 브리핑을 받은 사람(최근 3일 안에 온 사람만)의 오늘의 흐름을 미리 만든다(열면 바로 보이게, lib/server/insight-prewarm.ts). 남은 시간 안에서만
      // 같은 때 브리핑 첫 소식 음성도 미리 만든다(첫 재생 15~19초 기다림, lib/server/episode.ts prewarmFirstAudio, 2026-12-04). 둘은 다른 API라 함께 돈다
      // 오늘의 흐름을 만든 뒤 Free가 들을 앵커 음성(브리핑마다 공통 원고 하나)을 미리 만든다(lib/server/anchor.ts prewarmAnchors). Premium 앵커는 2026-12-08부터 앱을 열 때 만든다
      if (result !== "busy")
        await Promise.all([
          (async () => {
            await prewarmInsights(started + 270_000).catch((e) => console.error("[insight-prewarm] 실패", String((e as Error)?.message ?? e).slice(0, 200)));
            await prewarmAnchors(started + 280_000).catch((e) => console.error("[anchor-prewarm] 실패", String((e as Error)?.message ?? e).slice(0, 200)));
          })(),
          // 증시 화면의 '왜 그랬나'(까닭·분석·재검토, lib/server/market-notes.ts): 새로 끝난 장이 있을 때만, 못 했으면 다음 틱에 다시
          writeMarketNotes(started + 280_000),
          prewarmFirstAudio(started + 270_000).catch((e) => console.error("[audio-prewarm] 실패", String((e as Error)?.message ?? e).slice(0, 200))),
        ]);
    } catch (e) {
      console.error("[deliveries] 실패", String((e as Error)?.message ?? e).slice(0, 300));
      Sentry.captureException(e, { tags: { where: "cron:deliveries" } });
    } finally {
      await Sentry.flush(2000);
    }
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
