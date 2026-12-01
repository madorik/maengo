import { NextResponse, type NextRequest } from "next/server";
import { audioStore } from "@/lib/server/audio-store";
import { deepAudioObject } from "@/lib/server/deep-audio";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { entitlements } from "@/lib/server/profile";
import { deepOf } from "@/lib/server/report";
import { currentProfile } from "@/lib/server/session";
import { parseEpisodeParams } from "../../episode/params";

// 처음 듣는 딥리서치는 이 요청에서 음성을 만든다(3분 대본, 수십 초)
export const maxDuration = 300;

/**
 * GET ?d=그 주 월요일&e=일정 차례 번호&voice=f → 딥리서치 듣기 파일(Premium, 2026-12-01). 주소가 정해져 있어서 누르는 순간 play()를 걸고,
 * 음성이 없으면 여기서 만든 뒤 저장소로 넘긴다(소식 듣기 api/episode/item/audio와 같은 방식)
 */
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  if (!entitlements(profile).reports) return new NextResponse(null, { status: 403 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  const view = await deepOf(request.nextUrl.searchParams.get("d") ?? "", Number(request.nextUrl.searchParams.get("e")));
  if (!params || !view) return new NextResponse(null, { status: 404 });
  try {
    const key = await deepAudioObject(view.deep, params.voice, profile.id);
    if (!key) return new NextResponse(null, { status: 404 });
    return redirectToFile(request, await audioStore.url(key));
  } catch (e) {
    return ttsFailure(e);
  }
}
