"use client";

import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { noteOpenFrom } from "@/lib/analytics";

export interface HeardLink {
  token: string;
  title: string;
}

/** 다 들은 자리에 두는 기사 수 */
export const JUST_HEARD_MAX = 3;

/**
 * 다 들은 자리의 '방금 들은 소식'(2026-12-12 듣기·읽기 점검 → 사용자 '모두 진행해' 3번 '듣기에서 기사로 가는 다리').
 * 들은 뒤 기사로 넘어갈 길이 없었다(Free 58명이 닷새 동안 기사를 연 건 11번, 듣기는 아침 7~9시·읽기는 오후 5시·밤에 몰림).
 * 앵커 브리핑은 원고 문단에 짝지은 기사(lib/script-links.ts), 오늘 소식은 이번에 들은 소식. 상자 없이 줄로(맹고 디자인 취향)
 */
export function JustHeard({ items, where, className = "" }: { items: readonly HeardLink[]; where: string; className?: string }) {
  if (!items.length) return null;
  return (
    <section aria-label="방금 들은 소식" className={className}>
      <h3 className="text-[14px] font-extrabold">방금 들은 소식</h3>
      <ul className="mt-1 divide-y divide-line">
        {items.slice(0, JUST_HEARD_MAX).map((it) => (
          <li key={it.token}>
            <Link
              href={`/article/${it.token}`}
              onClick={() => noteOpenFrom(where)}
              className="flex min-h-12 items-center gap-2 py-2.5 text-[15px] font-bold leading-snug tracking-[-0.02em] text-ink no-underline"
            >
              <span className="line-clamp-2 min-w-0 flex-1 break-keep">{it.title}</span>
              <IconChevronRight className="size-5 shrink-0 text-faint" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 오늘 소식에서 이번에 들은 소식(들음으로 남은 것) 중 뒤의 셋을 차례대로. 오늘 화면에 없는 소식(플레이리스트 등)은 뺀다 */
export function heardLinks(chapters: readonly { clusterId: number }[], listened: ReadonlySet<number>, items: readonly { clusterId: number; token: string; title: string }[]): HeardLink[] {
  const byId = new Map(items.map((i) => [i.clusterId, i]));
  return chapters
    .filter((c) => listened.has(c.clusterId) && byId.has(c.clusterId))
    .slice(-JUST_HEARD_MAX)
    .map((c) => ({ token: byId.get(c.clusterId)!.token, title: byId.get(c.clusterId)!.title }));
}

/** 원고 문단 아래 그 이야기의 기사 한 줄(앵커 원고: '기사 제목…'). label을 주면 그 말만(소식 원고 끝 '전체 기사 읽기') */
export function ParaLink({ link, where, label }: { link: HeardLink; where: string; label?: string }) {
  return (
    <Link
      href={`/article/${link.token}`}
      onClick={() => noteOpenFrom(where)}
      aria-label={label ? `${label}: ${link.title}` : `기사 읽기: ${link.title}`}
      className="mt-0.5 flex min-h-10 items-center gap-1.5 text-[13.5px] font-bold text-sub no-underline hover:text-ink"
    >
      <span className="shrink-0 text-ink">{label ?? "기사"}</span>
      {!label && <span className="min-w-0 truncate">{link.title}</span>}
      <IconChevronRight className="size-4 shrink-0" />
    </Link>
  );
}
