import { kstDate } from "@maengo/core/kst";
import { after, NextResponse, type NextRequest } from "next/server";
import { mobileOsOf } from "@/lib/app-install";
import { withBase } from "@/lib/base-path";
import { installOrigin, joinPathOf, SOURCE_COOKIE } from "@/lib/channels";
import { db } from "@/lib/server/db";
import { BOT_UA, clientIp, dailyVisitor } from "@/lib/server/guest";
import { SIGNED_IN_HINT } from "@/lib/session-cookie";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/site";

// 앱 받기(2026-11-11): watalabs.com/maengo/go/app?from=<자리> → 기기를 보고 App Store·Google Play로 보낸다(lib/app-install.ts).
// 휴대폰 웹의 띠·알림 안내·듣기 안내, PC 화면의 QR, 소개 첫 화면의 스토어 버튼이 이 주소를 쓴다. PC로 열면 QR·스토어 버튼이 있는 앱 받기(/get-app, 2026-11-12)로.
// to=ios|android면 PC에서는 그 스토어로(소개 첫 화면의 'App Store에서 받기'·'Google Play에서 받기', 2026-12-09). 휴대폰이면 누른 버튼과 상관없이 그 기기의 스토어로
// (2026-12-26 점검: 소개 페이지에서 iPhone이 누른 8번 중 3번이 'Google Play' 버튼이라 받을 수 없는 Play 스토어로 갔다. 사용자 '작은 고장 셋 다 고치고').
// Play에는 referrer로 출처를 넘겨 Play Console 획득 보고서에서 자리마다 나뉘어 보이게 한다(채널을 알면 utm_campaign에 채널).
// 2026-12-09 사용자 '세는 방법부터 고쳐줘': 누를 때마다 운영 DB(app_link_clicks)에 출처·자리·기기를 남긴다(lib/channels.ts).
// GA4를 거치지 않는 링크라 전엔 커뮤니티 글에 바로 건 앱 받기(from=disquiet)가 안 보였고, iPhone은 어디서 왔는지 아무 데도 남지 않았다.
// 한 사람이 같은 날 같은 출처로 여러 번 눌러도 한 번. 운영 배포에서만, 로봇·링크 미리보기는 세지 않는다. 스토어로 보낸 뒤에 쓴다(after).
// 2026-12-29: 블로그 글의 앱 받기(from=blog_weekly 등)는 스토어 대신 가입 페이지(/join)로 간다. 스토어를 정해 온 것(to)과 이미 로그인한 사람은 전처럼.
// 이때는 앱 받기로 세지 않는다: 가입 페이지 방문이 출처(naver_blog)와 함께 guest_visits에 남고, 거기서 앱 받기를 누르면 그때 센다.
// 이 고정 경로가 /go/[src](채널 링크)보다 먼저 잡힌다.
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const join = params.has("to") || request.cookies.has(SIGNED_IN_HINT) ? null : joinPathOf(params.get("from"));
  if (join) return new NextResponse(null, { status: 307, headers: { location: withBase(join), "cache-control": "no-store" } });
  const { source, spot } = installOrigin(params.get("from"), request.cookies.get(SOURCE_COOKIE)?.value);
  const ua = request.headers.get("user-agent") ?? "";
  const device = mobileOsOf(ua);
  const to = params.get("to");
  const os = device ?? (to === "ios" || to === "android" ? to : null);
  console.log("go/app", JSON.stringify({ source, spot, os: device ?? "pc" }));
  if (process.env.VERCEL_ENV === "production" && ua && !BOT_UA.test(ua)) {
    const date = kstDate();
    const row = { date, visitor: dailyVisitor("app", date, `ip:${clientIp(request)}:${ua}`), source, spot, os: device ?? "pc" };
    after(async () => {
      const { error } = await db.from("app_link_clicks").upsert(row, { onConflict: "date,visitor,source", ignoreDuplicates: true });
      if (error) console.error("app_link_clicks", error.message);
    });
  }
  const referrer = `utm_source=maengo_web&utm_medium=${spot}${source !== "none" ? `&utm_campaign=${source}` : ""}`;
  // 소개 페이지는 도메인 없는 상대 주소로 보낸다(/go/[src]와 같은 까닭: watalabs.com이 maengo.vercel.app으로 넘겨준다)
  const location =
    os === "ios"
      ? APP_STORE_URL
      : os === "android" && PLAY_STORE_URL
        ? `${PLAY_STORE_URL}&referrer=${encodeURIComponent(referrer)}`
        : withBase("/get-app");
  return new NextResponse(null, { status: 307, headers: { location, "cache-control": "no-store" } });
}
