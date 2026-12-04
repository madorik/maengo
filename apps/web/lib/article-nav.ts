"use client";

import { useSyncExternalStore } from "react";

// 보관함에서 연 글의 앞뒤 글(2026-12-04 사용자 '보관함도 다음 뉴스로 이동하는지 검토해봐').
// 글 화면의 '다음 글'·앱 좌우 넘기기는 오늘 목록만 알아서, 보관함에서 연 지난 글은 앞뒤가 없었다(보관함으로 돌아가기만).
// 보관함에서 글을 누를 때 지금 보이는 목록(고른 분야·읽음·검색 그대로, 아래로 더 불러온 것까지)의 차례를 이 탭(sessionStorage)에 적어 두고,
// 글 화면이 그 차례로 앞뒤 글을 고른다. 서버·다른 기기로는 보내지 않는다. 저장소를 못 쓰면(사생활 보호 모드 등) 예전처럼 앞뒤가 없다.

export interface NavEntry {
  token: string;
  title: string;
}

const KEY = "maengo.articleNav.v1";
/** 적어 둔 목록은 이만큼(밀리초) 지나면 쓰지 않는다(오래된 목록으로 엉뚱한 글을 잇지 않게) */
const TTL_MS = 6 * 60 * 60 * 1000;
const EVENT = "maengo:article-nav";

/** 보관함에서 글을 누를 때 지금 목록을 적어 둔다 */
export function saveArticleNav(list: NavEntry[]): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list: list.map((x) => ({ token: x.token, title: x.title })) }));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // 저장소를 못 쓰면 앞뒤 글 없이 간다
  }
}

const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};

const readRaw = (): string => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

/** 적어 둔 목록에서 이 글의 앞뒤(글이 목록에 없거나 목록이 오래됐으면 둘 다 없음) */
export function navAround(raw: string, token: string | undefined, now = Date.now()): { prev?: NavEntry; next?: NavEntry } {
  if (!raw || !token) return {};
  try {
    const saved = JSON.parse(raw) as { at?: number; list?: NavEntry[] };
    if (!saved.at || now - saved.at > TTL_MS || !Array.isArray(saved.list)) return {};
    const k = saved.list.findIndex((x) => x?.token === token);
    if (k < 0) return {};
    return { prev: saved.list[k - 1], next: saved.list[k + 1] };
  } catch {
    return {};
  }
}

/** 보관함에서 연 글이면 그 목록의 앞뒤 글. 서버에서 그릴 때는 없음(붙은 뒤 읽는다) */
export function useArticleNav(token: string | undefined): { prev?: NavEntry; next?: NavEntry } {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  return navAround(raw, token);
}
