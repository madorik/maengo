"use client";

import { BRIEFING_TIMES, kstDate, nextBriefingOpenMs, notifyTimeMs } from "@maengo/core/kst";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { withBase } from "@/lib/base-path";
import { briefingKey } from "@/lib/briefing-when";
import type { TodayData } from "@/lib/types";

/** 브리핑이 열린 뒤 새것이 왔는지 묻기까지 기다리는 시간(배송이 그 시각에 맞춰 끝난다) */
const OPEN_SETTLE_MS = 20_000;
/** 그때 아직 안 왔으면 다시 묻는 간격과 그만두는 때(배송이 늦은 날, 서버 DELIVERY_GRACE_MS와 같은 10분) */
const OPEN_RETRY_MS = 30_000;
const OPEN_GRACE_MS = 10 * 60_000;
/** 지난 브리핑을 보여 주는 동안 새 브리핑이 왔는지 묻기 시작하는 때(배송이 알림 6분 전부터 만든다, lib/server/feed.ts DELIVERY_LEAD_MS)와 간격 */
const ARRIVAL_LEAD_MS = 6 * 60_000;
const ARRIVAL_POLL_MS = 20_000;
/** 앱을 다시 열 때 최신인지 묻는 간격. 잠깐 다른 앱에 다녀온 것마다 묻지 않게 */
const CHECK_AGAIN_MS = 60_000;
/** 끊겼으면 이만큼마다 다시 묻는다(online 이벤트는 안드로이드 웹뷰에 오지 않는다) */
const RETRY_MS = 15_000;
/** 답을 기다리는 시간. 지하철처럼 연결은 있는데 답이 없을 때 */
const TIMEOUT_MS = 8_000;

const DAY_MS = 86_400_000;
const KST_MS = 9 * 3600_000;

/** 지금 한국 날짜. 자정을 넘거나 앱을 다시 열면 바뀐다. 서버가 그린 첫 그림은 서버가 그린 날 */
function useKstDay(rendered: string): string {
  const subscribe = useCallback((fn: () => void) => {
    let t: ReturnType<typeof setTimeout>;
    const wait = () => {
      t = setTimeout(
        () => {
          fn();
          wait();
        },
        DAY_MS - ((Date.now() + KST_MS) % DAY_MS) + 50,
      );
    };
    wait();
    document.addEventListener("visibilitychange", fn);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", fn);
    };
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => kstDate(),
    () => rendered,
  );
}

export interface Freshness {
  /** 보고 있는 것이 오늘 브리핑이 아니다: 아침 브리핑 전(data.carried)이거나, 앱을 켜 둔 채 날이 바뀌었다 */
  old: boolean;
  /** 서버가 그린 날이 지났다(켜 둔 채 날이 바뀜). '오늘 일정'·'오늘 예상'처럼 그날만 맞는 칸을 뺀다(components/today/SameDay.tsx) */
  passed: boolean;
  /** 지난 것을 보고 있으면 오늘 브리핑이 열리는 때(ms) */
  nextAt: number | null;
  /** 새것이 있는지 묻거나 화면을 새로 받는 중 */
  refreshing: boolean;
  /** 마지막으로 물었을 때 서버에 닿지 않았다 */
  failed: boolean;
  /** 최신인 것을 확인한 횟수(체크 표시를 다시 그린다) */
  checks: number;
}

/**
 * 보고 있는 브리핑이 최신인지 지키는 한 곳(2026-12-29). 화면을 새로 받기 전에 늘 가볍게 먼저 묻는다(api/feed/latest, 줄 하나).
 * - 그 전엔 바로 router.refresh()를 불렀다: 끊겨 있으면 Next가 화면을 통째로 다시 열어, 지하철에서 아침에 앱을 열면 보던 브리핑까지 사라지고
 *   '인터넷 연결을 확인하고'만 남았다. 이제 서버에 닿을 때만 새로 받고, 닿지 않으면 보던 것을 두고 다시 묻는다.
 * - 밤새 뒤에 둔 앱을 아침에 열면 새것을 받는 동안 어제 것이 오늘 색(남색) 그대로였다. 날은 이 기기에서 바로 알 수 있으니 받기 전에 어제 것으로 바꾼다(old).
 * - 브리핑이 열리는 때(7:10·17:10)를 넘으면 새로 받는다(2026-12-09 사용자 '5분으로해' → '보관함도'): 다녀온 화면 기억(staleTimes 5분)과 미리 받은 화면(BottomNav)도
 *   router.refresh()가 비운다. 그때 아직 안 왔으면 10분 동안 다시 묻는다(전엔 한 번 받고 끝이라 늦은 날엔 앱을 다시 열어야 바뀌었다)
 */
export function useFreshness(initial: TodayData): Freshness {
  const router = useRouter();
  const { carried } = initial;
  const empty = initial.items.length === 0;
  const key = briefingKey(initial);
  /** 서버가 이 화면을 그린 날 */
  const madeOn = carried ? kstDate(new Date(carried.nextAt)) : initial.date;
  const today = useKstDay(madeOn);
  const passed = today !== madeOn;
  const old = passed || !!carried;
  const nextAt = passed ? notifyTimeMs(BRIEFING_TIMES.am, new Date(`${today}T00:00:00+09:00`)) : (carried?.nextAt ?? null);

  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [checks, setChecks] = useState(0);
  const inFlight = useRef(false);
  /** 마지막으로 최신인 것을 안 때. 서버가 막 그린 화면도 최신이다 */
  const checkedAt = useRef(0);
  useEffect(() => {
    checkedAt.current = Date.now();
  }, [initial]);

  /** quiet: 되풀이해 묻는 것은 '확인 중'을 보이지 않는다(15초마다 번쩍이지 않게) */
  const check = useCallback(
    async (quiet = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (!quiet) setAsking(true);
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
      try {
        // 날이 바뀌었거나, 오늘 소식이 비어 있거나, 늦어도 왔을 때가 지났으면 새것이 없어도 새로 받는다(서버가 지난 브리핑·받기 화면을 골라 준다)
        const must = kstDate() !== madeOn || empty || (!!carried && Date.now() > carried.nextAt + OPEN_GRACE_MS);
        const r = await fetch(withBase("/api/feed/latest"), { cache: "no-store", signal: stop.signal });
        // 로그인이 풀렸으면 새로 받아 로그인 화면으로. 서버가 아프면 보던 화면을 둔다
        if (!r.ok && !(must && r.status === 401)) throw new Error(String(r.status));
        const latest = r.ok ? ((await r.json()) as { key?: string | null }).key : null;
        checkedAt.current = Date.now();
        setFailed(false);
        setChecks((n) => n + 1);
        if (must || (latest && latest > key)) start(() => router.refresh());
      } catch {
        setFailed(true);
      } finally {
        clearTimeout(timer);
        inFlight.current = false;
        setAsking(false);
      }
    },
    [router, key, madeOn, empty, carried],
  );

  // 앱을 다시 열 때: 지난 것·빈 오늘이면 늘, 오늘 것이면 1분 넘게 지났을 때
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      if (kstDate() !== madeOn || empty || carried || Date.now() - checkedAt.current >= CHECK_AGAIN_MS) void check();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [check, madeOn, empty, carried]);

  // 켜 둔 채 브리핑이 열리는 때를 넘을 때
  useEffect(() => {
    const opensAt = nextBriefingOpenMs();
    let t: ReturnType<typeof setTimeout>;
    const ask = () => {
      if (document.visibilityState === "visible") void check(true);
      if (Date.now() < opensAt + OPEN_GRACE_MS) t = setTimeout(ask, OPEN_RETRY_MS);
    };
    t = setTimeout(ask, opensAt - Date.now() + OPEN_SETTLE_MS);
    return () => clearTimeout(t);
  }, [check]);

  // 지난 브리핑을 보여 주는 동안: 알림 6분 전부터 20초마다(보통 1~2분 안에 온다). 오늘 것이 오면 nextAt이 비어 멈춘다
  useEffect(() => {
    if (nextAt === null) return;
    let poll: ReturnType<typeof setInterval> | undefined;
    const ask = () => {
      if (document.visibilityState === "visible") void check(true);
    };
    const wait = setTimeout(
      () => {
        ask();
        poll = setInterval(ask, ARRIVAL_POLL_MS);
      },
      Math.max(0, nextAt - ARRIVAL_LEAD_MS - Date.now()),
    );
    return () => {
      clearTimeout(wait);
      clearInterval(poll);
    };
  }, [nextAt, check]);

  // 끊겼으면 이어질 때까지
  useEffect(() => {
    if (!failed) return;
    const again = () => {
      if (document.visibilityState === "visible") void check(true);
    };
    const t = setInterval(again, RETRY_MS);
    window.addEventListener("online", again);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", again);
    };
  }, [failed, check]);

  return { old, passed, nextAt, refreshing: asking || pending, failed, checks };
}
