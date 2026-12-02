"use client";

import { useEffect } from "react";
import { withBase } from "@/lib/base-path";
import { NOTIFICATIONS_READ_EVENT } from "./NotificationBell";

/** 받은 알림 목록을 열면 모두 읽음으로 하고, 위쪽 종의 점을 지운다 */
export function MarkNotificationsRead({ hasUnread }: { hasUnread: boolean }) {
  useEffect(() => {
    if (!hasUnread) return;
    fetch(withBase("/api/notifications"), { method: "POST" })
      .then(() => window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT)))
      .catch(() => {});
  }, [hasUnread]);
  return null;
}
