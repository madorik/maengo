import { NextResponse, type NextRequest } from "next/server";
import { anchorFull, firstDayOf } from "@maengo/core/briefing-script";
import { anchorAudioObject, anchorScript } from "@/lib/server/anchor";
import { audioStore } from "@/lib/server/audio-store";
import { db } from "@/lib/server/db";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { entitlements } from "@/lib/server/profile";
import { currentProfile } from "@/lib/server/session";
import { parseEpisodeParams } from "../../episode/params";

// 미리 못 만든 앵커 브리핑은 이 요청에서 원고(루나 두 번)와 음성을 만든다(수십 초)
export const maxDuration = 300;

/**
 * GET ?d=YYYY-MM-DD&slot=am|pm&voice=f → 앵커 브리핑 음성 파일(2026-12-05 '앵커 브리핑', lib/server/anchor.ts). Premium은 출퇴근 모두,
 * Free는 출근길(주말 오전)만(2026-12-25 core/briefing-script anchorFull). Free 퇴근길은 첫머리만(api/briefing/anchor-preview).
 * 주소가 정해져 있어서 누르는 순간 play()를 걸고, 없으면 여기서 만든 뒤 저장소로 넘긴다(딥리서치 듣기 api/report/deep-audio와 같은 방식)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  const date = request.nextUrl.searchParams.get("d") ?? "";
  const slot = request.nextUrl.searchParams.get("slot");
  if (!params || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return new NextResponse(null, { status: 400 });
  // 가입 24시간 안이면 퇴근길도 끝까지(2026-12-25 온보딩 점검 1번, core/briefing-script firstDayOf)
  if (!anchorFull(entitlements(profile).audio, slot, firstDayOf(profile.createdAt))) return new NextResponse(null, { status: 403 });
  try {
    const script = await anchorScript(profile, date, slot);
    if (!script) return new NextResponse(null, { status: 404 });
    const key = await anchorAudioObject(script, params.voice, profile.id);
    // 들은 기록(해지 화면 '최근 2주 받은 혜택' 숫자, api/premium/usage). 비용 기록과 같은 표에 0원으로
    void db.from("usage_log").insert({ provider: "maengo", kind: "anchor_play", user_id: profile.id, units: 1, est_usd: 0 }).then(({ error }) => error && console.warn("[anchor] 들은 기록 실패", error.message));
    return redirectToFile(request, await audioStore.url(key));
  } catch (e) {
    return ttsFailure(e);
  }
}
