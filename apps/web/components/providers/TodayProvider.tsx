"use client";

import { track } from "@/lib/analytics";
import { kstDate, lastBriefingOpenMs, nextBriefingOpenMs } from "@maengo/core/kst";
import type { FeedbackKind } from "@maengo/core/types";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ScoreRiseHost } from "@/components/abilities/ScoreRise";
import { StampToast, type Stamp } from "@/components/abilities/StampToast";
import { showGains, type GainShow } from "@/lib/gains";
import { useProfile } from "@/components/providers/ProfileProvider";
import { withBase } from "@/lib/base-path";
import { useTourPhase } from "@/lib/feature-tour-state";
import { briefingFreeFor, groupOf } from "@/lib/listen-free";
import type { TodayData } from "@/lib/types";

interface Game {
  /** 읽었거나 들은 항목 수 */
  done: number;
  total: number;
  /** 오늘 소식을 전부 봤는지 */
  allDone: boolean;
}

interface TodayApi {
  data: TodayData;
  read: ReadonlySet<number>;
  listened: ReadonlySet<number>;
  feedback: Readonly<Record<number, FeedbackKind>>;
  /** 읽었거나 들은 항목 */
  consumed: (clusterId: number) => boolean;
  game: Game;
  markRead: (clusterId: number) => void;
  /** 글을 끝까지 내렸다: 독해력(소식마다 한 번) */
  markReadEnd: (clusterId: number) => void;
  markListened: (clusterId: number) => void;
  setFeedback: (clusterId: number, kind: FeedbackKind | null) => void;
  /** 북마크했는지(서버 값에 이 화면에서 바꾼 것을 덮는다) */
  isBookmarked: (clusterId: number) => boolean;
  /** 북마크 켜고 끄기. 버튼은 바로 바뀌고, 저장하지 못하면 되돌리고 false */
  setBookmark: (clusterId: number, on: boolean) => Promise<boolean>;
  /**
   * '이 글 듣기'를 쓸 수 있는지: 'plan'(Premium), 'free'(오늘 무료 브리핑이거나 Free의 오늘 듣기 몫), null(잠금).
   * 서버(lib/server/listen-access.ts)와 같은 규칙: 그날 먼저 듣기 시작한 브리핑 하나의 소식은 늘 되고(2026-12-05 하루 한 번), 전에 들은 소식도 늘 되고,
   * 그 밖에 처음 듣는 소식은 오늘 하루 몫(무료 브리핑 소식은 세지 않음)이 남았을 때
   */
  listenAccess: (clusterId: number) => "plan" | "free" | null;
  /** 이 소식을 브리핑으로(플레이어로 이어서) 들을 수 있는지: Premium이거나, Free의 오늘 무료 브리핑(아직 안 골랐으면 오늘 브리핑 어느 것이든) */
  briefingFree: (clusterId: number) => boolean;
}

const TodayContext = createContext<TodayApi | null>(null);

function post(url: string, body: unknown) {
  // 페이지를 떠나는 순간(원문 보기)에도 기록이 남도록 keepalive
  fetch(withBase(url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}

/** 브리핑이 열린 뒤 화면을 새로 받기까지 기다리는 시간 */
const OPEN_SETTLE_MS = 20_000;

/** 오늘 피드와 읽음·들음·의견 상태. (app) 레이아웃에 있어 화면을 옮겨도 유지된다. */
/** 별점 부탁 기준(서로 다른 날 2번 이상 브리핑·소식을 듣거나 읽은 사람)에 오늘을 센다(lib/native/review.ts, 2026-12-12) */
const countReviewDay = () => void import("@/lib/native/review").then((m) => m.countReviewDay());

export function TodayProvider({ initial, children }: { initial: TodayData; children: React.ReactNode }) {
  const [read, setRead] = useState(() => new Set(initial.read));
  const profile = useProfile();
  const [listened, setListened] = useState(() => new Set(initial.listened));
  const [listenedToday, setListenedToday] = useState(() => new Set(initial.listenedToday));
  // Free의 하루 한 번 브리핑(lib/listen-free.ts): 서버가 아는 오늘 무료 브리핑, 없으면 이 화면에서 처음 듣기 시작한 브리핑.
  // 키에 날짜가 있어 날이 바뀌어 오늘 브리핑 목록에 없으면 버린다
  const [claimed, setClaimed] = useState<string | null>(null);
  const groups = initial.briefingGroups;
  const rawFree = initial.freeBriefing ?? claimed;
  const freeKey = rawFree && groups.some((g) => g.key === rawFree) ? rawFree : null;
  const groupsRef = useRef(groups);
  const freeRef = useRef(freeKey);
  useEffect(() => {
    groupsRef.current = groups;
    freeRef.current = freeKey;
  }, [groups, freeKey]);
  // markListened가 '처음 듣는 소식'인지 볼 때 쓴다(다시 듣는 건 오늘 몫에 세지 않는다)
  const listenedRef = useRef(listened);
  useEffect(() => {
    listenedRef.current = listened;
  }, [listened]);
  const [feedback, setFeedbackState] = useState(initial.feedback);
  // 북마크는 서버 값(initial.bookmarks)에 이 화면에서 바꾼 것만 덮어 둔다. 피드가 바뀌어 서버 값이 새로 와도 방금 바꾼 게 이긴다
  const [bookmarkEdits, setBookmarkEdits] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const savedBookmarks = useMemo(() => new Set(initial.bookmarks), [initial.bookmarks]);
  // 같은 소식을 빨리 여러 번 누르면 저장 요청을 차례로 보낸다(나중에 누른 값이 마지막에 저장되게)
  const bookmarkQueue = useRef(new Map<number, Promise<boolean>>());
  const bookmarkSeq = useRef(new Map<number, number>());
  // 피드가 바뀌면(하나 더 받기·날짜가 바뀜) 서버 값과 합친다. key로 새로 만들면 안쪽 플레이어(<audio>)까지 새로 만들어져 재생이 끊긴다
  const [signature, setSignature] = useState(initial.signature);
  if (signature !== initial.signature) {
    setSignature(initial.signature);
    setRead((prev) => new Set([...prev, ...initial.read]));
    setListened((prev) => new Set([...prev, ...initial.listened]));
    setListenedToday((prev) => new Set([...prev, ...initial.listenedToday]));
    setFeedbackState((prev) => ({ ...initial.feedback, ...prev }));
  }

  // 오늘 피드는 이 레이아웃이 들고 있어 화면을 옮겨도 다시 읽지 않는다. 앱·탭을 뒤에 둔 사이 날짜가 바뀌었거나 오늘 소식이 아직 없었으면
  // (그사이 알림 시각에 왔을 수 있다) 다시 앞으로 올 때 새로 받는다(2026-10-28 새벽에 열어 둔 빈 오늘이 아침에도 그대로 남았다).
  // 오늘 브리핑 전이라 지난 브리핑을 보여 주는 중이면(carried, 날짜가 지난날) 늘 새로 받는다
  const router = useRouter();
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && (initial.date !== kstDate() || initial.items.length === 0 || initial.carried)) router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [initial, router]);

  // 브리핑이 열리는 때(7:10·17:10)를 넘으면 화면을 새로 받는다(2026-12-09 사용자 '5분으로해' → '보관함도').
  // 다녀온 화면을 5분 기억하고(next.config.ts staleTimes) 아래 메뉴가 리포트·보관함을 미리 받아 두므로(BottomNav), 그 순간 앞에 받은 것이
  // 남아 출근길이 퇴근길 자리에 몇 분 보일 수 있었다. router.refresh()는 지금 화면을 새로 받고 받아 둔 다른 화면(보관함·리포트)도 비운다.
  // 앱이 뒤에 있었으면 다시 앞으로 올 때 넘었는지 본다. 열린 직후 바로 받지 않고 조금 기다린다(배송이 그 시각에 맞춰 끝난다)
  useEffect(() => {
    const seen = lastBriefingOpenMs();
    let fired = false;
    const check = (shown: boolean) => {
      if (fired || document.visibilityState !== "visible" || lastBriefingOpenMs() === seen) return;
      // 앞으로 올 때 위 onShow가 이미 새로 받는 경우(날이 바뀜·빈 오늘·지난 브리핑)는 두 번 받지 않는다
      if (shown && (initial.date !== kstDate() || initial.items.length === 0 || initial.carried)) return;
      fired = true;
      router.refresh();
    };
    const onShow = () => check(true);
    const timer = setTimeout(() => check(false), Math.max(0, nextBriefingOpenMs() - Date.now()) + OPEN_SETTLE_MS);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [initial, router]);

  const markRead = useCallback((id: number) => {
    setRead((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    countReviewDay();
    // 열면 읽음으로만 친다. 독해력은 끝까지 내렸을 때(markReadEnd, 2026-12-03 사용자 '클릭하자마자 나오는 게 아니라 스크롤 끝까지')
    fetch(withBase("/api/reads"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clusterId: id, read: true }), keepalive: true }).catch(() => {});
  }, []);
  // 이번 실행에서 이미 끝까지 내린 소식(서버도 한 번만 세지만 다시 묻지 않게)
  const readEnds = useRef(new Set<number>());
  const markReadEnd = useCallback((id: number) => {
    if (readEnds.current.has(id)) return;
    readEnds.current.add(id);
    fetch(withBase("/api/reads"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clusterId: id, readEnd: true }), keepalive: true })
      .then((r) => (r.ok ? (r.json() as Promise<{ gains?: GainShow["gains"] }>) : null))
      .then((j) => showGains(j?.gains))
      .catch(() => {});
  }, []);

  // 그날 처음 들은 소식이고 오늘 도장이 없으면 서버가 출석 도장을 돌려준다(2026-12-02 경제 능력치, 2026-12-12부터 하루 한 번, components/abilities/StampToast.tsx)
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const pendingStamp = useRef<Stamp | null>(null);
  // 처음 온 회원(가입 7일 안)이 기능 안내를 아직 안 봤으면 도장은 받아 두고 안내가 끝난 뒤에 보인다(2026-12-19 온보딩 점검 4번 '첫 3초 비우기':
  // 첫 화면에 도장·'지구력 +2'·'라이트 맹고' 줄이 리포트 알림·분석 칸과 같이 떠 눈 둘 곳이 다섯이었고, 낱말을 설명하는 카드 6보다 먼저 나왔다).
  // 서버에는 바로 찍는다(출석은 그날로 남는다). 소식이 없으면 안내가 시작하지 않으니 기다리지 않는다
  const tourAhead = useTourPhase() === "ahead" && !!initial.signupGift && initial.items.length > 0;
  const holdStamp = useRef(tourAhead);
  const tourStamp = useRef<Stamp | null>(null);
  useEffect(() => {
    holdStamp.current = tourAhead;
    if (tourAhead || !tourStamp.current) return;
    setStamp(tourStamp.current);
    tourStamp.current = null;
  }, [tourAhead]);
  // 앱을 열면(다시 앞으로 오면) 그날 출석 도장(2026-12-05 사용자 '앱에 로그인돼 있을 때도 도장이 안 찍혀, 토요일하고 일요일도').
  // 하루 한 번만 부른다(2026-12-12 '출석 도장은 하루 1회', 이 기기 기억, 서버도 하루 한 번만 찍는다). 요일은 가리지 않는다
  useEffect(() => {
    const tryStamp = () => {
      if (document.visibilityState !== "visible") return;
      const key = `maengo_stamp_${kstDate()}`;
      try {
        if (localStorage.getItem(key)) return;
      } catch {}
      fetch(withBase("/api/abilities/stamp"), { method: "POST" })
        .then((r) => (r.ok ? (r.json() as Promise<{ stamp: Stamp | null }>) : null))
        .then((j) => {
          if (!j) return;
          try {
            localStorage.setItem(key, "1");
          } catch {}
          if (!j.stamp) return;
          if (holdStamp.current) tourStamp.current = j.stamp;
          else setStamp(j.stamp);
        })
        .catch(() => {});
    };
    tryStamp();
    document.addEventListener("visibilitychange", tryStamp);
    return () => document.removeEventListener("visibilitychange", tryStamp);
  }, []);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible" || !pendingStamp.current) return;
      setStamp(pendingStamp.current);
      pendingStamp.current = null;
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  const markListened = useCallback((id: number) => {
    // 오늘 브리핑 소식을 처음 들으면 그 브리핑이 오늘 무료 브리핑이 된다(Free 하루 한 번). 무료 브리핑 소식은 하루 몫('이 글 듣기')에 세지 않는다
    const g = groupOf(groupsRef.current, id);
    let free = freeRef.current;
    if (g && !free) {
      free = g.key;
      freeRef.current = free;
      setClaimed(free);
    }
    if (!listenedRef.current.has(id) && !(g && g.key === free)) setListenedToday((prev) => new Set(prev).add(id));
    setListened((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    countReviewDay();
    fetch(withBase("/api/reads"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clusterId: id, listened: true }), keepalive: true })
      .then((r) => (r.ok ? (r.json() as Promise<{ stamp?: Stamp; gains?: GainShow["gains"] }>) : null))
      .then((j) => {
        // 도장이 아니어도 점수가 오르면(청취력은 소식 5개마다) 아래에서 올라온다
        if (!j?.stamp) return showGains(j?.gains);
        // 화면이 꺼져 있거나 앱이 뒤에 있으면 다시 볼 때 보인다(1.7초 만에 사라져서 못 보는 일이 없게)
        if (document.visibilityState === "visible") setStamp(j.stamp);
        else pendingStamp.current = j.stamp;
      })
      .catch(() => {});
  }, []);

  const setFeedback = useCallback((id: number, kind: FeedbackKind | null) => {
    track("feedback", { kind: kind ?? "clear" });
    setFeedbackState((prev) => {
      const next = { ...prev };
      if (kind) next[id] = kind;
      else delete next[id];
      return next;
    });
    post("/api/feedback", { clusterId: id, kind });
  }, []);

  const setBookmark = useCallback((id: number, on: boolean): Promise<boolean> => {
    setBookmarkEdits((prev) => new Map(prev).set(id, on));
    const seq = (bookmarkSeq.current.get(id) ?? 0) + 1;
    bookmarkSeq.current.set(id, seq);
    const save = () =>
      fetch(withBase("/api/bookmarks"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clusterId: id, on }),
        keepalive: true,
      }).then(
        (r) => r.ok,
        () => false,
      );
    const run = (bookmarkQueue.current.get(id) ?? Promise.resolve(true)).then(save);
    bookmarkQueue.current.set(id, run);
    return run.then((ok) => {
      // 그사이 다시 눌렀으면 그 요청이 정한다
      if (!ok && bookmarkSeq.current.get(id) === seq) setBookmarkEdits((prev) => new Map(prev).set(id, !on));
      return ok;
    });
  }, []);

  const value = useMemo<TodayApi>(() => {
    const consumed = (id: number) => read.has(id) || listened.has(id);
    const ids = initial.items.map((i) => i.clusterId);
    const done = ids.filter(consumed).length;
    const allDone = ids.length > 0 && done === ids.length;
    // Free는 브리핑 하루 한 번(그날 먼저 들은 하나) + '이 글 듣기' 하루 몫(2026-12-05)
    const briefingFree = (id: number) => profile.audio || briefingFreeFor(groups, freeKey, id);
    const listenAccess = (id: number) =>
      profile.audio
        ? "plan"
        : briefingFreeFor(groups, freeKey, id) || (profile.dailyListens > 0 && (listened.has(id) || listenedToday.size < profile.dailyListens))
          ? "free"
          : null;
    const isBookmarked = (id: number) => bookmarkEdits.get(id) ?? savedBookmarks.has(id);
    return {
      // 서버가 다시 렌더링하면(플랜 전환 등) 새 피드 내용을 그대로 쓴다
      data: initial,
      read,
      listened,
      feedback,
      consumed,
      game: { done, total: ids.length, allDone },
      markRead,
      markReadEnd,
      markListened,
      setFeedback,
      isBookmarked,
      setBookmark,
      listenAccess,
      briefingFree,
    };
  }, [initial, groups, freeKey, read, listened, listenedToday, feedback, bookmarkEdits, savedBookmarks, markRead, markReadEnd, markListened, setFeedback, setBookmark, profile.audio, profile.dailyListens]);

  return (
    <TodayContext.Provider value={value}>
      {children}
      {stamp && <StampToast stamp={stamp} onDone={() => setStamp(null)} />}
      <ScoreRiseHost />
    </TodayContext.Provider>
  );
}

export function useToday(): TodayApi {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error("useToday는 TodayProvider 안에서만 쓸 수 있어요");
  return ctx;
}
