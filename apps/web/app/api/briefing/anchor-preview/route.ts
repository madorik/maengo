import { NextResponse, type NextRequest } from "next/server";
import { previewSpeech } from "@maengo/core/briefing-script";
import { anchorAudioObject, anchorScript } from "@/lib/server/anchor";
import { audioStore } from "@/lib/server/audio-store";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { currentProfile } from "@/lib/server/session";
import { parseEpisodeParams } from "../../episode/params";

// 미리 못 만든 미리 듣기는 이 요청에서 원고(루나 두 번)와 첫머리 음성을 만든다(수십 초)
export const maxDuration = 300;

/**
 * GET ?d=YYYY-MM-DD&slot=am|pm&voice=f → 앵커 브리핑 미리 듣기(첫머리 20~30초, 누구나. 2026-12-05 '남은 것도 해': Free가 끝까지 듣고 싶게).
 * 원고는 Premium과 같은 것(lib/server/anchor.ts anchorScript), 음성은 첫머리만에 끝 한 마디(previewSpeech, 2026-12-07). 끝까지는 api/briefing/anchor-audio(Premium)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  const date = request.nextUrl.searchParams.get("d") ?? "";
  const slot = request.nextUrl.searchParams.get("slot");
  if (!params || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (slot !== "am" && slot !== "pm")) return new NextResponse(null, { status: 400 });
  try {
    const script = await anchorScript(profile, date, slot);
    if (!script) return new NextResponse(null, { status: 404 });
    const key = await anchorAudioObject(previewSpeech(script), params.voice, profile.id);
    return redirectToFile(request, await audioStore.url(key));
  } catch (e) {
    return ttsFailure(e);
  }
}
