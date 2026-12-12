"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { itemAudio } from "@/lib/player/item-audio";
import { itemQuery, itemWarmUrl } from "@/lib/player/item";
import type { FeedItem } from "@/lib/types";
import type { ListenBarCtl } from "./ListenBar";

/** 화면이 켜져 있을 때 다음 글을 틀기까지 세는 초 */
export const AUTO_NEXT_SEC = 3;

export interface AutoNext {
  title: string;
  /** 남은 초 */
  seconds: number;
  cancel: () => void;
}

/**
 * 글 화면 '이 글 듣기'를 다 들으면 오늘 목록의 다음 글로 이어 듣는다(2026-12-12 듣기·읽기 점검 → 사용자 '모두 진행해' 4번: 한 글로 멈췄다).
 * - 화면이 켜져 있으면 막대가 3초 세고('3초 뒤 이어서 들려 드려요' + 다음 글 제목, '그만 듣기') 다음 글을 틀며 그 글 화면으로 옮긴다
 * - 화면이 꺼져 있으면 바로: 글 하나 듣기는 오디오 자리(lib/player/item-audio.ts)가 끝나는 순간 같은 오디오로 잇고, 오늘 플레이어로 듣던 글은 플레이어가 다음 소식으로 간다
 * - 오늘 글만(보관함 글은 다음 글을 모른다). Free는 그 글을 들을 수 있을 때만(오늘 무료 브리핑이거나 하루 몫 안, TodayProvider.listenAccess)
 * - 글 하나 듣기는 반쯤 들었을 때 다음 글 음성을 미리 만들어 둔다(화면을 끈 채 넘어갈 때 음성을 기다리다 앱이 잠들지 않게. Free 하루 몫은 쓰지 않는다)
 * 그만 듣기를 누른 뒤엔 막대가 '다음 글 듣기' 버튼을 보여 준다
 */
export function useAutoNext(ctl: ListenBarCtl, mode: "single" | "player", current: number, next: FeedItem | undefined): { ctl: ListenBarCtl; autoNext: AutoNext | null } {
  const p = usePlayer();
  const router = useRouter();
  const { listenAccess, markListened } = useToday();
  const canNext = !!next && (mode === "player" ? !!ctl.next : listenAccess(next.clusterId) !== null);
  const query = next ? itemQuery(next.clusterId, p.persona, p.voice) : null;

  const go = useCallback(() => {
    if (!next) return;
    if (mode === "player") return ctl.next?.();
    if (!query) return;
    p.pause();
    itemAudio.play(next.clusterId, query, p.rate, markListened, "item_next");
    router.push(`/article/${next.token}`);
  }, [next, mode, ctl, query, p, markListened, router]);

  // 화면이 꺼진 채 끝나면 오디오 자리가 바로 잇는다(글 하나 듣기)
  useEffect(() => {
    if (mode !== "single" || !canNext || !next || !query) return;
    return itemAudio.setNext((finished) => (finished === current ? { clusterId: next.clusterId, query, onStart: () => router.push(`/article/${next.token}`) } : null));
  }, [mode, canNext, next, query, current, router]);

  // 반쯤 들었으면 다음 글 음성을 미리
  const warmed = useRef("");
  const half = ctl.state === "playing" && ctl.totalMs > 0 && ctl.elapsedMs > ctl.totalMs / 2;
  useEffect(() => {
    if (mode !== "single" || !half || !canNext || !query || warmed.current === query) return;
    warmed.current = query;
    fetch(itemWarmUrl(query)).catch(() => {});
  }, [mode, half, canNext, query]);

  // 듣는 중 → 다 들음: 화면이 켜져 있으면 3초 센다(그리는 동안 바뀐 상태를 보고 정한다), 꺼져 있으면 바로(아래 효과).
  // 끝까지 가면 오디오가 '멈춤'을 먼저 알리고 '끝'을 알려서 멈춤 → 다 들음도 끝까지 들은 것으로 본다
  const wasListening = (s: ListenBarCtl["state"]) => s === "playing" || s === "paused";
  const [left, setLeft] = useState<number | null>(null);
  const [seen, setSeen] = useState(ctl.state);
  const [cancelled, setCancelled] = useState(false);
  if (seen !== ctl.state) {
    setSeen(ctl.state);
    if (ctl.state === "playing") setCancelled(false);
    const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
    setLeft(wasListening(seen) && ctl.state === "finished" && canNext && !cancelled && visible ? AUTO_NEXT_SEC : null);
  }
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  const prev = useRef(ctl.state);
  useEffect(() => {
    const was = prev.current;
    prev.current = ctl.state;
    if (wasListening(was) && ctl.state === "finished" && canNext && !cancelled && document.visibilityState === "hidden") goRef.current();
  }, [ctl.state, canNext, cancelled]);
  useEffect(() => {
    if (left === null) return;
    const t = window.setTimeout(() => {
      if (left > 1) return setLeft(left - 1);
      setLeft(null);
      goRef.current();
    }, 1000);
    return () => window.clearTimeout(t);
  }, [left]);

  const cancel = useCallback(() => {
    setCancelled(true);
    setLeft(null);
  }, []);

  return {
    ctl: { ...ctl, next: ctl.next ?? (canNext ? go : undefined) },
    autoNext: left !== null && next ? { title: next.title, seconds: left, cancel } : null,
  };
}
