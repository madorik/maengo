import type { MetadataRoute } from "next";
import { withBase } from "@/lib/base-path";
import { appUrl, siteUrl } from "@/lib/site";

// 소개·공개 분야 페이지만 검색에 열고, 로그인해야 보이는 화면과 API는 막는다.
// 로그인 화면은 막지 않는다: noindex를 걸어 두었는데 robots로 막으면 검색엔진이 noindex를 못 보고 주소만 색인한다(소개 페이지가 여러 번 링크한다).
// 이 파일은 /maengo/robots.txt로 나간다. 검색엔진이 읽는 도메인 루트의 robots.txt는 회사 사이트(apps/company)에 같은 규칙으로 있다.
// AI 검색 크롤러(GPTBot·OAI-SearchBot·ClaudeBot·PerplexityBot·Google-Extended 등)도 '*' 규칙으로 일부러 연다: 맹고가 AI 답변에 맞게 인용되게(2026-12-01 SEO·GEO 점검).
// 2026-12-01 로그인 화면 전부(리포트·플레이리스트·결제·온보딩·로그인 돌아오기)를 막는 목록에 더했다. 두 파일을 같이 고친다.
const PRIVATE_PATHS = ["/api/", "/today", "/article/", "/listen", "/library", "/playlist", "/report", "/market", "/premium", "/settings", "/keywords", "/onboarding", "/auth/", "/admin", "/go/"];

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: withBase("/"),
        disallow: PRIVATE_PATHS.map(withBase),
      },
    ],
    sitemap: appUrl("/sitemap.xml"),
    host: base.origin,
  };
}
