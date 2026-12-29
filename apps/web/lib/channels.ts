// 홍보 채널과 출처 표시(2026-11-08 채널 링크, 2026-12-09 채널별로 서버에서 세기). 서버·브라우저가 같이 쓴다(서버 전용 모듈을 import하지 않는다).
// 2026-12-09 사용자 '엥 디스콰이엇은 없어? 왜 다 긱뉴스에만있지' → '세는 방법부터 고쳐줘': 전엔 출처를 GA4만 셌다.
// 그래서 커뮤니티 글에 바로 건 앱 받기(/go/app?from=disquiet)와 소개 첫 화면의 스토어 버튼은 GA4를 거치지 않았고,
// iPhone은 어디서 왔는지 아무 데도 남지 않았다. 이제 셋을 운영 DB에 남긴다.
// - 채널 링크(/go/<채널>)나 UTM이 붙은 주소로 들어오면 브라우저가 출처 쿠키(SOURCE_COOKIE)를 30일 남긴다(components/GuestVisit.tsx)
// - 로그인 전 방문은 그 출처와 함께 센다(guest_visits.source, app/api/visit)
// - 앱 받기(/go/app)를 누르면 출처·자리·기기를 센다(app_link_clicks, app/go/app/route.ts). iPhone도 여기서 잡힌다
// 채널 목록은 맹고-문서/광고.md '채널별 링크'에도 적어 둔다.

/** 채널 이름(/go/<이름>, /go/app?from=<이름>) → 소개 페이지에 붙이는 UTM. 개발자 채널 campaign은 dev_briefing(2026-11-10, 맹고-문서/광고.md) */
export const CHANNELS: Record<string, { source: string; medium: string; campaign?: string }> = {
  threads: { source: "threads", medium: "social" },
  blog: { source: "naver_blog", medium: "blog" },
  insta: { source: "instagram", medium: "social" },
  shorts: { source: "youtube_shorts", medium: "video" },
  kakao: { source: "kakao", medium: "messenger" },
  linkedin: { source: "linkedin", medium: "social", campaign: "dev_briefing" },
  community: { source: "community", medium: "referral" },
  geeknews: { source: "geeknews", medium: "community", campaign: "dev_briefing" },
  okky: { source: "okky", medium: "community", campaign: "dev_briefing" },
  disquiet: { source: "disquiet", medium: "community", campaign: "dev_briefing" },
};

/**
 * 블로그 글에 건 앱 받기(/go/app?from=blog·blog_weekly…)가 갈 가입 페이지(/join, 2026-12-29 사용자 '이거 가입자 수를 늘리기 위한 페이지로 개편할 수 있나?' → '3안이 괜찮다').
 * 이미 발행한 글의 링크와 QR이 모두 그 주소라, 여기서 돌리면 옛 글도 함께 바뀐다. 블로그 자리가 아니면 null(그대로 스토어·앱 받기)
 */
export function joinPathOf(from: string | null | undefined): string | null {
  const spot = cleanName(from);
  if (!spot || !/^blog(_|$)/.test(spot)) return null;
  return `/join?utm_source=${CHANNELS.blog!.source}&utm_medium=${CHANNELS.blog!.medium}&utm_campaign=${spot}`;
}

/** 브라우저가 남기는 출처 쿠키(마지막으로 들어온 채널, 30일) */
export const SOURCE_COOKIE = "maengo_src";
export const SOURCE_DAYS = 30;

/** 출처·자리 값 다듬기: 영문·숫자·_·-만, 소문자, 40자. 비면 null */
export function cleanName(raw: string | null | undefined): string | null {
  const v = (raw ?? "").toLowerCase().replace(/[^\w-]/g, "").slice(0, 40);
  return v || null;
}

/** 채널 이름이면 그 출처(utm_source 값), 아니면 null. /go/app?from=disquiet처럼 글에 바로 건 앱 받기를 가른다 */
export function channelSourceOf(name: string | null | undefined): string | null {
  const v = cleanName(name);
  return v && Object.prototype.hasOwnProperty.call(CHANNELS, v) ? CHANNELS[v].source : null;
}

/**
 * 앱 받기를 누른 출처와 자리. from이 채널 이름이면(커뮤니티 글에 바로 건 링크) 그 채널·'post',
 * 아니면 우리 화면의 자리(from)와 출처 쿠키(없으면 'none')
 */
export function installOrigin(from: string | null | undefined, cookie: string | null | undefined): { source: string; spot: string } {
  const channel = channelSourceOf(from);
  if (channel) return { source: channel, spot: "post" };
  return { source: cleanName(cookie) ?? "none", spot: cleanName(from) ?? "direct" };
}
