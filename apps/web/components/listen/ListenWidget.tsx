"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { track } from "@/lib/analytics";
import { IconChevronDown, IconNext, IconPause, IconPlay, IconPrev } from "@/components/icons";
import { BrandMango } from "@/components/BrandMango";
import { PlayerMango } from "@/components/premium/PlayerMango";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { useTourSeen } from "@/components/today/FeatureTour";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Spinner } from "@/components/ui/Spinner";
import { Sheet } from "@/components/ui/Sheet";
import { askBoosterAgain } from "@/lib/booster-check";
import { claimDock, clearPlayerExpand, releaseDock, requestPlayerOpen, setPlayerDocked, takePlayerOpenWhenReady, useDock } from "@/lib/float-dock";
import { setPlayerFolded, showFolded, usePlayerFolded } from "@/lib/player/fold";
import { briefingKey, setProgram, useProgram, type Program } from "@/lib/player/program";
import { playerMorphPending, subscribeTour } from "@/lib/premium-tour";
import { slotName } from "@maengo/core/sections";
import { kstDate } from "@maengo/core/kst";
import { AnchorFace } from "./AnchorFace";
import { AnchorPanel, BarsMark } from "./AnchorPanel";
import { heardLinks, JustHeard } from "./JustHeard";
import { Queue, Switch } from "./controls";
import { ListenLimit } from "./ListenLimit";
import { ListenOfferCard, useListenOffer } from "./ListenOffer";
import { Script } from "./Script";
import { WaitProgress, WaitRing, WaitShort } from "./WaitProgress";
import { SeekBar, SKIP_MS, SkipButton } from "./SeekBar";

/**
 * 아래 메뉴 바로 위에 붙은 납작한 듣기 막대(2026-12-19 사용자 시안 A2 '막대가 유일한 입구' 고름: 듣기 입구가 넷이던 것을 이 막대 하나로).
 * 왼쪽부터 고른 목소리의 앵커 얼굴, '오늘 출근길 브리핑'과 작은 글씨 '앵커 브리핑', 오른쪽 망고 재생 버튼. 막대를 누르면 플레이어(듣기 창)가 펼쳐지고,
 * 재생·멈춤은 펼치지 않고 버튼에서 바로 할 수 있다. 플레이어는 (app) 레이아웃에 있어 화면을 옮겨도 이어진다. 내려가도 막대는 그대로 남는다.
 * 리포트(/report)에서는 내려 읽는 동안 막대를 접고 올리면 다시 편다(2026-12-19 시안 B2: 리포트 읽는 자리가 572px뿐이었다).
 * 넓은 화면(lg)은 아래 메뉴가 왼쪽에 있어 막대를 오른쪽 아래에 카드로 띄운다.
 * 플레이리스트를 듣는 동안은 "플레이리스트"로 바뀌고, 맨 아래 버튼으로 오늘 소식 듣기로 돌아온다.
 * 막대 오른쪽 끝 화살표로 접으면 오른쪽 아래 작은 앵커 얼굴만 남고, 누르면 다시 펴진다(2026-12-26 사용자 '오늘 오전 브리핑 이거 열고 닫기 가능하게 해줘. 거슬린다',
 * lib/player/fold.ts. 12-19에 접기를 없앴다가 되살렸다). 접어 둔 동안은 '앵커가 읽어 드릴까요?' 권유도 띄우지 않는다. 듣던 소리는 접어도 이어진다.
 * 글 화면에는 띄우지 않는다(2026-11-11, 예전엔 플레이어가 돌 때만 띄웠다). 그 자리는 물어보기 버튼(components/article/AskDock.tsx)이 쓴다
 * (2026-11-03 사용자 결정). 띄웠는지는 lib/float-dock.ts로 알려 맹고 AI 버튼이 그 위로 올라가게 하고, 두 창은 한 번에 하나만 편다.
 * 앱(inApp)에서는 창 대신 화면을 꽉 채우는 시트(components/ui/Sheet.tsx full)로 연다(2026-10-19 사용자 결정): 끌어 내리기·안드로이드 뒤로 가기로 닫힌다.
 * 오늘 카드의 '전체 듣기'를 누르면 재생 목록 탭으로 연다(2026-11-09 사용자 결정, lib/float-dock.ts requestPlayerOpen).
 * Free는 브리핑을 하루 한 번(그날 먼저 들은 하나) 끝까지 듣고, 그날 다른 브리핑은 Premium 안내(ListenLimit, 2026-12-05). 플레이리스트는 Premium만.
 * 들을 수 없는 소식 앞에서 멈추면 결제 안내(ListenLimit)
 * 2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로':
 *   창 맨 위 탭 '앵커 브리핑 / 오늘 소식'(좌우로 밀어도 바뀜, lib/player/program.ts)으로 쪽을 고른다. 앵커 브리핑은 짝 플레이어(components/providers/AnchorProvider.tsx)와
 *   창 화면(./AnchorPanel.tsx). 막대는 지금 소리가 나는 쪽을, 아무것도 안 들으면 고른 쪽을 보여 준다. 고른 적 없으면 앵커 브리핑
 *   (2026-12-09부터 Free도: 앞부분을 듣고 오늘 소식으로 저절로 이어 간다. 그 전엔 Free 기본이 오늘 소식). 오늘 소식을 틀면 그 브리핑에서만 오늘 소식 쪽
 */
export function ListenWidget({ inApp = false }: { /** 앱(Capacitor)인지. 서버가 User-Agent로 정한다 */ inApp?: boolean }) {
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
  const floating = useDock();
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  /** Premium 혜택 보기 마지막 '들어 보기'면 한 번 얼굴 자리에서 금빛 맹고로 바뀌는 움직임(PlayerMango)이 돈다 */
  const morph = useSyncExternalStore(subscribeTour, playerMorphPending, () => false);
  // 로그인한 화면 어디서나 뜬다((app) 레이아웃). 전체 화면 듣기(/listen)에서는 숨긴다
  const pathname = usePathname();
  const onArticle = pathname.startsWith("/article");
  // 리포트에서는 내려 읽는 동안 막대를 접고, 올리면 다시 편다(2026-12-19 사용자 시안 B2: 막대와 아래 메뉴를 빼면 리포트 읽는 자리가 572px에서 넓어진다).
  // 살짝 흔들린 것(8px 안)은 무시하고, 맨 위(80px 안)에서는 늘 보인다. 창을 열어 둔 동안은 접지 않는다. 리포트를 떠나면 펴진 채로
  const onReport = pathname.startsWith("/report");
  const [tuckedAt, setTuckedAt] = useState<string | null>(null);
  useEffect(() => {
    if (!onReport) return;
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setTuckedAt(y > last && y > 80 ? pathname : null);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      setTuckedAt(null);
    };
  }, [onReport, pathname]);
  const tucked = onReport && tuckedAt === pathname && !open;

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

  // 밖에서 창을 펴 달라고 하면(lib/float-dock.ts requestPlayerOpen) 재생 목록 탭으로 연다
  const lastRequest = useRef(floating.playerRequest);
  useEffect(() => {
    if (floating.playerRequest === lastRequest.current) return;
    lastRequest.current = floating.playerRequest;
    claimDock("player");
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
  // 막대를 접어 두었는지(이 기기에 남는다). 알림으로 들어온 브리핑에서 다시 접었으면 refoldedFor
  const foldedHere = usePlayerFolded();
  const [refoldedFor, setRefoldedFor] = useState<string | null>(null);
  const folded = showFolded({ folded: foldedHere, touring: tourAhead, fromPush: pushedFor === briefing, refolded: refoldedFor === briefing });
  const unfoldRef = useRef<HTMLButtonElement>(null);
  const fold = (v: boolean) => {
    setPlayerFolded(v);
    setRefoldedFor(v ? briefing : null);
    if (v) setOpen(false);
    track("player_tab", { kind: v ? "fold" : "unfold" });
    // 누른 버튼이 사라지니 초점은 바뀐 모양의 버튼으로
    requestAnimationFrame(() => (v ? unfoldRef : launcherRef).current?.focus({ preventScroll: true }));
  };
  const offer = useListenOffer({ docked: !hidden && !folded, tourAhead, fromPush: pushedFor === briefing, pickedToday: program === "today" });
  const offerCard = offer.kind ? <ListenOfferCard offer={offer} /> : null;

  // 출퇴근 알림을 눌러 들어오거나 앵커 브리핑을 틀었다는 신호(lib/float-dock.ts requestPlayerExpand)는 위에서 한 번 보고 바로 지운다.
  // 창은 열지 않고 재생도 하지 않는다(2026-11-26 사용자: 플레이어 모양을 펼쳐 주고 사용자가 재생시키게)
  useEffect(() => {
    if (floating.expand) clearPlayerExpand();
  }, [floating.expand]);

  // 숨었거나 맹고 AI 창을 편 동안은 창을 닫아 둔다(다시 나타날 때 창이 갑자기 열리지 않게)
  if (open && (hidden || floating.open === "ask")) setOpen(false);
  if (hidden) return null;

  // 이름은 늘 "플레이어". 무엇을 듣는지(플레이리스트·오늘 소식)는 소제목에 쓴다
  const heading = "플레이어";
  // 오늘 소식은 지금 브리핑 이름으로(2026-11-10 하루 두 번: 출근길·퇴근길)
  const source = p.playlist ? "플레이리스트" : `${slotName(data.slot, data.date)} 브리핑`;
  const total = p.playlist ? p.chapters.length || p.playlist.length : game.total;
  const doneText = p.playlist ? "플레이리스트를 다 들었어요" : `${source}을 다 들었어요`;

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
    // 퇴근길 미리 듣기가 끝난 창을 닫았다: 창에 가려 기다리던 핫부스터가 있으면 지금 묻는다(2026-12-26, 까닭 anchor)
    if (a.preview && a.status === "done") askBoosterAgain();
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

  // 앵커 브리핑 쪽 막대 글자(2026-12-19 시안 A2): 큰 글씨는 '오늘 출근길 브리핑'(주말엔 오전·오후, 오늘 것이 아니면 '12월 5일 퇴근길 브리핑'),
  // 작은 글씨는 쉬는 중이면 '앵커 브리핑', 소리가 나거나 멈추면 그 상태
  const [, mm, dd] = a.date.split("-").map(Number);
  const dayLabel = mm && dd ? `${mm}월 ${dd}일 ${a.slotLabel}` : `${a.slotLabel} 브리핑`;
  const anchorTitle = a.date === kstDate() ? `오늘 ${a.slotLabel} 브리핑` : `${dayLabel} 브리핑`;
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
              : "앵커 브리핑";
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
  // 막대 재생 버튼(망고 동그라미, 2026-12-19 시안 A2). 시간은 적지 않는다
  const playCls = "flex size-14 items-center justify-center rounded-full bg-mango text-[#1F2340] active:scale-95 motion-reduce:active:scale-100";
  // 아래 메뉴 바로 위에 붙은 납작한 막대(좁은 화면). 흰 바탕 + 윗선, 왼쪽 앵커 얼굴·가운데 글·오른쪽 망고 재생 버튼.
  // 높이는 80px + 윗선 1px(아래 창·본문 아래 여백이 이만큼을 센다. 넓은 화면은 72px 카드). 아래 메뉴가 없는 화면(/premium)은 안전 영역만큼 띄운다.
  // 아래 메뉴(z-30) 뒤로 미끄러져 접히게 z-29. 넓은 화면(lg)은 오른쪽 아래에 떠 있는 카드
  const bar = (
    <div
      data-tour="player"
      inert={tucked || undefined}
      className={`fixed inset-x-0 bottom-[var(--tabbar-h)] z-[29] border-t border-line bg-paper pb-[max(0px,calc(env(safe-area-inset-bottom)-var(--tabbar-h)))] transition-[translate,opacity] duration-200 ease-out motion-reduce:transition-none lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[400px] lg:rounded-[20px] lg:border lg:pb-0 lg:shadow-[0_8px_24px_rgb(31_35_64/0.16)] ${tucked ? "pointer-events-none translate-y-full opacity-0 lg:translate-y-[calc(100%+24px)]" : ""}`}
    >
      <div className="mx-auto flex h-20 max-w-[640px] items-center gap-3 pl-4 pr-1.5 lg:h-[72px] lg:max-w-none">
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
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
        >
          {/* 고른 목소리의 앵커 얼굴(듣는 동안 살짝 들썩인다). Premium 혜택 보기 마지막 '들어 보기'면 한 번 금빛 맹고로 바뀌는 움직임(PlayerMango) */}
          {morph ? <PlayerMango round className="size-14 shrink-0" /> : <AnchorFace voice={p.voice} sizes="112px" className={`size-14 ${anyPlaying ? "bob" : ""}`} />}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[17px] font-extrabold tracking-[-0.035em]">{barProgram === "anchor" ? anchorTitle : ch ? ch.title : source}</span>
            <span className={`truncate text-[13px] font-semibold ${(barProgram === "anchor" ? a.status === "error" : p.error) ? "text-cherry" : "text-sub"}`}>{barProgram === "anchor" ? anchorSub : sub}</span>
          </span>
        </button>
        {/* 이 막대가 듣기의 유일한 입구라 기능 안내(components/today/FeatureTour.tsx)가 이 재생 버튼을 짚는다. 음성을 만드는 동안은 진행 고리로 두른다(막대만 보여도 어디까지 왔는지) */}
        <span data-tour="anchor" className="relative shrink-0">
          {barProgram === "anchor" ? (
            <button
              type="button"
              // 쉬는 중에 누르면 앵커 쪽으로 바꿔 틀고(GA4 listen_start where: bar), 듣는 중에 누르면 멈춘다
              onClick={() => (anchorBusy ? a.pause() : a.start("bar"))}
              aria-busy={a.status === "loading" || undefined}
              aria-label={anchorBusy ? "앵커 브리핑 일시정지" : "앵커 브리핑 재생"}
              className={playCls}
            >
              {a.status === "loading" ? <Spinner className="size-6" /> : anchorBusy ? <IconPause className="size-[22px]" /> : <IconPlay className="size-[22px]" />}
            </button>
          ) : (
            <button type="button" onClick={p.toggle} aria-busy={p.starting || p.preparing || undefined} aria-label={playLabel === "재생" ? `${heading} 재생` : playLabel} className={playCls}>
              {playIcon("size-[22px]")}
            </button>
          )}
          {barProgram === "today" && p.preparing && <WaitRing since={p.waitSince} className="size-16" />}
        </span>
        <button type="button" aria-label="플레이어 접기" onClick={() => fold(true)} className="-ml-1.5 flex h-14 w-11 shrink-0 items-center justify-center text-faint hover:text-sub">
          <IconChevronDown className="size-6" />
        </button>
      </div>
    </div>
  );
  // 접은 모양: 오른쪽 아래 작은 앵커 얼굴. 소리가 나는 동안은 망고 테두리로 알린다
  const foldedFace = (
    <button
      ref={unfoldRef}
      type="button"
      aria-label={`플레이어 펼치기${anyPlaying ? ", 듣는 중" : ""}`}
      onClick={() => fold(false)}
      className={`fixed bottom-[calc(max(var(--tabbar-h),env(safe-area-inset-bottom))+12px)] right-3 z-[29] flex rounded-full shadow-[0_6px_18px_rgb(31_35_64/0.24)] active:scale-95 motion-reduce:active:scale-100 lg:bottom-6 lg:right-6 ${anyPlaying ? "outline-[3px] outline-mango outline-solid" : ""}`}
    >
      <AnchorFace voice={p.voice} sizes="96px" className="size-12" />
    </button>
  );
  // 앱을 열 때 듣기 권유 카드는 막대 자리에서 막대 대신 뜬다(2026-12-12 시안 C안)
  const slot = offerCard ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(max(var(--tabbar-h),env(safe-area-inset-bottom))+12px)] z-40 flex justify-center px-3 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:justify-end lg:px-0">
      {offerCard}
    </div>
  ) : folded && !open ? (
    foldedFace
  ) : (
    bar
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
                  <BrandMango round className="size-12 shrink-0" />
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
        {slot}
      </>
    );
  }

  // 웹: 막대 바로 위(막대 81px + 12px)에 창이 펼쳐진다
  return (
    <>
      {open && (
        <div className="pointer-events-none fixed bottom-[calc(max(var(--tabbar-h),env(safe-area-inset-bottom))+93px)] right-3 z-40 lg:bottom-[110px] lg:right-6">
          <div
            id="listen-widget"
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-labelledby="listen-widget-title"
            className="rise tile pointer-events-auto flex max-h-[min(660px,calc(100dvh-190px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] w-[min(380px,calc(100vw-24px))] flex-col overflow-hidden shadow-[0_16px_48px_rgb(31_35_64/0.2)] outline-none"
          >
            <header className="flex items-center gap-3 border-b border-line px-4 py-3">
              {program === "anchor" ? <BarsMark className="size-10" /> : <BrandMango round className="size-10 shrink-0" />}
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
        </div>
      )}
      {slot}
    </>
  );
}
