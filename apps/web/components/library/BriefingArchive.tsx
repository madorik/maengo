"use client";

import Link from "next/link";
import { useState } from "react";
import { IconCheck, IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Spinner } from "@/components/ui/Spinner";
import { SLOT_LABEL } from "@maengo/core/sections";
import { plainHeadline } from "@/lib/insight-rules";
import { keepNumbers } from "@/lib/insight-card";
import { PLAYLIST_MAX } from "@/lib/playlist";
import type { ArchivedBriefing, BriefingArchive } from "@/lib/server/feed";

/**
 * 보관함 '브리핑' 탭(2026-12-05 시안 P2, 사용자 '브리핑도 목록으로, 핵심 내용과 썸네일로. 오늘 브리핑 페이지랑 겹치지 않게').
 * 날짜 줄기(점과 선) 아래 받은 브리핑 한 편이 한 줄: 왼쪽 가로 썸네일(대표 사진·길이·들은 만큼 막대, 누르면 다시 듣기),
 * 오른쪽 출근길·퇴근길과 소식 수, 그날의 한 줄(이슈 분석 제목), 핵심 이슈 이름. 글을 누르면 그 브리핑의 소식이 아래로 펼쳐진다.
 * 이슈 분석을 다시 펼쳐 보이지 않는다(오늘 화면과 겹친다). 다시 듣기는 오늘 화면 '다시 듣기'와 같은 playPlaylist(Premium)
 */
export function BriefingArchiveList({ archive }: { archive: BriefingArchive }) {
  if (!archive.groups.length) {
    return (
      <div className="mt-10 px-[18px] text-center">
        <p className="text-[15px] font-semibold leading-relaxed text-sub">아직 받은 브리핑이 없어요.</p>
      </div>
    );
  }
  return (
    <div className="mt-2">
      {archive.groups.map((g, k) => {
        const last = k === archive.groups.length - 1;
        const allHeard = g.briefings.every((b) => b.heard >= b.ids.length);
        return (
          <section key={g.date} aria-label={g.label} className="relative mt-6 pl-6">
            {!last && <span aria-hidden="true" className="absolute bottom-[-24px] left-1 top-4 w-[1.5px] bg-line" />}
            <span aria-hidden="true" className={`absolute left-0 top-[7px] size-2.5 rounded-full ${k === 0 ? "bg-mango-dark" : "bg-line-dark"}`} />
            <h2 className="flex items-baseline gap-2 text-[17px] font-extrabold tracking-[-0.035em]">
              {g.label}
              {allHeard && (
                <span className="ml-auto inline-flex items-center gap-1 text-[13px] font-bold text-leaf">
                  <IconCheck className="size-3.5 [stroke-width:3]" />다 들음
                </span>
              )}
            </h2>
            <ul className="mt-1">
              {k === 0 && archive.pendingPm && <PendingRow at={archive.pendingPm} />}
              {g.briefings.map((b) => (
                <BriefingRow key={`${b.date}:${b.slot}`} b={b} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** 오늘 퇴근길 브리핑이 아직 안 왔을 때 한 줄 */
function PendingRow({ at }: { at: string }) {
  return (
    <li className="flex items-center gap-3 border-b border-line py-3.5">
      <span aria-hidden="true" className="flex h-[84px] w-[120px] shrink-0 items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-line-dark text-faint">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" />
        </svg>
      </span>
      <p className="min-w-0 text-[15px] font-extrabold">
        {SLOT_LABEL.pm} 브리핑
        <span className="block text-[13px] font-semibold text-sub">{at}에 와요</span>
      </p>
    </li>
  );
}

function BriefingRow({ b }: { b: ArchivedBriefing }) {
  const [open, setOpen] = useState(false);
  const title = `${SLOT_LABEL[b.slot]} 브리핑`;
  const listId = `brief-${b.date}-${b.slot}`;
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex gap-3 py-3.5">
        <PlayThumb b={b} title={title} />
        <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left">
          <span className="block text-[12px] font-extrabold text-mango-deep">
            {title}
            <span className="font-semibold text-sub"> · 소식 {b.ids.length}개</span>
          </span>
          <span className="mt-[3px] line-clamp-2 break-keep text-[15.5px] font-extrabold leading-[1.42] tracking-[-0.035em] text-ink tabular-nums">{keepNumbers(plainHeadline(b.headline))}</span>
          <span className="mt-1 block truncate text-[12.5px] font-semibold text-sub">{b.issues.join(" · ")}</span>
        </button>
      </div>
      {open && (
        <ol id={listId} aria-label={`${title} 소식`} className="mb-3 ml-[132px] border-l-2 border-line pl-3">
          {b.items.map((it, i) => (
            <li key={it.token}>
              <Link href={`/article/${it.token}`} className="flex gap-2 py-1.5 no-underline">
                <span aria-hidden="true" className="w-4 shrink-0 font-round text-[13px] font-black text-faint">
                  {i + 1}
                </span>
                <span className={`min-w-0 text-[14px] font-semibold leading-[1.45] ${it.done ? "text-sub" : "text-ink"}`}>
                  {it.title}
                  {it.done && <span className="sr-only">, 읽음</span>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/**
 * 가로 썸네일(120×84): 대표 사진(없으면 남색), 오른쪽 아래 길이, 아래 끝 들은 만큼 막대(다 들으면 초록), 가운데 재생 원.
 * 누르면 그 브리핑을 플레이어로 이어 듣는다(듣는 중이면 일시정지). Free는 Premium 배지와 함께 결제 페이지로
 */
function PlayThumb({ b, title }: { b: ArchivedBriefing; title: string }) {
  const profile = useProfile();
  const p = usePlayer();
  const [failed, setFailed] = useState(false);
  const ids = b.ids.slice(0, PLAYLIST_MAX);
  const mine = !!p.playlist && p.playlist.length === ids.length && p.playlist.every((id, i) => id === ids[i]);
  const playing = mine && p.status === "playing";
  const pct = Math.round((100 * Math.min(b.heard, b.ids.length)) / Math.max(1, b.ids.length));
  const face = (
    <>
      {b.photo && !failed && (
        // 언론사마다 주소가 달라 next/image 허용 목록에 넣을 수 없다(ArticlePhoto와 같은 사정)
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
      )}
      <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_top,rgba(27,31,59,0.55),rgba(27,31,59,0.05)_60%)]" />
      <span aria-hidden="true" className="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#1F2340]/70 text-white">
        {p.starting && !mine ? <Spinner className="size-4" /> : playing ? <IconPause className="size-4" /> : <IconPlay className="ml-0.5 size-4" />}
      </span>
      <span className="absolute bottom-2.5 right-1.5 rounded-md bg-[#1B1F3B]/80 px-1.5 py-px font-round text-[12px] font-extrabold text-white">{b.minutes}분</span>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
        <i className={`block h-full ${pct >= 100 ? "bg-leaf-bright" : "bg-[#FFC23D]"}`} style={{ width: `${pct}%` }} />
      </span>
    </>
  );
  const cls = "relative block h-[84px] w-[120px] shrink-0 overflow-hidden rounded-[14px] bg-[#2B3050] active:scale-[0.98] motion-reduce:active:scale-100";
  const heardLabel = b.heard >= b.ids.length ? "다 들음" : `${b.ids.length}개 중 ${b.heard}개 들음`;
  if (!profile.audio) {
    return (
      <Link href="/premium" aria-label={`${title} 듣기, Premium에서 들을 수 있어요. ${heardLabel}`} className={cls}>
        {face}
        <span className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-paper shadow-[0_0_0_1px_var(--color-line)]">
          <PremiumBadge className="[&_svg]:size-4" />
        </span>
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-busy={(!mine && p.starting) || undefined}
      aria-label={`${playing ? `${title} 일시정지` : `${title} 듣기`}. ${heardLabel}`}
      onClick={() => {
        // 재생은 누른 손짓 안에서 건다(iOS 자동 재생 정책)
        if (playing) return p.pause();
        if (mine) return p.play();
        p.playPlaylist(ids);
      }}
      className={cls}
    >
      {face}
    </button>
  );
}
