import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BRIEFING_TIMES, kstDateLabel } from "@maengo/core/kst";
import { isAppUserAgent } from "@/lib/app-client";
import { isInAppBrowser, mobileOsOf } from "@/lib/app-install";
import { captionsOf, joinHeadline } from "@/lib/join-alert";
import { latestJoinAlert } from "@/lib/server/join-alert";
import { SIGNED_IN_HINT } from "@/lib/session-cookie";
import { pageMetadata } from "@/lib/site";
import { JoinView } from "./JoinView";

// 가입 페이지(2026-12-29 사용자 '네이버 블로그에 링크가 앱 다운로드 페이지인데, 이거 가입자 수를 늘리기 위한 페이지로 개편할 수 있나?' → 시안 3개 → '3안이 괜찮다').
// 네이버 블로그 글의 링크·QR(/go/app?from=blog_weekly)이 여기로 온다(app/go/app/route.ts). 전엔 휴대폰이면 맹고를 보여 줄 틈 없이 바로 스토어였고,
// 글 끝 QR은 휴대폰으로 읽는 사람이 찍을 수 없어 보름 동안 246번 읽힌 글에서 넷이 눌렀다.
// 마지막 아침에 실제로 나간 알림(lib/server/join-alert.ts)을 잠금 화면처럼 보여 준다. 날마다 바뀌므로 요청마다 그린다.
// 로그인한 사람과 앱은 오늘 브리핑으로. 검색에는 내지 않는다

export const metadata: Metadata = pageMetadata({
  title: "지난밤 미국 증시와 주요 이슈, 알려 드릴까요?",
  description: "실제로 보내 드린 알림을 눌러 AI 앵커의 경제 브리핑을 바로 들어 보세요.",
  path: "/join",
  noindex: true,
});

export default async function JoinPage() {
  const [head, jar, alert] = await Promise.all([headers(), cookies(), latestJoinAlert()]);
  const ua = head.get("user-agent");
  if (jar.has(SIGNED_IN_HINT) || isAppUserAgent(ua)) redirect("/today");
  const [first, second] = joinHeadline(alert.date);
  return (
    <JoinView
      date={alert.date}
      dateLabel={kstDateLabel(alert.date)}
      clock={BRIEFING_TIMES.am.replace(/^0/, "")}
      headline={[first, second]}
      alert={{ title: alert.title, body: alert.body }}
      // 음성이 없으면 앞 두 문단만 글로 보인다
      captions={captionsOf(alert.voice ? alert.paragraphs : alert.paragraphs.slice(0, 2))}
      voice={alert.voice}
      os={mobileOsOf(ua)}
      inApp={isInAppBrowser(ua)}
    />
  );
}
