"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { flushSync } from "react-dom";
import { IconChevronDown, IconChevronRight, IconNext, IconPause, IconPlay, IconPrev } from "@/components/icons";
import { MyMangoIcon } from "@/components/abilities/MyTier";
import { PlayerMango } from "@/components/premium/PlayerMango";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { useTourSeen } from "@/components/today/FeatureTour";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Spinner } from "@/components/ui/Spinner";
import { Sheet } from "@/components/ui/Sheet";
import { claimDock, clearPlayerExpand, releaseDock, requestPlayerOpen, setPlayerDocked, takePlayerOpenWhenReady, useDock } from "@/lib/float-dock";
import { LISTEN_COLLAPSED_COOKIE } from "@/lib/ui-prefs";
import { briefingKey, setProgram, useProgram, type Program } from "@/lib/player/program";
import { slotName } from "@maengo/core/sections";
import { AnchorPanel, BarsMark } from "./AnchorPanel";
import { heardLinks, JustHeard } from "./JustHeard";
import { Queue, Switch } from "./controls";
import { ListenLimit } from "./ListenLimit";
import { ListenOfferCard, useListenOffer } from "./ListenOffer";
import { Script } from "./Script";
import { WaitProgress, WaitRing, WaitShort } from "./WaitProgress";
import { SeekBar, SKIP_MS, SkipButton } from "./SeekBar";

/**
 * 오른쪽 아래에 떠 있는 "오늘 소식 전체 듣기". 챗봇 창처럼 누르면 플레이어(듣기 창)가 펼쳐진다.
 * 재생·멈춤은 펼치지 않고 버튼에서 바로 할 수 있다. 플레이어는 (app) 레이아웃에 있어 화면을 옮겨도 이어진다.
 * 플레이리스트를 듣는 동안은 "플레이리스트"로 바뀌고, 맨 아래 버튼으로 오늘 소식 듣기로 돌아온다.
 * ✕로 작은 망고 버튼으로 접고, 그 버튼을 누르면 다시 편다. 막대를 오른쪽으로 밀어도 접히고, 망고를 왼쪽으로 밀어도 펴진다(2026-12-04). 접어 둔 상태는 쿠키에 두어 다음에 열어도 그대로다.
 * 글 화면에는 띄우지 않는다(2026-11-11, 예전엔 플레이어가 돌 때만 띄웠다). 그 자리는 물어보기 버튼(components/article/AskDock.tsx)이 쓴다
 * (2026-11-03 사용자 결정). 띄웠는지는 lib/float-dock.ts로 알려 맹고 AI 버튼이 그 위로 올라가게 하고, 두 창은 한 번에 하나만 편다.
 * 앱(inApp)에서는 창 대신 화면을 꽉 채우는 시트(components/ui/Sheet.tsx full)로 연다(2026-10-19 사용자 결정): 끌어 내리기·안드로이드 뒤로 가기로 닫힌다.
 * 오늘 카드의 '전체 듣기'를 누르면 접혀 있어도 펴서 재생 목록 탭으로 연다(2026-11-09 사용자 결정, lib/float-dock.ts requestPlayerOpen).
 * Free는 브리핑을 하루 한 번(그날 먼저 들은 하나) 끝까지 듣고, 그날 다른 브리핑은 Premium 안내(ListenLimit, 2026-12-05). 플레이리스트는 Premium만.
 * 들을 수 없는 소식 앞에서 멈추면 결제 안내(ListenLimit)
 * 2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로':
 *   창 맨 위 탭 '앵커 브리핑 / 오늘 소식'(좌우로 밀어도 바뀜, lib/player/program.ts)으로 쪽을 고른다. 앵커 브리핑은 짝 플레이어(components/providers/AnchorProvider.tsx)와
 *   창 화면(./AnchorPanel.tsx). 막대는 지금 소리가 나는 쪽을, 아무것도 안 들으면 고른 쪽을 보여 준다. 고른 적 없으면 앵커 브리핑
 *   (2026-12-09부터 Free도: 앞부분을 듣고 오늘 소식으로 저절로 이어 간다. 그 전엔 Free 기본이 오늘 소식). 오늘 소식을 틀면 그 브리핑에서만 오늘 소식 쪽
 */
export function ListenWidget({ initialCollapsed, inApp = false }: { initialCollapsed: boolean; /** 앱(Capacitor)인지. 서버가 User-Agent로 정한다 */ inApp?: boolean }) {
  const p = usePlayer();
  const a = useAnchor();
  const { game, data, listened } = useToday();
  // 지금 고른 쪽(창의 탭). 고른 적 없으면 앵커 브리핑(Free는 앞부분을 듣고 오늘 소식으로 이어 간다, 2026-12-09 사용자 '1, 4')
  const briefing = briefingKey(data.date, data.slot);
  const program = useProgram("anchor", briefing);
  /** 탭을 좌우로 미는 손가락 */
  const tabSwipe = useRef<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  /** 창 아래쪽: 재생 목록 또는 대본(유튜브 뮤직 가사 보기처럼) */
  const [tab, setTab] = useState<"queue" | "script">("queue");
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  /** 밀어서 접거나 폈으면 바뀐 쪽이 오른쪽에서 미끄러져 들어온다(톡 튀어나오거나 떠오르지 않게). 누르거나 ✕로 바꾸면 예전처럼 */
  const [slideIn, setSlideIn] = useState(false);
  const floating = useDock();
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const foldRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  /** 좌우로 미는 중인 손가락(막대 접기·망고 펴기)과 민 직후 눌림을 삼킬지 */
  const swipe = useRef<{ x: number; y: number; dx: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  // 로그인한 화면 어디서나 뜬다((app) 레이아웃). 전체 화면 듣기(/listen)에서는 숨긴다.
  // 글 화면은 아래 '이 글 듣기' 막대 바로 위로. 막대 높이는 상태(오류·준비 중)와 안전 영역에 따라 달라서 막대가 남긴 값(--listen-bar-h)을 쓴다
  const pathname = usePathname();
  const onArticle = pathname.startsWith("/article");
  const dock = onArticle
    ? "bottom-[calc(var(--listen-bar-h,104px)+12px)]"
    : "bottom-[calc(max(var(--tabbar-h),env(safe-area-inset-bottom)+4px)+12px)] lg:bottom-6";

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      launcherRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const playing = p.status === "playing";
  // 오늘 소식을 틀었으면(소식을 눌러 듣기 등) 이 브리핑에서는 오늘 소식 쪽: 멈춘 뒤 막대가 앵커로 돌아가 다시 누르면 앵커가 나오지 않게
  useEffect(() => {
    if (playing && !p.playlist) setProgram("today", { briefing });
  }, [playing, p.playlist, briefing]);
  const anchorBusy = a.status === "playing" || a.status === "loading";
  /** 막대가 보여 줄 쪽: 소리가 나는 쪽, 아무것도 안 들으면 창에서 고른 쪽 */
  const barProgram: Program = anchorBusy ? "anchor" : playing ? "today" : program;
  const anyPlaying = playing || a.status === "playing";
  // 글 화면에서는 띄우지 않는다(2026-11-11 사용자: 브리핑을 듣다 글을 열면 물어보기와 플레이어 버튼 둘이 떠서 플레이어는 가린다).
  // 글 화면에서는 아래 '이 글 듣기' 막대로 듣고 멈춘다. 브리핑은 그대로 이어서 들린다
  const hidden = pathname.startsWith("/listen") || (!game.total && !p.playlist) || onArticle;
  useEffect(() => {
    setPlayerDocked(!hidden);
  }, [hidden]);
  useEffect(() => () => setPlayerDocked(false), []);
  useEffect(() => {
    if (!open) releaseDock("player");
  }, [open]);

  // 오늘 카드의 '전체 듣기': 접어 두었어도 펴고, 창을 재생 목록 탭으로 연다
  const lastRequest = useRef(floating.playerRequest);
  useEffect(() => {
    if (floating.playerRequest === lastRequest.current) return;
    lastRequest.current = floating.playerRequest;
    document.cookie = `${LISTEN_COLLAPSED_COOKIE}=; max-age=0; path=/; samesite=lax`;
    claimDock("player");
    setCollapsed(false);
    setTab("queue");
    setOpen(true);
  }, [floating.playerRequest]);

  // 가입하고 첫 브리핑이 막 만들어졌으면(소식이 들어와 플레이어가 뜨는 때) 재생 목록으로 편다(lib/float-dock.ts).
  // 처음 온 회원의 기능 안내(components/today/FeatureTour.tsx)를 아직 안 봤으면 안내가 끝난 뒤에 편다
  // (2026-12-08 갤럭시 사용자 캡처: 스스로 펴진 창 위에 안내 2단계가 짚을 곳 없이 떴다)
  const tourSeen = useTourSeen();
  const tourAhead = !!data.signupGift && !tourSeen;
  const openAfterTour = useRef(false);
  useEffect(() => {
    if (!hidden && takePlayerOpenWhenReady()) openAfterTour.current = true;
    if (!openAfterTour.current || tourAhead) return;
    openAfterTour.current = false;
    requestPlayerOpen();
  }, [hidden, tourAhead]);

  // 앱을 열었을 때 막대가 '출근길 브리핑, 앵커가 읽어 드릴까요?'로 묻는다(2026-12-12 시안 C안, ./ListenOffer.tsx).
  // 알림을 눌러 들어온 브리핑(막대를 펼치라는 신호가 온 브리핑)은 묻지 않는다(앵커 쪽이 이미 펼쳐진다)
  const [pushedFor, setPushedFor] = useState<string | null>(null);
  if (floating.expand && pushedFor !== briefing) setPushedFor(briefing);
  const offer = useListenOffer({ docked: !hidden, tourAhead, fromPush: pushedFor === briefing, pickedToday: program === "today" });
  const offerCard = offer.kind ? <ListenOfferCard offer={offer} /> : null;

  // 출퇴근 알림을 눌러 들어오면 접어 둔 플레이어를 막대로 펼친다(2026-11-26 사용자: 플레이어 모양을 펼쳐 주고 사용자가 재생시키게, lib/float-dock.ts).
  // 창은 열지 않고 재생도 하지 않는다. 접어 둔 설정(쿠키)은 그대로라 알림 없이 다시 열면 전처럼 접혀 있다
  if (floating.expand && collapsed) setCollapsed(false);
  useEffect(() => {
    if (floating.expand) clearPlayerExpand();
  }, [floating.expand]);

  // 숨었거나 접혀 있는 동안, 맹고 AI 창을 편 동안은 창을 닫아 둔다(다시 나타나거나 펴질 때 창이 갑자기 열리지 않게)
  if (open && (hidden || collapsed || floating.open === "ask")) setOpen(false);
  if (hidden) return null;

  // 이름은 늘 "플레이어". 무엇을 듣는지(플레이리스트·오늘 소식)는 소제목에 쓴다
  const heading = "플레이어";
  // 오늘 소식은 지금 브리핑 이름으로(2026-11-10 하루 두 번: 출근길·퇴근길)
  const source = p.playlist ? "플레이리스트" : `${slotName(data.slot, data.date)} 브리핑`;
  const total = p.playlist ? p.chapters.length || p.playlist.length : game.total;
  const doneText = p.playlist ? "플레이리스트를 다 들었어요" : `${source}을 다 들었어요`;

  // 접기·펴기. 쿠키는 서버 레이아웃이 읽어 첫 화면부터 맞게 그린다.
  // 키보드로 눌렀으면(click detail 0) 포커스를 바뀐 자리의 버튼으로 옮긴다. 터치·마우스는 옮기지 않는다(포커스 테두리가 남지 않게)
  const fold = (v: boolean, e?: { detail: number }, slide = false) => {
    document.cookie = `${LISTEN_COLLAPSED_COOKIE}=${v ? "1; max-age=31536000" : "; max-age=0"}; path=/; samesite=lax`;
    flushSync(() => {
      setOpen(false);
      setCollapsed(v);
      setSlideIn(slide);
    });
    if (e?.detail === 0) (v ? bubbleRef.current : (launcherRef.current ?? foldRef.current))?.focus();
  };
  // 막대를 오른쪽으로 밀면 접고, 접힌 망고를 왼쪽으로 밀면 편다(2026-12-04 사용자 '펼쳐져 있을 때 좌우로 밀어 열고 닫을 수 있게, 지금은 ✕를 눌러야 접혀').
  // 막대·망고 모두 손가락을 따라 밀리고, 넉넉히 밀면 그쪽으로 미끄러져 빠진 뒤 바뀐 쪽이 오른쪽에서 미끄러져 들어온다(같은 날 '너무 확 확 바뀌어, 슬라이드처럼').
  // 덜 밀면 제자리로 미끄러져 돌아온다. 민 뒤에는 그 손짓의 누름(재생·창 열기)을 삼킨다
  const startSwipe = (e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    swipe.current = t && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, dx: 0, moved: false } : null;
  };
  /** collapse: 막대를 접는 손짓(오른쪽으로 따라감), 아니면 망고를 펴는 손짓(왼쪽으로 따라감). 반대쪽은 4분의 1만 끌린다 */
  const moveSwipe = (e: React.TouchEvent<HTMLElement>, collapse: boolean) => {
    const s = swipe.current;
    const t = e.touches[0];
    if (!s || !t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!s.moved && Math.abs(dx) < 8) return;
    if (!s.moved && Math.abs(dy) > Math.abs(dx)) {
      swipe.current = null;
      return;
    }
    s.moved = true;
    s.dx = dx;
    const el = e.currentTarget;
    const toward = collapse ? Math.max(0, dx) : Math.max(0, -dx);
    const shift = collapse ? (dx > 0 ? dx : dx / 4) : dx < 0 ? dx : dx / 4;
    el.style.transition = "none";
    el.style.transform = `translateX(${shift}px)`;
    el.style.opacity = String(Math.max(0.35, 1 - toward / (collapse ? 260 : 160)));
  };
  /** collapse: 막대를 접는 손짓(오른쪽으로 70px 넘게), 아니면 망고를 펴는 손짓(왼쪽으로 40px 넘게) */
  const endSwipe = (e: React.TouchEvent<HTMLElement>, collapse: boolean) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.moved) return;
    swallowClick.current = true;
    window.setTimeout(() => (swallowClick.current = false), 350);
    const el = e.currentTarget;
    const done = collapse ? s.dx > 70 : s.dx < -40;
    el.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out";
    if (!done) {
      el.style.transform = "";
      el.style.opacity = "";
      return;
    }
    // 민 쪽으로 미끄러져 빠진 뒤 바꾼다. 바뀐 쪽은 오른쪽에서 미끄러져 들어온다(slide-in-r)
    el.style.transform = collapse ? "translateX(calc(100% + 24px))" : "translateX(-56px)";
    el.style.opacity = "0";
    window.setTimeout(() => fold(collapse, undefined, true), 200);
  };
  /** 민 직후의 누름(재생·창 열기·펴기)은 삼킨다 */
  const eatClick = (e: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  if (collapsed) {
    // 묻는 동안은 접어 둔 망고 자리에서 커진다(답하면 다시 망고로, 들으면 막대로 펼쳐진다)
    if (offerCard) return <div className={`pointer-events-none fixed right-3 z-40 lg:right-6 ${dock}`}>{offerCard}</div>;
    return (
      <div className={`pointer-events-none fixed right-3 z-40 lg:right-6 ${dock}`}>
        <button
          ref={bubbleRef}
          type="button"
          data-tour="player"
          data-no-swipe
          onTouchStart={startSwipe}
          onTouchMove={(e) => moveSwipe(e, false)}
          onTouchEnd={(e) => endSwipe(e, false)}
          onClickCapture={eatClick}
          onClick={(e) => fold(false, e)}
          aria-label={`플레이어 펼치기${anyPlaying ? ", 듣는 중" : ""}`}
          className={`${slideIn ? "slide-in-r" : "pop"} tile pointer-events-auto relative flex touch-pan-y rounded-full p-1.5 shadow-[0_8px_24px_rgb(31_35_64/0.16)] hover:bg-snow`}
        >
          {/* 맹고 캐릭터가 있던 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘) */}
          <MyMangoIcon round className="size-12" />
          {/* 접혀도 듣기 버튼으로 보이게 오른쪽 아래 재생·일시정지 표시(2026-12-04 점검: 접히면 앱 아이콘 동그라미뿐이라 듣기 입구로 안 보였다). 시간 표시는 하지 않는다 */}
          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex size-[22px] items-center justify-center rounded-full bg-ink text-paper ring-2 ring-paper">
            {anyPlaying ? <IconPause className="size-3" /> : <IconPlay className="ml-px size-3" />}
          </span>
        </button>
      </div>
    );
  }

  const foldButton = (
    <button
      ref={foldRef}
      type="button"
      onClick={(e) => fold(true, e)}
      aria-label="플레이어 접기"
      className="flex size-11 shrink-0 items-center justify-center rounded-full text-sub hover:bg-snow hover:text-ink"
    >
      {/* 접는 쪽(오른쪽)을 가리키는 꺾쇠. ×는 '닫기·끄기'로 읽혔다(2026-12-04 점검) */}
      <IconChevronRight className="size-5 [stroke-width:2.4]" />
    </button>
  );

  const ch = p.chapters[p.cur];
  // 재생을 누르면 먼저 나올 소식(듣던 자리 이어 듣기·읽은 소식 건너뛰기 반영)
  const first = p.chapters[p.firstIndex];
  // 개수·시간은 재생 목록(챕터)에 든 소식으로 센다. 시간은 만든 음성이면 실제 길이, 아니면 대본 길이 어림값. 건너뛸 소식은 뺀다
  const count = p.ready ? p.progress.count : total;
  // 듣기 시간 표시는 빼고 개수만(사용자 2026-11-25 'n분 듣기처럼 시간 보여 주지 말고 재생 버튼만')
  const minutes = "";
  const voiceName = p.voice === "f" ? "여성" : "남성";
  const sub = p.error
      ? p.error
      : p.limitReached
        ? "무료 브리핑은 하루 한 번이에요"
      : p.preparing
        ? <WaitShort since={p.waitSince} />
        : ch
      ? (playing ? "듣는 중" : "멈춤")
      : p.status === "done"
        ? doneText
        : `소식 ${count}개${minutes && `, ${minutes}`}`;
  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };
  // 재생 버튼은 막지 않는다: 에피소드 정보를 받기 전이면 받는 대로 시작하고(그동안 도는 고리), 못 받았으면 다시 받아 시작한다
  const playLabel = playing ? "일시정지" : p.error && !p.ready ? "다시 시도" : "재생";
  const playIcon = (size: string) => (p.starting ? <Spinner className={size} /> : playing ? <IconPause className={size} /> : <IconPlay className={size} />);

  // 앱의 꽉 찬 시트에서는 버튼을 조금 키운다(듣기 화면과 같은 크기)
  const big = inApp;
  const summary = `${p.playlist ? "플레이리스트" : "소식"} ${count}개${minutes && `, ${voiceName} 목소리로 ${minutes}`}`;
  // 재생 속도. 듣기 화면·글 듣기 막대와 같은 값(누를 때마다 lib/player/rate.ts 순서로 돈다)
  const rateButton = (
    <button
      type="button"
      onClick={p.cycleRate}
      aria-label={`재생 속도 ${p.rate}배, 눌러서 바꾸기`}
      className="min-h-11 min-w-14 shrink-0 rounded-full bg-snow px-2 font-round text-[15px] font-black tabular-nums text-ink"
    >
      {p.rate.toFixed(1)}x
    </button>
  );

  // 오늘 소식을 다 들었으면 이번에 들은 소식 셋을 기사로(2026-12-12 듣기에서 기사로 가는 다리, ./JustHeard.tsx)
  const doneHeard = p.status === "done" && !p.playlist ? heardLinks(p.chapters, listened, data.items) : [];
  const justHeard = doneHeard.length > 0 && <JustHeard items={doneHeard} where="just_heard" className="border-t border-line px-5 pb-2 pt-3" />;

  const controls = (
    <div className={big ? "px-5 pb-5 pt-2" : "px-4 pb-4 pt-3"}>
      <p className={`line-clamp-2 font-bold leading-snug tracking-[-0.02em] ${big ? "min-h-[56px] text-[20px]" : "min-h-[44px] text-[15px]"}`}>
        {ch?.title ?? (p.status === "done" ? doneText : first?.title)}
      </p>
      <SeekBar
        valueMs={p.itemProgress.elapsedMs}
        totalMs={p.itemProgress.totalMs}
        onSeek={p.seekItem}
        disabled={!p.canSeek}
        label="재생 위치"
        className={big ? "mt-2 h-4" : "mt-0.5 h-3"}
      />
      {/* 기다리는 동안 무엇을·얼마나·어디까지(2026-11-27 사용자). 플레이어가 기다리기 시작한 때부터 센다 */}
      {p.preparing && <WaitProgress since={p.waitSince} onCancel={p.cancel} className="mt-2" />}
      {p.limitReached && <ListenLimit className="mt-2" />}
      {p.error && (
        <div className="mt-2 flex items-center gap-2">
          <p role="alert" className="min-w-0 flex-1 text-[13px] font-bold leading-relaxed text-cherry">
            {p.error}
          </p>
          <button type="button" onClick={p.retry} className="btn btn-ghost min-h-11 shrink-0 px-3 text-[14px]">
            다시 시도
          </button>
        </div>
      )}
      {/* 좁은 폰(360px 아래)에서도 한 줄에 동그랗게 들어가게 버튼과 간격을 조금 줄인다 */}
      <div className={`flex items-center justify-center gap-1 min-[360px]:gap-2 ${big ? "mt-4" : "mt-2"}`}>
        <button type="button" aria-label="이전 소식" onClick={p.prev} disabled={!p.canPrev} className="btn btn-ghost size-11 min-h-0 shrink-0 rounded-full p-0 min-[360px]:size-12">
          <IconPrev />
        </button>
        <SkipButton dir={-1} onClick={() => p.skipBy(-SKIP_MS)} disabled={!p.canSeek} className="size-11 min-[360px]:size-12" />
        <button
          type="button"
          aria-label={playLabel}
          aria-busy={p.starting || undefined}
          onClick={p.toggle}
          className={`btn btn-sky mx-1 min-h-0 shrink-0 rounded-full p-0 ${big ? "size-16 min-[360px]:size-20" : "size-14 min-[360px]:size-16"}`}
        >
          {playIcon(big ? (playing ? "size-8" : "size-9") : playing ? "size-6" : "size-7")}
        </button>
        <SkipButton dir={1} onClick={() => p.skipBy(SKIP_MS)} disabled={!p.canSeek} className="size-11 min-[360px]:size-12" />
        <button type="button" aria-label="다음 소식" onClick={p.next} disabled={!p.canNext || !p.ready} className="btn btn-ghost size-11 min-h-0 shrink-0 rounded-full p-0 min-[360px]:size-12">
          <IconNext />
        </button>
      </div>
    </div>
  );

  const tabs = (
    <div role="tablist" aria-label="플레이어 보기" className="flex gap-5 border-y border-line px-5">
      {(
        [
          ["queue", "재생 목록"],
          // 2026-12-06 사용자: 앵커 브리핑 탭과 같이 '원고'로(전엔 '대본')
          ["script", "원고"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`listen-tab-${id}`}
          aria-selected={tab === id}
          aria-controls="listen-tab-panel"
          onClick={() => {
            setTab(id);
            if (id === "script") track("script_tab_open", { mode: p.playlist ? "playlist" : "today" });
          }}
          className={`-mb-px border-b-2 py-2.5 text-[14px] font-bold ${tab === id ? "border-ink text-ink" : "border-transparent text-sub hover:text-sub"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  // 재생 목록·대본은 안에서 스크롤한다. data-no-sheet-drag: 앱의 꽉 찬 시트에서 목록을 내려도 시트가 내려오지 않게
  const tabPanel = (
    <div id="listen-tab-panel" role="tabpanel" aria-labelledby={`listen-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
      {tab === "script" ? (
        <Script />
      ) : (
        <div data-no-sheet-drag data-no-program-swipe className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
          <div className="px-1">
            <Switch label="다음 소식 자동 재생" checked={p.autoNext} onChange={p.setAutoNext} />
          </div>
          <Queue />
        </div>
      )}
    </div>
  );

  const footer = (
    <footer className={`border-t border-line px-4 text-center ${big ? "pb-[max(12px,env(safe-area-inset-bottom))] pt-3" : "py-3"}`}>
      {p.playlist ? (
        <button type="button" onClick={p.exitPlaylist} className="min-h-11 text-[14px] font-semibold text-ink underline underline-offset-4">
          {slotName(data.slot, data.date)} 브리핑으로 돌아가기
        </button>
      ) : (
        <Link href="/listen" className="text-[14px] font-semibold text-ink underline underline-offset-4">
          원고 보며 듣기
        </Link>
      )}
    </footer>
  );

  // 앵커 브리핑 쪽 막대 글자. 쉬는 중이면 '12월 5일 퇴근길'
  const [, mm, dd] = a.date.split("-").map(Number);
  const dayLabel = mm && dd ? `${mm}월 ${dd}일 ${a.slotLabel}` : `${a.slotLabel} 브리핑`;
  const anchorSub =
    a.status === "loading"
      ? "준비하고 있어요"
      : a.status === "playing"
        ? "듣는 중"
        : a.status === "paused"
          ? "멈춤"
          : a.status === "error"
            ? "음성을 열지 못했어요"
            : a.status === "done"
              ? a.preview
                ? "앞부분을 다 들었어요"
                : "다 들었어요"
              : dayLabel;
  const pick = (to: Program) => {
    // 탭을 바꾼 것만 센다(Free가 앵커 탭을 얼마나 열어 보는지, 2026-12-08)
    if (to !== program) track("player_tab", { kind: to });
    setProgram(to);
    if (to === "anchor") a.loadScript();
  };
  // 창 맨 위 탭: 앵커 브리핑 / 오늘 소식(플레이리스트를 듣는 중이면 플레이리스트). 좌우로 밀어도 바뀐다
  const programTabs = (
    <div role="tablist" aria-label="무엇을 들을지" className="flex gap-5 border-b border-line px-5">
      {(
        [
          ["anchor", "앵커 브리핑"],
          ["today", p.playlist ? "플레이리스트" : "오늘 소식"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={program === id}
          onClick={() => pick(id)}
          className={`-mb-px flex min-h-12 items-center gap-1.5 border-b-[2.5px] text-[16px] font-extrabold tracking-[-0.03em] ${program === id ? "border-ink text-ink" : "border-transparent text-faint hover:text-sub"}`}
        >
          {label}
          {id === "today" && count > 0 && <span className="text-[13.5px] font-bold tabular-nums">{count}</span>}
          {id === "anchor" && a.preview && <PremiumBadge />}
        </button>
      ))}
    </div>
  );
  // 탭을 좌우로 민다(사용자 '탭 화면은 좌우로 밀어 넘기기'). 재생 막대·재생 목록(끌어 놓기) 위에서는 밀지 않는다
  const startTabSwipe = (e: React.TouchEvent) => {
    const t = e.touches[0];
    const el = e.target as HTMLElement;
    tabSwipe.current = t && e.touches.length === 1 && !el.closest("[data-no-swipe],[data-no-program-swipe],[role=slider],input") ? { x: t.clientX, y: t.clientY } : null;
  };
  const endTabSwipe = (e: React.TouchEvent) => {
    const s0 = tabSwipe.current;
    tabSwipe.current = null;
    const t = e.changedTouches[0];
    if (!s0 || !t) return;
    const dx = t.clientX - s0.x;
    const dy = t.clientY - s0.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    // 왼쪽으로 밀면 오른쪽 탭(오늘 소식), 오른쪽으로 밀면 왼쪽 탭(앵커 브리핑)
    pick(dx < 0 ? "today" : "anchor");
  };
  const launcher = (
    <div
      data-tour="player"
      data-no-swipe
      onTouchStart={startSwipe}
      onTouchMove={(e) => moveSwipe(e, true)}
      onTouchEnd={(e) => endSwipe(e, true)}
      onClickCapture={eatClick}
      className={`${slideIn ? "slide-in-r" : "rise"} tile pointer-events-auto flex max-w-[calc(100vw-24px)] touch-pan-y items-center gap-1 rounded-full p-1.5 shadow-[0_8px_24px_rgb(31_35_64/0.16)]`}
    >
      <button
        ref={launcherRef}
        type="button"
        aria-expanded={open}
        aria-haspopup={inApp ? "dialog" : undefined}
        aria-controls={open && !inApp ? "listen-widget" : undefined}
        aria-label={`플레이어 창 ${open ? "닫기" : "열기"}`}
        onClick={() => {
          if (!open) claimDock("player");
          if (!open && program === "anchor") a.loadScript();
          setOpen(!open);
        }}
        className="flex min-w-0 items-center gap-2.5 rounded-full py-0.5 pl-0.5 pr-2 text-left hover:bg-snow"
      >
        {/* Premium 혜택 보기 마지막 '들어 보기'면 한 번 금빛 맹고로 바뀌는 움직임(PlayerMango) */}
        <PlayerMango round className="size-12 shrink-0" />
        {/* 글 자리는 늘 같은 폭(2026-11-27 사용자: 출퇴근 브리핑 막대가 짧다, 길게 펼쳐져야 한다). 쉬는 중의 '출근길 브리핑'처럼 짧은 글에도 막대가 줄지 않게 */}
        <span className="w-[170px] min-w-0">
          <span className="block truncate text-[15px] font-bold tracking-[-0.02em]">{barProgram === "anchor" ? "앵커 브리핑" : ch ? ch.title : source}</span>
          <span className={`block truncate text-[12px] font-medium ${(barProgram === "anchor" ? a.status === "error" : p.error) ? "text-cherry" : "text-sub"}`}>{barProgram === "anchor" ? anchorSub : sub}</span>
        </span>
      </button>
      {/* 음성을 만드는 동안 재생 버튼을 진행 고리로 두른다(막대만 보여도 어디까지 왔는지) */}
      <span className="relative shrink-0">
        {barProgram === "anchor" ? (
          <button
            type="button"
            onClick={a.toggle}
            aria-busy={a.status === "loading" || undefined}
            aria-label={anchorBusy ? "앵커 브리핑 일시정지" : "앵커 브리핑 재생"}
            className="btn btn-sky size-12 min-h-0 shrink-0 rounded-full p-0"
          >
            {a.status === "loading" ? <Spinner className="size-5" /> : anchorBusy ? <IconPause className="size-5" /> : <IconPlay className="size-6" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={p.toggle}
            aria-busy={p.starting || p.preparing || undefined}
            aria-label={playLabel === "재생" ? `${heading} 재생` : playLabel}
            className="btn btn-sky size-12 min-h-0 shrink-0 rounded-full p-0"
          >
            {playIcon(playing ? "size-5" : "size-6")}
          </button>
        )}
        {barProgram === "today" && p.preparing && <WaitRing since={p.waitSince} />}
      </span>
      {foldButton}
    </div>
  );

  // 앱: 화면을 꽉 채우는 시트. 끌어 내리기·✕·안드로이드 뒤로 가기로 닫히고, 다 내려간 뒤 onClose가 open을 끈다
  if (inApp) {
    return (
      <>
        <Sheet title={heading} full open={open} onClose={close}>
          <div className="flex min-h-0 flex-1 flex-col" onTouchStart={startTabSwipe} onTouchEnd={endTabSwipe}>
            {programTabs}
            {program === "anchor" ? (
              <AnchorPanel big />
            ) : (
              <>
                <div className="flex items-center gap-3 px-5 pb-1 pt-3">
                  <MyMangoIcon round className="size-12 shrink-0" />
                  <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-sub">{summary}</p>
                  {rateButton}
                </div>
                {controls}
                {justHeard}
                {tabs}
                {tabPanel}
                {footer}
              </>
            )}
          </div>
        </Sheet>
        <div className={`pointer-events-none fixed right-3 z-40 flex flex-col items-end gap-3 lg:right-6 ${dock}`}>{offerCard ?? launcher}</div>
      </>
    );
  }

  return (
    <div className={`pointer-events-none fixed right-3 z-40 flex flex-col items-end gap-3 lg:right-6 ${dock}`}>
      {open && (
        <div
          id="listen-widget"
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-labelledby="listen-widget-title"
          className="rise tile pointer-events-auto flex max-h-[min(660px,calc(100dvh-160px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden shadow-[0_16px_48px_rgb(31_35_64/0.2)] outline-none"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            {program === "anchor" ? <BarsMark className="size-10" /> : <MyMangoIcon round className="size-10 shrink-0" />}
            <div className="min-w-0 flex-1">
              <h2 id="listen-widget-title" className="text-[16px] font-bold">
                {heading}
              </h2>
              <p className="truncate text-[12px] font-bold text-sub">{program === "anchor" ? `${dayLabel} 앵커 브리핑` : summary}</p>
            </div>
            {program === "today" && rateButton}
            <button type="button" aria-label="플레이어 창 닫기" onClick={close} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-faint hover:bg-snow hover:text-sub">
              <IconChevronDown className="size-6" />
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col" onTouchStart={startTabSwipe} onTouchEnd={endTabSwipe}>
            {programTabs}
            {program === "anchor" ? (
              <AnchorPanel big={false} />
            ) : (
              <>
                {controls}
                {justHeard}
                {tabs}
                {tabPanel}
                {footer}
              </>
            )}
          </div>
        </div>
      )}
      {offerCard ?? launcher}
    </div>
  );
}
