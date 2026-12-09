import { NextResponse, type NextRequest } from "next/server";
import { withBase } from "@/lib/base-path";
import { CHANNELS } from "@/lib/channels";

// 채널별 짧은 링크(2026-11-08): watalabs.com/maengo/go/<채널> → 소개 페이지에 출처 표시(UTM)를 붙여 보낸다(11-28까지는 둘러보기 /try, 2026-11-29 둘러보기 없앰).
// Threads·네이버 블로그·인스타 소개 글과 쇼츠 고정 댓글에 이 링크를 쓰면 GA4 '트래픽 획득'에서 채널마다 나뉘어 보인다.
// 소개 페이지가 UTM을 보고 출처 쿠키를 남겨, 운영 DB의 방문·앱 받기에도 채널이 붙는다(lib/channels.ts, 2026-12-09).
// 없는 채널 이름이면 출처 없이 소개 페이지로. 채널 목록은 lib/channels.ts와 맹고-문서/광고.md '채널별 링크'.
export function GET(_request: NextRequest, { params }: { params: Promise<{ src: string }> }) {
  return params.then(({ src }) => {
    const ch = Object.prototype.hasOwnProperty.call(CHANNELS, src.toLowerCase()) ? CHANNELS[src.toLowerCase()] : undefined;
    // 라우트 핸들러 리다이렉트는 basePath(/maengo)를 직접 붙인다(lib/base-path.ts).
    // 도메인 없는 상대 주소로 보낸다: watalabs.com이 maengo.vercel.app으로 넘겨주므로 request.url로 만들면 maengo.vercel.app으로 가 버린다
    const query = ch ? `?utm_source=${ch.source}&utm_medium=${ch.medium}&utm_campaign=${ch.campaign ?? "organic"}` : "";
    return new NextResponse(null, { status: 307, headers: { location: `${withBase("/")}${query}`, "cache-control": "no-store" } });
  });
}
