import { NextResponse, type NextRequest } from "next/server";
import { audioStore } from "@/lib/server/audio-store";
import { db } from "@/lib/server/db";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { entitlements } from "@/lib/server/profile";
import { currentProfile } from "@/lib/server/session";
import { readUrgent, urgentAudio } from "@/lib/server/urgent";
import { parseEpisodeParams } from "../../episode/params";

// 미리 못 만든 음성은 이 요청에서 만든다(수십 초)
export const maxDuration = 300;

/**
 * GET ?d=YYYY-MM-DD&voice=f → 1분 긴급 브리핑 음성 파일(2026-12-09, lib/server/urgent.ts). Premium은 전부, Free는 첫머리와 끝 한 마디.
 * 주소가 정해져 있어서 누르는 순간 play()를 걸고, 없으면 여기서 만든 뒤 저장소로 넘긴다(앵커 브리핑 api/briefing/anchor-audio와 같은 방식)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  const date = request.nextUrl.searchParams.get("d") ?? "";
  if (!params || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return new NextResponse(null, { status: 400 });
  try {
    const alert = await readUrgent(date);
    if (!alert) return new NextResponse(null, { status: 404 });
    const preview = !entitlements(profile).audio;
    const key = await urgentAudio(alert.anchor, params.voice, preview, profile.id);
    // 들은 기록(Premium만: 해지 화면 '최근 2주 받은 혜택' 숫자와 같은 표에 0원으로)
    if (!preview) void db.from("usage_log").insert({ provider: "maengo", kind: "urgent_play", user_id: profile.id, units: 1, est_usd: 0 }).then(({ error }) => error && console.warn("[urgent] 들은 기록 실패", error.message));
    return redirectToFile(request, await audioStore.url(key));
  } catch (e) {
    return ttsFailure(e);
  }
}
