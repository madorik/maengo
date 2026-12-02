"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBell } from "@/components/icons";
import { withBase } from "@/lib/base-path";

// 위쪽 종(2026-12-02 사용자 '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게해줘'). 누르면 받은 알림 목록(/notifications).
// 안 읽은 알림이 있으면 빨간 점. 화면을 옮기거나 앱이 다시 앞으로 오면 다시 센다. 목록 화면을 열면 모두 읽음이 되고 점이 사라진다.

/** 목록 화면이 모두 읽음으로 바꿨을 때 보내는 신호 */
export const NOTIFICATIONS_READ_EVENT = "maengo:notifications-read";

export function NotificationBell({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch(withBase("/api/notifications"), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { unread: 0 }))
        .then((d: { unread?: number }) => alive && setUnread(Number(d.unread) || 0))
        .catch(() => {});
    };
    const onRead = () => setUnread(0);
    load();
    document.addEventListener("visibilitychange", load);
    window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    };
  }, [pathname]);

  const here = pathname === "/notifications";
  return (
    <Link
      href="/notifications"
      aria-label={unread ? `받은 알림, 안 읽은 알림 ${unread}개` : "받은 알림"}
      aria-current={here ? "page" : undefined}
      className={`relative flex size-11 shrink-0 items-center justify-center rounded-full text-ink no-underline hover:bg-snow ${className}`}
    >
      <IconBell className="size-[22px]" />
      {unread > 0 && !here && <span aria-hidden="true" className="absolute right-[11px] top-[10px] size-2 rounded-full bg-cherry ring-2 ring-paper" />}
    </Link>
  );
}
