import { NextResponse, type NextRequest } from "next/server";
import { episodeFileUrl, getEpisode } from "@/lib/server/episode";
import { briefingDate } from "@/lib/server/feed";
import { currentProfile } from "@/lib/server/session";
import { entitlements } from "@/lib/server/profile";
import { redirectToFile, ttsFailure } from "@/lib/server/file-response";
import { parseEpisodeParams, parseTodayIds } from "../params";

// 처음 듣는 소식은 이 요청에서 음성을 만든다(소식당 30~40초, 전체 듣기는 몇 분까지)
export const maxDuration = 300;

// 오늘 에피소드 파일. 아직 없는 소식의 음성은 이 요청에서 만들고(소식당 수십 초), 다 되면 저장소(R2 서명 URL)로 넘긴다.
// <audio>는 넘겨받은 주소에서 Range 요청으로 바로 받는다.
export async function GET(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return new NextResponse(null, { status: 401 });
  if (!entitlements(profile).audio) return new NextResponse(null, { status: 403 });
  const params = parseEpisodeParams(request.nextUrl.searchParams);
  if (!params) return new NextResponse(null, { status: 400 });
  // 오늘 화면 브리핑의 날만(오늘, 오늘 브리핑 전이면 대신 보여 주는 지난 브리핑의 날)
  const shown = await briefingDate(profile);
  const date = request.nextUrl.searchParams.get("date") ?? shown;
  if (date !== shown) return new NextResponse(null, { status: 404 });

  try {
    const ids = parseTodayIds(request.nextUrl.searchParams.get("ids"));
    const url = await episodeFileUrl(await getEpisode(profile, date, params.persona, params.voice, { generate: true, ids }));
    if (!url) return new NextResponse(null, { status: 404 });
    return redirectToFile(request, url);
  } catch (e) {
    return ttsFailure(e);
  }
}
