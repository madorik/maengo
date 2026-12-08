import { NextResponse, type NextRequest } from "next/server";
import { bridgeAudioObject } from "@/lib/server/anchor";
import { audioStore } from "@/lib/server/audio-store";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { currentProfile } from "@/lib/server/session";
import { parseEpisodeParams } from "../../episode/params";

// 아직 없으면 이 요청에서 만든다(짧은 말 하나, 몇 초)
export const maxDuration = 60;

/**
 * GET ?voice=f → 앵커 브리핑 뒤 오늘 소식으로 넘어갈 때 앵커가 하는 말 '다음은 오늘 소식입니다.'(2026-12-08, lib/server/anchor.ts BRIDGE_TEXT).
 * Free 미리 듣기도 Premium 목소리라 누구나 같은 파일을 쓴다. 못 만들면 실패로 두고 플레이어는 말 없이 오늘 소식으로 넘어간다(AnchorProvider)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  if (!params) return new NextResponse(null, { status: 400 });
  try {
    return redirectToFile(request, await audioStore.url(await bridgeAudioObject(params.voice, profile.id)));
  } catch (e) {
    return ttsFailure(e);
  }
}
