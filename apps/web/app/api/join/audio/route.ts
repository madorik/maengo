import { NextResponse, type NextRequest } from "next/server";
import { audioStore } from "@/lib/server/audio-store";
import { redirectToFile } from "@/lib/server/file-response";
import { joinAudioKey } from "@/lib/server/join-alert";

/**
 * GET ?d=YYYY-MM-DD → 가입 페이지(/join)에서 알림을 누르면 나오는 그날 앵커 브리핑 음성(로그인 전).
 * 출근길 앵커 브리핑은 Free도 끝까지 듣는 것이라(core/briefing-script anchorFull) 전체 파일을 준다. 만들어 둔 파일이 없으면 404(새로 만들지 않는다)
 */
export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("d") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return new NextResponse(null, { status: 400 });
  try {
    const key = await joinAudioKey(date);
    return key ? redirectToFile(request, await audioStore.url(key)) : new NextResponse(null, { status: 404 });
  } catch (e) {
    console.warn("[join] 음성 읽기 실패", String((e as Error)?.message ?? e).slice(0, 160));
    return new NextResponse(null, { status: 502 });
  }
}
