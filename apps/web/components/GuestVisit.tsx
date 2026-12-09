"use client";

import { kstDate } from "@maengo/core/kst";
import { useEffect } from "react";
import { withBase } from "@/lib/base-path";
import { cleanName, SOURCE_COOKIE, SOURCE_DAYS } from "@/lib/channels";
import { SIGNED_IN_HINT } from "@/lib/session-cookie";

// 로그인 안 한 방문자를 하루 한 번 센다(app/api/visit, 관리자 요약 탭의 가입 전환율). 모든 화면의 뿌리(app/layout.tsx)에 있다.
// 로그인한 사람(로그인 힌트 쿠키)은 부르지 않는다. 기기마다 그날만 쓰는 무작위 값을 보내고(날이 바뀌면 새 값), 오늘 보냈으면 다시 보내지 않는다.
// 저장소가 막혀 있으면 값 없이 보내고 서버가 IP·User-Agent로 같은 사람을 가른다.
// 2026-12-09: 주소에 utm_source가 있으면(채널 링크 /go/<채널>로 왔거나 UTM을 붙인 주소) 출처 쿠키를 30일 남기고, 방문에 출처를 함께 보낸다.
// 앱 받기(/go/app)가 이 쿠키를 읽어 어느 채널에서 온 사람이 앱을 받으러 갔는지 센다(lib/channels.ts)
const KEY = "maengo_guest_visit";

/** 주소의 utm_source를 출처 쿠키에 남기고, 지금 출처(주소 → 쿠키)를 돌려준다 */
function rememberSource(): string | null {
  const fromUrl = cleanName(new URLSearchParams(window.location.search).get("utm_source"));
  if (fromUrl) {
    document.cookie = `${SOURCE_COOKIE}=${fromUrl}; path=/; max-age=${SOURCE_DAYS * 86_400}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    return fromUrl;
  }
  const saved = document.cookie.split("; ").find((c) => c.startsWith(`${SOURCE_COOKIE}=`));
  return cleanName(saved?.slice(SOURCE_COOKIE.length + 1));
}

export function GuestVisit() {
  useEffect(() => {
    const source = rememberSource();
    if (document.cookie.split("; ").some((c) => c.startsWith(`${SIGNED_IN_HINT}=`))) return;
    const day = kstDate();
    let id: string | undefined;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day?: string; id?: string; sent?: boolean } | null;
      if (saved?.day === day && saved.sent) return;
      id = saved?.day === day && saved.id ? saved.id : crypto.randomUUID?.();
      if (id) localStorage.setItem(KEY, JSON.stringify({ day, id }));
    } catch {
      id = undefined;
    }
    fetch(withBase("/api/visit"), { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ id, source }) })
      .then((r) => {
        if (!r.ok || !id) return;
        try {
          localStorage.setItem(KEY, JSON.stringify({ day, id, sent: true }));
        } catch {}
      })
      .catch(() => {});
  }, []);
  return null;
}
