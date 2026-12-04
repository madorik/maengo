"use client";

import { track } from "@/lib/analytics";
import { kstDate } from "@maengo/core/kst";
import type { FeedbackKind } from "@maengo/core/types";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ScoreRiseHost } from "@/components/abilities/ScoreRise";
import { StampToast, type Stamp } from "@/components/abilities/StampToast";
import { showGains, type GainShow } from "@/lib/gains";
import { useProfile } from "@/components/providers/ProfileProvider";
import { withBase } from "@/lib/base-path";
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
   * '이 글 듣기'를 쓸 수 있는지: 'plan'(Premium), 'free'(오늘 브리핑이거나 Free의 오늘 듣기 몫), null(잠금).
   * 서버(lib/server/listen-access.ts)와 같은 규칙: 오늘 브리핑 소식은 늘 되고(2026-11-26), 전에 들은 소식도 늘 되고,
   * 그 밖에 처음 듣는 소식은 오늘 들은 지난 소식 수가 하루 몫보다 적을 때
   */
  listenAccess: (clusterId: number) => "plan" | "free" | null;
}

const TodayContext = createContext<TodayApi | null>(null);

function post(url: string, body: unknown) {
  // 페이지를 떠나는 순간(원문 보기)에도 기록이 남도록 keepalive
  fetch(withBase(url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}

/** 오늘 피드와 읽음·들음·의견 상태. (app) 레이아웃에 있어 화면을 옮겨도 유지된다. */
export function TodayProvider({ initial, children }: { initial: TodayData; children: React.ReactNode }) {
  const [read, setRead] = useState(() => new Set(initial.read));
  const profile = useProfile();
  const [listened, setListened] = useState(() => new Set(initial.listened));
  const [listenedToday, setListenedToday] = useState(() => new Set(initial.listenedToday));
  const briefing = useMemo(() => new Set(initial.briefingIds), [initial.briefingIds]);
  const briefingRef = useRef(briefing);
  useEffect(() => {
    briefingRef.current = briefing;
  }, [briefing]);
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

  const markRead = useCallback((id: number) => {
    setRead((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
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

  // 그날 오전·오후에 처음 들은 소식이면 서버가 출퇴근 도장을 돌려준다(2026-12-02 경제 능력치, components/abilities/StampToast.tsx)
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const pendingStamp = useRef<Stamp | null>(null);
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
    // 하루 몫에는 브리핑 밖의 소식(보관함)만 센다
    if (!listenedRef.current.has(id) && !briefingRef.current.has(id)) setListenedToday((prev) => new Set(prev).add(id));
    setListened((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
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
    const listenAccess = (id: number) =>
      profile.audio
        ? "plan"
        : briefing.has(id) || (profile.dailyListens > 0 && (listened.has(id) || listenedToday.size < profile.dailyListens))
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
    };
  }, [initial, read, listened, listenedToday, briefing, feedback, bookmarkEdits, savedBookmarks, markRead, markReadEnd, markListened, setFeedback, setBookmark, profile.audio, profile.dailyListens]);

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
