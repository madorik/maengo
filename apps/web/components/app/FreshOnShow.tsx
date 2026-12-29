"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { withBase } from "@/lib/base-path";

// 다녀온 화면을 5분 기억하는 동안(next.config.ts staleTimes, 2026-12-09 사용자 '5분으로해') 바로 바뀌어야 하는 화면에 둔다:
// 받은 알림, 결제 페이지(핫부스터 남은 시간·결제 페이지 방문 세기).
// 받아 둔 화면을 먼저 보이고, 서버가 그린 지 FRESH_MS가 넘었으면 뒤에서 새로 받는다(새로 받는 동안 화면은 그대로).
// 서버 시계와 기기 시계가 달라도 되게, 그린 때(at)를 이 기기가 처음 본 때로 잰다. 새로 받으면 at이 바뀌어 다시 받지 않는다.
// 새로 받기 전에 서버에 닿는지 먼저 묻는다(2026-12-29): 끊긴 채 router.refresh()를 부르면 Next가 화면을 통째로 다시 열어 받아 둔 알림 목록까지 사라졌다(useFreshness와 같은 까닭)
const FRESH_MS = 10_000;
const firstSeen = new Map<number, number>();

export function FreshOnShow({ at }: { at: number }) {
  const router = useRouter();
  useEffect(() => {
    const seen = firstSeen.get(at);
    if (seen === undefined) {
      if (firstSeen.size > 50) firstSeen.clear();
      firstSeen.set(at, Date.now());
      return;
    }
    if (Date.now() - seen <= FRESH_MS) return;
    let gone = false;
    fetch(withBase("/api/feed/latest"), { cache: "no-store" }).then(
      () => {
        if (!gone) router.refresh();
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [at, router]);
  return null;
}
