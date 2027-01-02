import { NextResponse, type NextRequest } from "next/server";
import { anchorVoice } from "@maengo/core/briefing-script";
import { bridgeAudioObject } from "@/lib/server/anchor";
import { audioStore } from "@/lib/server/audio-store";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { entitlements } from "@/lib/server/profile";
import { currentProfile } from "@/lib/server/session";
import { parseEpisodeParams } from "../../episode/params";

// 아직 없으면 이 요청에서 만든다(짧은 말 하나, 몇 초)
export const maxDuration = 60;

/**
 * GET ?voice=f&slot=am|pm → 앵커 브리핑 뒤 오늘 소식으로 넘어갈 때 앵커가 하는 말 '다음은 오늘 소식입니다.'(2026-12-08, lib/server/anchor.ts BRIDGE_TEXT).
 * 방금 들은 앵커 브리핑과 같은 목소리로(Free 퇴근길은 기본 목소리, core/briefing-script anchorVoice. slot이 없는 옛 화면은 출근길로 본다). 못 만들면 실패로 두고 플레이어는 말 없이 오늘 소식으로 넘어간다(AnchorProvider)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  if (!params) return new NextResponse(null, { status: 400 });
  const tier = anchorVoice(entitlements(profile).audio, request.nextUrl.searchParams.get("slot") === "pm" ? "pm" : "am");
  try {
    return redirectToFile(request, await audioStore.url(await bridgeAudioObject(params.voice, profile.id, tier)));
  } catch (e) {
    return ttsFailure(e);
  }
}
