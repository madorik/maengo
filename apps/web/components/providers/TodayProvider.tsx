"use client";

import { track } from "@/lib/analytics";
import type { FeedbackKind } from "@maengo/core/types";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useProfile } from "@/components/providers/ProfileProvider";
import { withBase } from "@/lib/base-path";
import { briefingFreeFor, groupOf } from "@/lib/listen-free";
import type { TodayData } from "@/lib/types";
import { useFreshness, type Freshness } from "./useFreshness";

interface Game {
  /** 읽었거나 들은 항목 수 */
  done: number;
  total: number;
  /** 오늘 소식을 전부 봤는지 */
  allDone: boolean;
}

interface TodayApi extends Freshness {
  data: TodayData;
  read: ReadonlySet<number>;
  listened: ReadonlySet<number>;
  feedback: Readonly<Record<number, FeedbackKind>>;
  /** 읽었거나 들은 항목 */
  consumed: (clusterId: number) => boolean;
  game: Game;
  markRead: (clusterId: number) => void;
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

  // 오늘 피드는 이 레이아웃이 들고 있어 화면을 옮겨도 다시 읽지 않는다. 앱을 다시 열거나 브리핑이 열리는 때를 넘으면 새것이 있는지 묻고 받는다(./useFreshness.ts)
  const { old, passed, nextAt, refreshing, failed, checks } = useFreshness(initial);

  const markRead = useCallback((id: number) => {
    setRead((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    countReviewDay();
    fetch(withBase("/api/reads"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clusterId: id, read: true }), keepalive: true }).catch(() => {});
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
    post("/api/reads", { clusterId: id, listened: true });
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
      old,
      passed,
      nextAt,
      refreshing,
      failed,
      checks,
      read,
      listened,
      feedback,
      consumed,
      game: { done, total: ids.length, allDone },
      markRead,
      markListened,
      setFeedback,
      isBookmarked,
      setBookmark,
      listenAccess,
      briefingFree,
    };
  }, [initial, old, passed, nextAt, refreshing, failed, checks, groups, freeKey, read, listened, listenedToday, feedback, bookmarkEdits, savedBookmarks, markRead, markListened, setFeedback, setBookmark, profile.audio, profile.dailyListens]);

  return (
    <TodayContext.Provider value={value}>
      {children}
    </TodayContext.Provider>
  );
}

export function useToday(): TodayApi {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error("useToday는 TodayProvider 안에서만 쓸 수 있어요");
  return ctx;
}
