import type { MetadataRoute } from "next";
import { LANDING_UPDATED_ON, LEGAL_EFFECTIVE_ON, PRIVACY_UPDATED_ON, appUrl } from "@/lib/site";

// 공개 페이지 목록. lastmod는 내용이 실제로 바뀐 날만 쓴다(빌드 시각을 쓰면 배포마다 모두 '바뀜'이 돼 검색엔진이 믿지 않는다).
// 2026-12-01 공개 분야 페이지(/topics…)를 없애 소개·약관·처리방침·계정 삭제만 남았다.
export default function sitemap(): MetadataRoute.Sitemap {
  const legal = (path: string, priority: number) => ({ url: appUrl(path), lastModified: path === "/privacy" ? PRIVACY_UPDATED_ON : LEGAL_EFFECTIVE_ON, changeFrequency: "yearly" as const, priority });
  return [
    { url: appUrl("/"), lastModified: LANDING_UPDATED_ON, changeFrequency: "weekly", priority: 1 },
    legal("/terms", 0.3),
    legal("/privacy", 0.3),
    legal("/delete-account", 0.2),
  ];
}
