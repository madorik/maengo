import { NextResponse, type NextRequest } from "next/server";
import { appInfoOf } from "@/lib/app-client";
import { db } from "@/lib/server/db";
import { currentProfile } from "@/lib/server/session";
import { parseTourLog } from "@/lib/tour-log";

// 가입 직후 기능 안내 기록(2026-12-19 온보딩 점검 7번 → 사용자 '안내 기록 DB에 남기는 것도 진행해').
// 안내가 카드를 보일 때·지금 들어 보기·알림 답·끝낼 때 보낸다. 회원마다 한 줄(tour_logs, 처음 본 안내만, 14일 보관).
// 답은 늘 204(남기기 실패가 안내를 막지 않게)
const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return done();
  const log = parseTourLog(await request.json().catch(() => null));
  if (!log) return done();
  const { error } = await db.rpc("note_tour", {
    p_user: profile.id,
    p_kind: log.kind,
    p_step: "step" in log ? (log.step ?? null) : null,
    p_steps: log.kind === "step" ? log.steps : null,
    p_value: "value" in log ? log.value : null,
    p_platform: appInfoOf(request.headers.get("user-agent"))?.platform ?? "web",
  });
  if (error) console.error("[tour] 안내 기록 실패", error.message);
  return done();
}
