"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconBack, IconExternal } from "@/components/icons";
import { BookmarkButton } from "@/components/ui/BookmarkButton";
import { CATEGORY_LABEL } from "@maengo/core/categories";
import { SECTION_LABEL, isSection } from "@maengo/core/sections";
import type { FeedItem } from "@/lib/types";
import { ShareButton } from "./ShareButton";

/**
 * 글 화면 머리(기사 G, 2026-12-05 사용자 '기사상세 상단 타이틀에는 기사의 이미지도 겹쳐서 보였으면 해').
 * 원문 대표 사진을 화면 폭 끝까지 깔고 아래로 짙어지는 남색 그러데이션 위에 분야·출처, 제목, 시각·원문 보기를 흰 글자로 얹는다.
 * 사진이 없거나(영상 포함) 못 불러오면 남색 바탕만(기사 B 남색 머리와 같은 모양). 사진은 맹고 서버에 복사하지 않고 원문 주소에서 바로 보인다(ArticlePhoto와 같다).
 * 위 막대(ArticleTopBar: 뒤로·차례·북마크·공유)는 사진 위에 투명하게 떠 있다가, 머리를 지나 내려가면 흰 막대로 바뀌어 붙는다.
 * 막대와 사진 머리(ArticleCover)를 나눈 까닭: 앱에서 좌우로 밀어 글을 넘길 때 사진 머리는 본문과 같이 밀리고(ArticleView의 밀리는 묶음 안), 막대는 제자리에 둔다
 */
const COVER_ID = "article-cover";

/** 글 화면 위 막대. 사진 머리(#article-cover) 위에 떠 있다가 머리를 지나면 흰 막대 */
export function ArticleTopBar({ item, count }: { item: FeedItem; count: string }) {
  const [solid, setSolid] = useState(false);

  useEffect(() => {
    const el = document.getElementById(COVER_ID);
    if (!el) return;
    // 머리 아래 끝이 위 막대(56px + 안전 영역) 밑으로 올라가면 흰 막대
    const check = () => setSolid(el.getBoundingClientRect().bottom <= 72);
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [item.clusterId]);

  return (
    <header
      className={`sticky top-0 z-10 -mb-[calc(56px+env(safe-area-inset-top))] border-b pt-[env(safe-area-inset-top)] transition-colors duration-150 motion-reduce:transition-none ${
        solid ? "border-line bg-paper" : "border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-14 max-w-[720px] items-center gap-2 px-2">
        {/* 어디서 들어왔든 오늘 소식으로 간다(2026-10-25 사용자 결정) */}
        <Link
          href="/today"
          className={`inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[15px] font-extrabold no-underline ${solid ? "text-sub hover:bg-snow" : "text-white hover:bg-white/10"}`}
        >
          <IconBack />
          오늘 소식
        </Link>
        <span className={`ml-auto pr-1 font-round text-[15px] font-black ${solid ? "text-faint" : "text-white/70"}`}>{count}</span>
        <BookmarkButton item={item} onDark={!solid} />
        <ShareButton item={item} onDark={!solid} />
      </div>
    </header>
  );
}

/** 사진 위 제목 머리. 사진이 없거나 못 불러오면 남색 바탕만 */
export function ArticleCover({ item }: { item: FeedItem }) {
  const [failed, setFailed] = useState(false);
  const photo = item.kind === "article" && item.photo?.url && !failed ? item.photo : null;
  const label = item.section && isSection(item.section) ? SECTION_LABEL[item.section] : CATEGORY_LABEL[item.category];
  const sourceLink = item.kind === "video" ? "유튜브에서 보기" : "원문 보기";

  return (
    <section id={COVER_ID} aria-labelledby="article-title" className="relative overflow-hidden bg-[#1F2340] text-white">
      {photo && (
        // 언론사마다 주소가 달라 next/image 허용 목록에 넣을 수 없다(ArticlePhoto와 같은 사정)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo.url}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {/* 사진이 밝아도 흰 제목이 읽히게 아래쪽을 거의 불투명하게(위쪽은 막대 아이콘이 보이게 살짝) */}
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_top,rgba(27,31,59,0.96)_0%,rgba(27,31,59,0.78)_38%,rgba(27,31,59,0.2)_70%,rgba(27,31,59,0.5)_100%)]"
      />
      <div className="relative mx-auto flex min-h-[calc(340px+env(safe-area-inset-top))] max-w-[680px] flex-col justify-end px-5 pb-[22px] pt-[calc(80px+env(safe-area-inset-top))]">
        <p className="text-[13px] font-extrabold text-[#FFC23D]">
          {label}
          <span className="font-semibold text-white/80">
            {" "}
            · {item.sourceLabel}
            {item.coverage && item.kind === "article" ? ` · ${item.coverage}` : ""}
          </span>
        </p>
        <h1 id="article-title" className="mt-2 break-keep text-[25px] font-black leading-[1.32] tracking-[-0.04em] text-balance md:text-[32px]">
          {item.title}
        </h1>
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] font-semibold text-white/80">
          {item.author && <span className="font-extrabold text-white">{item.author}</span>}
          <span>{item.publishedLabel}</span>
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-extrabold text-white no-underline hover:underline">
            {sourceLink}
            <IconExternal className="size-4" />
            <span className="sr-only">(새 탭에서 열림)</span>
          </a>
        </p>
        {photo?.source && <p className="mt-1.5 text-[11.5px] font-semibold text-white/60">사진 · {photo.source}</p>}
      </div>
    </section>
  );
}
