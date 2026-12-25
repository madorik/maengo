"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { announceUnread } from "@/components/app/NotificationBell";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { IconPlus } from "@/components/icons";
import { usePlayer, type PlayerApi } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { CATEGORY_LABEL } from "@maengo/core/categories";
import { SECTION_LABEL, isSection } from "@maengo/core/sections";
import { useMoreArrival } from "./arrival";
import { InsightHead } from "./BriefingInsight";
import { EmptyToday } from "./EmptyToday";
import { FillToday } from "./FillToday";
import { SignupGift } from "./SignupGift";
import { Thumb } from "./Thumb";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { startTour, useTourSeen } from "@/lib/feature-tour-state";
import type { FeedItem } from "@/lib/types";

/**
 * 오늘 화면(2026-11-26 시안 6안 홈): 오전에 열면 출근길, 오후에 열면 퇴근길 브리핑.
 * 위에서부터 ① 머리(작은 줄 '출근길 브리핑, 11월 26일 수요일' + 인사이트 문장이 굵은 제목, 오른쪽에 큰 재생 원 = 브리핑 듣기)
 * ② 오늘의 이슈 분석 숫자판(2026-12-04 형식 21: 칸 2×2·사정 칸·이번 주 일정, issue/IssueBoard.tsx) ③ 오늘 소식(다섯 줄 + '+ 더보기', 보관함과 같은 소식 줄).
 * 예전(2026-11-10 G안)의 남색 듣기 막대·출근길 노선·목록/노선 전환·맞춤 체크 칸은 시안에 없어서 뺐다(맞춤 체크는 흐름 상세 시트의 '챙겨 볼 것'으로).
 * 퇴근길이라고 화면을 남색으로 바꾸지 않는다(2026-11-26 사용자): 출근길·퇴근길 모두 사용자가 고른 밝기를 따르고, 제목 글자로만 구분한다.
 * notice는 맨 위 결제 안내 띠, head·flows는 오늘의 인사이트(서버가 Suspense로 끼운다, today/page.tsx).
 * 오늘 소식이 아직 없으면 ②③ 대신 empty(EmptyToday: 남색 카드 + 어제 못 본 소식·다시 듣기·이번 주 일정, 2026-11-26 시안 '오늘 소식 오기 전').
 * 오늘 브리핑이 오기 전(아침 7:10 전)엔 지난 브리핑(보통 어제 퇴근길)을 같은 모양 그대로 보여 준다(data.carried, 2026-12-04 사용자).
 * 이때 더 받기·더 보기는 없고(오늘 소식을 알림 전에 만들지 않는다), 알림 무렵부터 화면을 새로 그려 오늘 브리핑이 오면 바꾼다
 */
export function TodayList({
  notice,
  overlays,
  head,
  flows,
  empty,
}: {
  notice?: ReactNode;
  /** 화면 위에 뜨는 창(결과 알림 시트 등). 맨 위 칸이 아니게 머리 뒤에 둔다(닫혀 있어도 <dialog>가 있어 머리 사진이 머리말에 붙지 않았다, 2026-12-06) */
  overlays?: ReactNode;
  /** 머리의 인사이트 제목 */
  head?: ReactNode;
  /** 오늘의 흐름 */
  flows?: ReactNode;
  /** 오늘 소식이 아직 없을 때 남색 카드와 '기다리는 동안' 칸들(서버가 끼운다). 없으면 카드만 */
  empty?: ReactNode;
}) {
  const { data, game, consumed, listenAccess } = useToday();
  const player = usePlayer();
  const anchor = useAnchor();
  const { expect, settle } = useMoreArrival(data.items.map((i) => i.clusterId));
  // 처음 온 회원(가입 7일 안)의 기능 안내(FeatureTour)는 소식이 들어와 아래 막대가 그려지면 바로 시작한다(첫 짚을 곳이 막대의 재생 버튼).
  // 2026-12-19 온보딩 점검 1번: 이슈 분석을 기다리던 때는 가입 뒤 중앙값 33초에야 첫 카드와 알림 묻기가 떴다. 가입 축하 팝업은 안내를 본 뒤에
  const tourSeen = useTourSeen();
  const newMember = !!data.signupGift;
  useEffect(() => {
    if (newMember && game.total > 0 && !tourSeen) startTour();
  }, [newMember, game.total, tourSeen]);
  const items = data.items;
  // 오늘 브리핑 전이라 지난 브리핑을 보여 주는 중이면 더 받기·더 보기를 숨긴다
  const carried = !!data.carried;
  useBriefingArrival(data.carried?.nextAt ?? null);
  useBriefingSeen(data.date, data.slot ?? "am", items.length > 0);
  // 브리핑을 듣는 동안(멈춤 포함) 듣는 소식 줄을 회색으로 표시하고 화면 위로 올린다(2026-11-11 사용자)
  const ride = rideOf(player, items);
  useFollowListening(ride);
  // 줄마다 재생·일시정지(2026-11-11 사용자: 버튼이 위에만 있어 불편). 듣는 줄이면 멈춤·이어서, 다른 줄이면 그 소식부터. 들을 수 없는 계정(몫을 다 쓴 Free 등)은 버튼이 없다
  const canListen = player.enabled && items.some((i) => listenAccess(i.clusterId) !== null);
  const toggle = canListen
    ? (index: number) => {
        const it = items[index];
        if (!it) return;
        if (ride?.index === index) return ride.playing ? player.pause() : player.play();
        player.playFrom(it.clusterId);
      }
    : undefined;

  return (
    <div className="mx-auto max-w-[640px] px-4 pb-4 pt-5 lg:pt-8">
      {notice}

      {/* 머리: 인사이트 한 줄이 제목(서버가 만들어 끼운다). 2026-11-26 사용자: 오른쪽 재생 원을 뺐다 — 전체 듣기는 아래 플레이어 막대로.
          사진 머리는 이 칸이 맨 위일 때 위 여백을 지워 머리말에 붙는다(BriefingInsight [section:first-child>&]). 그래서 화면 위에 뜨는 창(가입 축하·결과 알림 시트)은
          이 칸 뒤에 둔다(2026-12-06 사용자 '상단에 이미지 사이에 빈 공간': 닫혀 있어도 그려지는 <dialog>가 앞에 있어 맨 위가 아니었다) */}
      <section aria-labelledby="briefing-title" className="px-1.5">
        {game.total > 0 ? head : <InsightHead headline={null} plain />}
      </section>
      {/* 가입 축하(7일 무료 체험) 팝업: 기능 안내를 본 뒤, 브리핑(앵커 또는 오늘 소식)을 다 들었을 때.
          2026-12-19 온보딩 점검 6번: 다음 날부터는 열자마자 떠서 출근길에 듣겠다고 온 사람에게 맨 앞이 결제 권유였다(체험 동의 0/57). 이제 어느 날이든 다 들은 기분 좋은 때에만 */}
      {data.signupGift?.offer && tourSeen && (player.status === "done" || anchor.status === "done") && <SignupGift gift={data.signupGift} />}
      {overlays}

      {game.total > 0 ? (
        <>
          {flows}
          <NewsSection items={items} consumed={consumed} ride={ride} onToggle={toggle} />
        </>
      ) : (
        <div className="mt-4">{empty ?? <EmptyToday data={null} />}</div>
      )}

      {/* '더 보기'(10개씩, 2026-11-12 사용자). 2026-12-02부터 상한 없이 그날 나온 소식을 다 볼 때까지(lib/more.ts).
          머리 아래 '남은 소식 n개 받기'(브리핑이 하루 소식보다 적을 때)는 없앴다(2026-12-12 사용자 '남은소식 1개 받기 이런 버튼은 제거해':
          남색 머리 바로 아래 남색 버튼이 붙었다). 그런 날에도 아래 '더 보기'로 더 받는다(서버는 받은 개수에서 10개 더, api/feed/today/fill) */}
      {!carried && game.total > 0 && (
        <FillToday
          mode="more"
          remaining={0}
          doneLabel={`${data.slot === "pm" ? "오후" : "오전"} 주요 뉴스는 다 봤어요!`}
          onExpect={expect}
          onSettle={settle}
        />
      )}
      {/* AI 사용 고지(2026-12-25 사용자 '모두 다 해', 보고서 제안 5: 인공지능기본법 계도기간이 끝나기 전에 브리핑 화면 한 곳에) */}
      {game.total > 0 && <p className="mt-8 px-1.5 text-[12.5px] font-medium leading-[1.55] text-sub break-keep">맹고 AI가 기사와 시세를 요약·분석한 브리핑이에요. 오류가 있을 수 있고 투자 권유가 아니에요.</p>}
    </div>
  );
}

/** 알림 시각 이만큼 전부터 오늘 브리핑이 왔는지 본다(배송이 알림 6분 전부터 만든다, lib/server/feed.ts DELIVERY_LEAD_MS) */
const ARRIVAL_LEAD_MS = 6 * 60_000;
/** 그동안 화면을 새로 그리는 간격(보통 1~2분 안에 온다) */
const ARRIVAL_POLL_MS = 20_000;

/**
 * 지난 브리핑을 보여 주는 동안(nextAt = 오늘 브리핑 알림 시각): 알림 6분 전부터 20초마다 화면을 새로 그려 오늘 브리핑이 오면 바꾼다.
 * 오늘 것이 오면 서버가 carried를 빼서 멈춘다. 앱이 뒤에 있다 돌아오면 TodayProvider가 새로 그린다(보여 주는 날이 오늘이 아니면)
 */
function useBriefingArrival(nextAt: number | null) {
  const router = useRouter();
  useEffect(() => {
    if (nextAt === null) return;
    let poll: ReturnType<typeof setInterval> | undefined;
    const wait = setTimeout(() => {
      router.refresh();
      poll = setInterval(() => router.refresh(), ARRIVAL_POLL_MS);
    }, Math.max(0, nextAt - ARRIVAL_LEAD_MS - Date.now()));
    return () => {
      clearTimeout(wait);
      clearInterval(poll);
    };
  }, [nextAt, router]);
}

/** 브리핑 듣는 자리: 오늘 소식 중 몇 번째를 듣는지, 그 소식을 얼마나 들었는지(0~1), 지금 소리가 나는지 */
type Ride = { index: number; frac: number; playing: boolean };

/** 오늘 브리핑을 듣는 중(멈춤 포함)이면 그 자리. 플레이리스트를 듣거나 아직 시작 전·다 들었으면 null */
function rideOf(p: PlayerApi, items: FeedItem[]): Ride | null {
  if (p.playlist || p.cur < 0 || (p.status !== "playing" && p.status !== "paused")) return null;
  const ch = p.chapters[p.cur];
  if (!ch) return null;
  const index = items.findIndex((i) => i.clusterId === ch.clusterId);
  if (index < 0) return null;
  const span = ch.endMs - ch.startMs;
  const frac = span > 0 ? Math.min(1, Math.max(0, (p.posMs - ch.startMs) / span)) : 0;
  return { index, frac, playing: p.status === "playing" };
}

/**
 * 듣는 소식이 바뀌면 그 줄을 화면 맨 위로 올린다(2026-11-11 사용자: 듣는 소식이 옮겨 갈 때마다 그 소식이 맨 위에 보이게).
 * 소리가 나는 소식이 바뀔 때만 한 번 움직인다(멈춘 채 화면에 들어오거나, 같은 소식을 듣는 동안 내려 본 것은 건드리지 않는다)
 */
function useFollowListening(ride: Ride | null) {
  const index = ride?.index ?? -1;
  const playing = !!ride?.playing;
  /** 마지막으로 올려 준 소식(멈췄다 다시 들어도 같은 소식이면 다시 올리지 않는다). 듣기를 끝내면 지운다 */
  const shown = useRef(-1);
  useEffect(() => {
    if (index < 0) {
      shown.current = -1;
      return;
    }
    if (!playing || index === shown.current || document.visibilityState !== "visible") return;
    shown.current = index;
    const el = document.querySelector<HTMLElement>(`[data-listen-index="${index}"]`);
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [index, playing]);
}

/** 자동으로 올릴 때 위쪽 막대(모바일 머리말)에 가리지 않게 남기는 자리 */
const FOLLOW_MARGIN = "scroll-mt-[calc(68px+env(safe-area-inset-top))] lg:scroll-mt-6";

/** 소식 줄에 달지 않는 분야 꼬리표: 거의 모든 소식이 경제라 꼬리표가 가르지 못한다(2026-12-19 점검 B5) */
const PLAIN_LABELS = new Set([SECTION_LABEL.economy, CATEGORY_LABEL.finance]);

function sectionLabel(item: FeedItem): string {
  return item.section && isSection(item.section) ? SECTION_LABEL[item.section] : CATEGORY_LABEL[item.category];
}

/** 소식 줄 아래 흐린 글: '언론 3곳, 오늘 오전 9시'(한 곳이면 언론사 이름) */
function metaOf(item: FeedItem): string {
  const from = (item.sourceCount ?? 0) >= 2 ? `언론 ${item.sourceCount}곳` : item.sourceLabel;
  return [from, item.publishedLabel].filter(Boolean).join(", ");
}

/** 처음에 보이는 소식 수. '+ 더보기'를 누르면 나머지를 편다 */
const NEWS_FIRST = 5;

/**
 * 오늘 소식(2026-12-04 시안 머리 B 화면, 사용자 '오늘소식 오른쪽 옆에 +더보기 추가해줘'): 제목 '오늘 소식' + 오른쪽 '+ 더보기' → 소식 줄 다섯 개.
 * 머리의 '전체 듣기'는 없앴다(2026-12-19 사용자 시안 A2 '막대가 유일한 입구' 고름): 처음부터 듣기는 아래 고정 막대(components/listen/ListenWidget.tsx)로, 소식마다 듣기는 줄의 '듣기' 버튼으로.
 * 위에 숫자판·사정 칸·이번 주 일정이 올라와서 처음엔 다섯 줄만 보이고, '+ 더보기'로 그날 받은 소식을 다 편다(그 뒤 더 받기는 맨 아래 '더 보기').
 * 듣는 소식이 접힌 줄로 넘어가면 저절로 편다(듣는 줄을 화면 위로 올려야 해서). 예전 분야 칩(최신·경제·부동산)은 시안에 없어 뺐다(다루는 분야가 둘뿐이다).
 * 소식 줄은 보관함과 같은 모양(library/LibraryCards.tsx EntryRow)
 */
function NewsSection({
  items,
  consumed,
  ride,
  onToggle,
}: {
  items: FeedItem[];
  consumed: (id: number) => boolean;
  ride: Ride | null;
  /** 줄의 재생·일시정지 버튼. 없으면 버튼을 그리지 않는다 */
  onToggle?: (index: number) => void;
}) {
  const [more, setMore] = useState(false);
  const all = more || items.length <= NEWS_FIRST || (ride?.index ?? -1) >= NEWS_FIRST;
  const shown = all ? items : items.slice(0, NEWS_FIRST);
  const { data } = useToday();
  const listRef = useRef<HTMLUListElement>(null);
  // 목록 첫 줄이 반 넘게 보이면 한 번 센다(GA4 news_view → item_open, 2026-12-12 듣기·읽기 점검 '모두 진행해' 6번:
  // 목록이 첫 화면에서 두 화면쯤 아래라 목록을 본 사람 중 몇이 글을 여는지 몰랐다). 그 브리핑에 한 번
  const viewKey = `${data.date}:${data.slot ?? "am"}`;
  const count = items.length;
  useEffect(() => {
    const first = listRef.current?.firstElementChild;
    if (!first || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        track("news_view", { slot: viewKey.split(":")[1], count });
      },
      { threshold: 0.5 },
    );
    io.observe(first);
    return () => io.disconnect();
    // 브리핑이 바뀔 때만 다시 센다(소식 수가 늘어도 같은 브리핑이면 한 번)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);
  return (
    <section aria-labelledby="news-title" className="mt-6">
      <div className="flex min-h-11 items-center justify-between gap-2 px-1.5">
        <h2 id="news-title" className="text-[19px] font-black tracking-[-0.035em]">
          오늘 소식
        </h2>
        {!all && (
          <button
            type="button"
            onClick={() => setMore(true)}
            aria-expanded={false}
            aria-controls="today-news"
            className="inline-flex min-h-11 items-center gap-1 pl-1 text-[14px] font-bold text-sub hover:text-ink"
          >
            <IconPlus className="size-4 [stroke-width:2.4]" />
            더보기
          </button>
        )}
      </div>
      <ul ref={listRef} id="today-news" aria-label="소식" className="mt-0.5 px-1.5">
        {shown.map((item, i) => {
          const listening = ride?.index === i;
          return (
            <NewsRow
              key={item.clusterId}
              item={item}
              index={i}
              first={i === 0}
              listening={listening}
              done={consumed(item.clusterId) && !listening}
              playing={listening && !!ride?.playing}
              onToggle={onToggle && (() => onToggle(i))}
            />
          );
        })}
      </ul>
    </section>
  );
}

/**
 * 소식 줄: 보관함의 줄과 같은 모양(바탕 위의 줄, 줄 사이는 얇은 선). 왼쪽에 분야 이름(망고 진한 글자)·제목 두 줄·흐린 '언론 n곳, 시각'과
 * 같은 줄 오른쪽 끝 밑줄 친 '듣기', 오른쪽에 둥근 정사각 사진. 읽은 소식은 '읽음' 글자를 적지 않고 제목·분야를 흐리게, 사진을 옅게 한다(화면 읽기에는 '읽음').
 * 지금 듣는 줄은 회색 면(snow)으로 살짝 표시한다. 사진이 없으면 사진 자리를 비우지 않고 글이 넓어진다
 */
function NewsRow({
  item,
  index,
  first,
  listening,
  done,
  playing,
  onToggle,
}: {
  item: FeedItem;
  index: number;
  /** 보이는 첫 줄(기능 안내가 짚는 곳) */
  first: boolean;
  listening: boolean;
  done: boolean;
  playing: boolean;
  onToggle?: () => void;
}) {
  const photo = !!(item.photo?.url ?? item.thumbnail);
  return (
    <li
      data-listen-index={index}
      data-cluster={item.clusterId}
      data-tour={first ? "card" : undefined}
      className={`group relative flex items-start gap-3.5 border-b py-3.5 ${FOLLOW_MARGIN} ${listening ? "-mx-3 rounded-2xl border-transparent bg-snow px-3" : "border-line"}`}
    >
      <div className={`flex min-w-0 flex-1 flex-col ${photo ? "min-h-[92px]" : ""}`}>
        {/* 분야 꼬리표는 '경제'가 아닐 때만(2026-12-19 점검 B5: 11-29부터 경제·부동산만 받아 다섯 중 넷이 '경제'라 가를 게 없다) */}
        {!PLAIN_LABELS.has(sectionLabel(item)) && (
          <p className={`mb-1 text-[12.5px] font-extrabold ${done ? "text-sub" : "text-mango-deep"}`}>
            <span className="sr-only">분야 </span>
            {sectionLabel(item)}
          </p>
        )}
        {/* 제목은 두 줄까지, 넘치면 …(2026-11-10 사용자). 17px(2026-12-12 4안 가독성) */}
        <h3 className={`line-clamp-2 text-[17px] font-bold leading-[1.45] tracking-[-0.025em] ${done ? "text-sub" : "text-ink"}`}>
          <Link href={`/article/${item.token}`} aria-current={listening ? "true" : undefined} className="no-underline after:absolute after:inset-0">
            {item.title}
          </Link>
          {done && <span className="sr-only">, 읽음</span>}
        </h3>
        <div className="mt-auto flex items-center justify-between gap-2 pt-0.5 text-[13px] font-medium text-sub">
          <span className="min-w-0 truncate">{metaOf(item)}</span>
          {onToggle && (
            <button
              type="button"
              onClick={onToggle}
              aria-label={playing ? `${item.title} 멈춤` : `${item.title} 듣기`}
              // 밑줄 친 작은 글자 '듣기'(듣는 중이면 '멈춤'). 2026-12-25 사용자 '오늘 소식에 재생 버튼 듣기 텍스트로 바꿔줘' → 같은 날 '듣기에 동그라미로 강조하지마.
              // 그냥 듣기 텍스트 좀 작게 해주고 밑줄로 해줘': 테두리·바탕 없이 13px 글자에 밑줄만. 누름 자리는 보이지 않는 44px(2026-12-19 시안 A2: 손가락 기준 44px)
              className="relative z-10 shrink-0 px-1 text-[13px] font-semibold text-ink underline decoration-1 underline-offset-[3px] before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] active:opacity-60"
            >
              <span aria-hidden="true">{playing ? "멈춤" : "듣기"}</span>
            </button>
          )}
        </div>
      </div>
      {photo && (
        <div className={`relative size-[92px] shrink-0 overflow-hidden rounded-2xl bg-snow ${done ? "opacity-75" : ""}`}>
          <Thumb item={item} className="absolute inset-0 size-full object-cover" />
          <span aria-hidden="true" className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-ink/[0.07]" />
        </div>
      )}
    </li>
  );
}

/** 이 브리핑을 서버에 '봤다'고 알린 때(같은 브리핑을 화면마다 다시 알리지 않게. 알림 줄이 늦게 생겼을 수 있어 10분 지나면 다시) */
const seenAt = new Map<string, number>();
const SEEN_AGAIN_MS = 10 * 60_000;

/**
 * 오늘 화면에 그 브리핑이 보이면 받은 알림 목록(종)의 그 브리핑 알림을 읽음으로 한다(app/api/notifications POST briefing).
 * 2026-12-08부터 브리핑마다 종에 새 알림이 쌓여(알림을 꺼 둔 사람도), 앱에서 바로 열어 봐도 빨간 점이 남았다
 */
function useBriefingSeen(date: string, slot: string, shown: boolean) {
  useEffect(() => {
    const key = `${date}:${slot}`;
    if (!shown || Date.now() - (seenAt.get(key) ?? 0) < SEEN_AGAIN_MS) return;
    seenAt.set(key, Date.now());
    fetch(withBase("/api/notifications"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ briefing: { date, slot } }) })
      .then((r) => (r.ok ? (r.json() as Promise<{ unread?: number }>) : null))
      .then((j) => announceUnread(j?.unread))
      .catch(() => seenAt.delete(key));
  }, [date, slot, shown]);
}
