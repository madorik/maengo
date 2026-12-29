import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { Analytics } from "@/components/Analytics";
import { AppBanner } from "@/components/app-install/AppBanner";
import { GuestVisit } from "@/components/GuestVisit";
import { NativeShell } from "@/components/NativeShell";
import { NavProgress } from "@/components/NavProgress";
import { ThemeSync } from "@/components/ThemeSync";
import { APP_STORE_ID, SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_TITLE, appUrl } from "@/lib/site";
import { FRESH_SCRIPT } from "@/lib/briefing-open";
import { PAPER, THEME_SCRIPT } from "@/lib/theme";

// 한글은 Pretendard(글자 범위별로 필요한 조각만 받는다), 숫자는 둥근 Nunito.
const nunito = Nunito({
  weight: ["800", "900"],
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});

const verification: Metadata["verification"] = {
  google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
  other: process.env.NAVER_SITE_VERIFICATION ? { "naver-site-verification": process.env.NAVER_SITE_VERIFICATION } : undefined,
};

export const metadata: Metadata = {
  // 맹고 주소(https://watalabs.com/maengo/). 상대 주소(OG 이미지·url)가 /maengo 아래로 풀린다
  metadataBase: new URL(appUrl("/")),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: SITE_KEYWORDS,
  category: "technology",
  creator: SITE_NAME,
  publisher: SITE_NAME,
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    // og:url은 페이지마다 준다(여기 두면 문의·약관 등이 소개 페이지 주소를 물려받는다, 2026-12-01 SEO 점검)
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
  verification,
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  // iPhone 사파리 위쪽의 애플 기본 앱 배너(받기·열기). 다른 브라우저는 components/app-install/AppBanner.tsx가 띠를 보인다(2026-11-11)
  itunes: { appId: APP_STORE_ID },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: PAPER.light },
    { media: "(prefers-color-scheme: dark)", color: PAPER.dark },
  ],
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-theme은 머리 스크립트가 그리기 전에 붙이므로 서버 HTML과 다를 수 있다
    <html lang="ko" className={nunito.variable} suppressHydrationWarning>
      <head>
        {/* 설정 > 화면에서 고른 테마를 첫 그림부터(lib/theme.ts) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* 이 기기에서 처음 여는 브리핑이면 머리가 한 번 내려오게(lib/briefing-open.ts) */}
        <script dangerouslySetInnerHTML={{ __html: FRESH_SCRIPT }} />
      </head>
      <body>
        <NavProgress />
        {/* 휴대폰 웹의 로그인 전 화면 맨 위 앱 받기 띠 */}
        <AppBanner />
        {children}
        <NativeShell />
        <ThemeSync />
        <Analytics />
        <GuestVisit />
      </body>
    </html>
  );
}
