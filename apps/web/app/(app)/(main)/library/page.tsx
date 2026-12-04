import { isSection } from "@maengo/core/sections";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { LibraryView } from "@/components/library/LibraryView";
import { isAppUserAgent } from "@/lib/app-client";
import { parseLibraryQuery } from "@/lib/library-search";
import { briefingArchive, getLibrary } from "@/lib/server/feed";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "보관함" };

type Props = { searchParams: Promise<{ tab?: string; page?: string; section?: string; read?: string; bookmark?: string; q?: string }> };

export default async function LibraryPage({ searchParams }: Props) {
  const profile = await requireProfile();
  const sp = await searchParams;
  // 앱(User-Agent에 MaengoApp/)은 이어 붙이기라 늘 1쪽부터 그린다. 서버에서 정해야 첫 그림(하이드레이션)이 서버 HTML과 같다
  const infinite = isAppUserAgent((await headers()).get("user-agent"));
  // 탭(2026-12-05 시안 M2·P2): 브리핑(기본) | 소식(?tab=news). 거르기·검색·쪽 주소(예전 링크 ?bookmark=1 등)는 소식 탭으로 연다
  const news = sp.tab === "news" || !!(sp.q || sp.section || sp.read || sp.bookmark || sp.page);
  if (!news) return <LibraryView tab="briefing" archive={await briefingArchive(profile)} infinite={infinite} />;
  const lib = await getLibrary(profile, {
    page: infinite ? 1 : Number(sp.page) || 1,
    section: isSection(sp.section) ? sp.section : null,
    read: sp.read === "unread" ? "unread" : null,
    bookmark: sp.bookmark === "1",
    query: parseLibraryQuery(sp.q),
  });
  return <LibraryView tab="news" lib={lib} infinite={infinite} />;
}
