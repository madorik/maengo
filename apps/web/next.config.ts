import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// 맹고는 회사 도메인 watalabs.com의 /maengo 아래에서 돈다(packages/core/src/site.ts의 MAENGO_BASE_PATH와 같은 값).
// watalabs.com은 회사 사이트(apps/company) 프로젝트에 붙어 있고, /maengo/*를 이 프로젝트(maengo.vercel.app/maengo/*)로 넘긴다.
const BASE_PATH = "/maengo";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // 개발 서버만: 안드로이드 에뮬레이터(호스트 = 10.0.2.2)에서 띄운 앱이 개발 서버의 스크립트를 받게(2026-11-11 알림 등록 확인). 운영 빌드엔 영향 없음
  allowedDevOrigins: ["10.0.2.2"],
  // packages/core·pipeline은 빌드 없이 TS 소스를 그대로 내보낸다(pipeline은 "오늘 맹고 받기"가 쓴다)
  transpilePackages: ["@maengo/core", "@maengo/pipeline"],
  // 공유한 소식의 카드 이미지(app/s/[id]/opengraph-image.tsx)는 요청 때 그려서 글꼴·아이콘 파일을 함수에 같이 넣어야 한다.
  // 글꼴은 assets/fonts에 복사해 둔 것을 쓴다(pnpm의 node_modules 링크는 배포된 함수 안에 없다, 2026-10-23 운영 ENOENT).
  // 맹고 기본 카드 이미지(app/opengraph-image.tsx)는 빌드 때 그리지만 운영에서 다시 그릴 때가 있어 같이 넣는다(2026-12-07 운영 ENOENT, 앵커 사진 포함)
  outputFileTracingIncludes: {
    "/s/**": ["./assets/fonts/*.otf", "./app/icon.svg"],
    "/opengraph-image": ["./assets/fonts/*.otf", "./app/icon.svg", "./app/_og/*.jpg"],
  },
  // 유튜브 썸네일
  images: { remotePatterns: [{ protocol: "https", hostname: "i.ytimg.com", pathname: "/vi/**" }] },
  // 서버 액션: 브라우저는 watalabs.com에서 보내고, 이 서버가 보는 호스트는 maengo.vercel.app이라 허용해 둔다
  experimental: {
    serverActions: { allowedOrigins: ["watalabs.com", "www.watalabs.com"] },
    // 로그인한 화면(오늘·보관함·설정)은 사람마다 달라 서버에서 그린다. 기본값(0초)이면 탭을 오갈 때마다 서버에 다시 받아 그동안 스켈레톤이 뜬다.
    // 5분 안에 돌아온 탭은 받아 둔 것을 그대로 보인다(2026-10-19 30초 → 2026-12-09 사용자 '브리핑 화면이 무거우면 30분으로 늘리는게 낫지않니' → '5분으로해').
    // 읽음·들음은 TodayProvider가 클라이언트에서 겹쳐 보여 늦지 않고, 소식 받기·플레이리스트·설정 저장은 revalidatePath·router.refresh로 바로 새로 받는다.
    // 브리핑이 열리는 7:10·17:10을 넘으면 TodayProvider가 새로 받고(받아 둔 보관함·리포트도 비움), 받은 알림·결제 페이지는
    // 받아 둔 것을 먼저 보이고 10초가 넘었으면 뒤에서 새로 받는다(components/app/FreshOnShow.tsx).
    // static(내용까지 미리 받은 리포트·보관함, BottomNav)은 기본 5분 그대로
    staleTimes: { dynamic: 300 },
  },
  // 아이콘·manifest는 기본값(max-age=0)이면 화면을 옮길 때마다 서버에 다시 확인한다.
  // 화면의 아이콘 링크에는 내용 해시가 붙어(?icon.<hash>.svg) 바뀌면 주소도 바뀐다. 다만 manifest·푸시 알림(push-sw.js)·재생 화면 그림은
  // 해시 없는 /icon.svg·/apple-icon.png를 쓰므로 1년 immutable이면 아이콘을 바꿔도(2026-11-25 소리 막대 망고) 받아 간 기기에 예전 그림이 남는다 → 하루. manifest도 하루.
  // app/apple-icon.png는 app/icon.svg를 모서리 없이 180px로 그린 것(icon.svg를 바꾸면 같이 다시 만든다).
  // 코드로 그리는 apple-icon.tsx는 basePath가 안 붙은 주소(/apple-icon)로 나가서 파일로 둔다.
  async headers() {
    const icon = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/icon.svg", headers: icon },
      { source: "/apple-icon.png", headers: icon },
      { source: "/manifest.webmanifest", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  },
  // 예전 주소(maengo.vercel.app/today 등). 이미 나간 1.1 앱은 maengo.vercel.app을 띄우므로 화면은 /maengo로 보낸다.
  // API·서비스 워커는 리다이렉트를 안 따르는 곳(cron·결제 웹훅)이 있어 vercel.json에서 /maengo로 이어 준다.
  async redirects() {
    return [
      // 공개 분야 페이지(1분 요약 /topics, 분야·주제)는 2026-12-01에 없앴다(사용자 '공개 페이지는 이제 제공 안 할 거야 다 없애').
      // 검색에 남은 주소는 소개 페이지로 영구 이동시킨다
      { source: "/topics", destination: "/", permanent: true },
      { source: "/topics/:path*", destination: "/", permanent: true },
      // 능력치(출석 도장·등급)는 2026-12-25에 없앴다(사용자 '출석체크 능력치 같은 강점과 거리가 먼 건 제거해'). 앱에 남은 주소는 브리핑으로
      { source: "/abilities", destination: "/today", permanent: false },
      { source: "/", destination: BASE_PATH, basePath: false, permanent: false },
      { source: "/:path((?!maengo|api/|_next/|push-sw\\.js).*)", destination: `${BASE_PATH}/:path`, basePath: false, permanent: false },
    ];
  },
};

// Sentry(오류 모니터링). 소스맵은 SENTRY_AUTH_TOKEN이 있을 때만 올린다(없으면 빌드만 하고 건너뛴다).
// CLI 배포는 git을 올리지 않아(.vercelignore) 릴리스 이름을 배포 id로 쓴다.
// 오류는 /maengo/monitoring(이 서버)을 거쳐 보낸다: 광고 차단기가 sentry.io로 가는 요청을 막아도 오류가 남게
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  release: { name: process.env.VERCEL_DEPLOYMENT_ID },
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  telemetry: false,
  silent: true,
});
