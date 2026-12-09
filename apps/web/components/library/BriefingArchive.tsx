"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { IconCheck, IconChevronRight, IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { IssueSheet, type IssueTab } from "@/components/today/issue/IssueSheet";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { slotName } from "@maengo/core/sections";
import { kstDate } from "@maengo/core/kst";
import { withBase } from "@/lib/base-path";
import { showGains, type GainShow } from "@/lib/gains";
import { plainHeadline } from "@/lib/insight-rules";
import { keepNumbers } from "@/lib/insight-card";
import { PLAYLIST_MAX } from "@/lib/playlist";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import type { ArchivedBriefing, BriefingArchive } from "@/lib/server/feed";
import type { FeedItem } from "@/lib/types";

/**
 * 보관함 '브리핑' 탭(2026-12-05 시안 P2, 사용자 '브리핑도 목록으로, 핵심 내용과 썸네일로. 오늘 브리핑 페이지랑 겹치지 않게').
 * 날짜 줄기(점과 선) 아래 받은 브리핑 한 편이 한 줄: 왼쪽 가로 썸네일(대표 사진·길이·들은 만큼 막대, 누르면 다시 듣기),
 * 오른쪽 출근길·퇴근길과 소식 수, 그날의 한 줄(이슈 분석 제목), 핵심 이슈 이름. 글을 누르면 그 브리핑의 소식이 아래로 펼쳐진다.
 * 이슈 분석을 다시 펼쳐 보이지 않는다(오늘 화면과 겹친다). 다시 듣기는 오늘 화면 '다시 듣기'와 같은 playPlaylist(Premium)
 */
/**
 * 들은 소식 수: 서버가 그린 들음에 이 화면에서 들은 것을 겹친다. 아래 메뉴가 보관함을 미리 받아 두어(2026-12-09, components/app/BottomNav.tsx)
 * 서버 값이 몇 분 낡을 수 있다. 읽음(done)도 같은 까닭으로 consumed를 겹친다(소식 탭 LibraryCards와 같다)
 */
function heardOf(b: ArchivedBriefing, listened: ReadonlySet<number>): number {
  return b.items.filter((it, i) => it.heard || listened.has(b.ids[i]!)).length;
}

export function BriefingArchiveList({ archive }: { archive: BriefingArchive }) {
  const { listened } = useToday();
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
        const allHeard = g.briefings.every((b) => heardOf(b, listened) >= b.ids.length);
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
        {slotName("pm", kstDate())} 브리핑
        <span className="block text-[13px] font-semibold text-sub">{at}에 와요</span>
      </p>
    </li>
  );
}

type Marks = NonNullable<BriefingInsight["marks"]>;
type Detail = { items: FeedItem[]; insight: BriefingInsight | null; personalOff: boolean };

/**
 * 브리핑 한 줄. 글을 누르면 오늘 화면에서 이슈를 누를 때와 같은 이슈 시트가 뜬다(2026-12-05 사용자 '브리핑 누르면 이렇게 상세 페이지 뜨잖아, 똑같이 해'):
 * 그 브리핑의 저장된 이슈 분석(/api/insight/briefing, 새로 만들지 않는다)으로 첫 이슈부터 열고, 마지막 탭 끝에서 다음 이슈로 이어진다.
 * 근거 소식·물어보기·다음 일정은 그날 그 브리핑 기준, 물어보기 옆 '브리핑 듣기'는 그 브리핑을 처음부터(Premium, Free는 Premium 안내). 결과 알림·연 표시는 그 브리핑 줄에 남긴다.
 * 분석이 없는 예전 브리핑은 소식 목록을 아래로 펼친다
 */
function BriefingRow({ b }: { b: ArchivedBriefing }) {
  const profile = useProfile();
  const { consumed } = useToday();
  const p = usePlayer();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [flow, setFlow] = useState<number | null>(null);
  const [tab, setTab] = useState<IssueTab>("core");
  const [marks, setMarks] = useState<Marks>({});
  const sentOpen = useRef(new Set<number>());
  const title = `${slotName(b.slot, b.date)} 브리핑`;
  const listId = `brief-${b.date}-${b.slot}`;
  const flows = detail?.insight?.flows ?? [];

  const mark = (body: { kind: "open" | "follow" | "unfollow"; flow: number; text?: string }) =>
    fetch(withBase("/api/insight/mark"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ date: b.date, slot: b.slot, ...body }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ marks?: Marks; push?: "on" | "premium" | "limit" | "off"; gains?: GainShow["gains"] }>) : null))
      .then((j) => {
        showGains(j?.gains);
        return j;
      })
      .catch(() => null);
  const openFlow = (k: number, known: Marks = marks) => {
    setTab("core");
    setFlow(k);
    if (sentOpen.current.has(k) || known.opened?.includes(k)) return;
    sentOpen.current.add(k);
    void mark({ kind: "open", flow: k });
  };
  const follow = async (k: number, text: string, on: boolean) => {
    const before = marks;
    const rest = (marks.follow ?? []).filter((x) => !(x.flow === k && x.text === text));
    setMarks({ ...marks, follow: on ? [...rest, { flow: k, text }] : rest });
    const res = await mark({ kind: on ? "follow" : "unfollow", flow: k, text });
    setMarks(res?.marks ?? before);
    if (!res?.marks) toast.showError("결과 알림을 바꾸지 못했어요");
    else toast.showError(!on ? "결과 알림을 껐어요" : res.push === "limit" ? "다음 브리핑에서 먼저 알려 드릴게요" : "결과 나오면 알려 드릴게요");
  };
  const show = async () => {
    if (detail) {
      if (detail.insight?.flows.length) openFlow(0);
      else setOpen(!open);
      return;
    }
    if (busy) return;
    setBusy(true);
    const got = await fetch(withBase(`/api/insight/briefing?d=${b.date}&slot=${b.slot}`))
      .then((r) => (r.ok ? (r.json() as Promise<Detail>) : null))
      .catch(() => null);
    setBusy(false);
    if (!got) return setOpen(!open);
    setDetail(got);
    const known = got.insight?.marks ?? {};
    setMarks(known);
    if (got.insight?.flows.length) openFlow(0, known);
    else setOpen(true);
  };
  // 시트의 '브리핑 듣기': 그 브리핑을 처음부터(썸네일 다시 듣기와 같이 Premium, 누른 손짓 안에서). Free는 시트가 Premium 안내로
  const listen = profile.audio ? () => p.playPlaylist(b.ids.slice(0, PLAYLIST_MAX)) : undefined;
  const opened = flow === null ? null : flows[flow];

  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex gap-3 py-3.5">
        <PlayThumb b={b} title={title} />
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={listId}
          aria-busy={busy || undefined}
          onClick={() => void show()}
          className="min-w-0 flex-1 text-left"
        >
          <span className="flex items-center gap-1.5 text-[12px] font-extrabold text-mango-deep">
            {title}
            <span className="font-semibold text-sub"> · 소식 {b.ids.length}개</span>
            {busy && <Spinner className="ml-auto size-3.5 text-sub" />}
          </span>
          <span className="mt-[3px] line-clamp-2 break-keep text-[15.5px] font-extrabold leading-[1.42] tracking-[-0.035em] text-ink tabular-nums">{keepNumbers(plainHeadline(b.headline))}</span>
          <span className="mt-1 block truncate text-[12.5px] font-semibold text-sub">{b.issues.join(" · ")}</span>
        </button>
      </div>
      {/* 펼친 소식은 썸네일 아래까지 전체 폭으로(2026-12-05 사용자 '브리핑 누르면 디자인 깨진다': 예전엔 썸네일 폭만큼 들여 써서
          오른쪽 좁은 칸에 세 줄씩 꺾였다). 소식 하나가 한 줄, 사이는 얇은 선, 끝에 꺾쇠(누르면 글 화면) */}
      {open && (
        <ol id={listId} aria-label={`${title} 소식`} className="-mt-1 mb-2">
          {b.items.map((it, i) => {
            const done = it.done || consumed(b.ids[i]!);
            return (
              <li key={it.token} className="border-t border-line first:border-t-0">
                <Link href={`/article/${it.token}`} className="flex min-h-12 items-center gap-3 py-2.5 no-underline">
                  <span aria-hidden="true" className="w-5 shrink-0 text-center font-round text-[14px] font-black text-sub tabular-nums">
                    {i + 1}
                  </span>
                  <span className={`line-clamp-2 min-w-0 flex-1 break-keep text-[15px] font-semibold leading-[1.45] ${done ? "text-sub" : "text-ink"}`}>
                    {it.title}
                    {done && <span className="sr-only">, 읽음</span>}
                  </span>
                  <IconChevronRight aria-hidden="true" className="size-4 shrink-0 text-faint" />
                </Link>
              </li>
            );
          })}
        </ol>
      )}
      {detail?.insight && (
        <Sheet frame title={opened?.title ?? ""} open={!!opened} onClose={() => setFlow(null)}>
          {opened && flow !== null && (
            <IssueSheet
              key={flow}
              insight={detail.insight}
              flow={opened}
              index={flow}
              tab={tab}
              onTab={setTab}
              followed={(marks.follow ?? []).filter((x) => x.flow === flow).map((x) => x.text)}
              onFollow={(text, on) => void follow(flow, text, on)}
              premium={profile.plan === "plus"}
              personalOff={detail.personalOff}
              onClose={() => setFlow(null)}
              next={flow < flows.length - 1 ? { title: flows[flow + 1]!.title, open: () => openFlow(flow + 1) } : undefined}
              source={{ date: b.date, slot: b.slot, items: detail.items, listen }}
            />
          )}
        </Sheet>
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
  const heard = heardOf(b, useToday().listened);
  const p = usePlayer();
  const [failed, setFailed] = useState(false);
  const ids = b.ids.slice(0, PLAYLIST_MAX);
  const mine = !!p.playlist && p.playlist.length === ids.length && p.playlist.every((id, i) => id === ids[i]);
  const playing = mine && p.status === "playing";
  const pct = Math.round((100 * Math.min(heard, b.ids.length)) / Math.max(1, b.ids.length));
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
  const heardLabel = heard >= b.ids.length ? "다 들음" : `${b.ids.length}개 중 ${heard}개 들음`;
  if (!profile.audio) {
    return (
      <Link href="/premium?from=archive" aria-label={`${title} 듣기, Premium에서 들을 수 있어요. ${heardLabel}`} className={cls}>
        {/* 썸네일 위 왕관은 뺐다(2026-12-05 사용자 '보관함 브리핑 썸네일에 왕관 아이콘 제거해'). 누르면 Premium 안내로 가는 건 그대로 */}
        {face}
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
