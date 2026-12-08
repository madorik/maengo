"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconBell } from "@/components/icons";
import { withBase } from "@/lib/base-path";
import { NotificationItem, type NotificationView } from "./NotificationItem";

// 위쪽 종(2026-12-02 사용자 '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게'). 안 읽은 알림이 있으면 빨간 점.
// 2026-12-03 사용자 '종 누르면 알림 페이지로 이동이 아니라 밑에 드롭다운으로 목록, 모두 읽기 기능': 누르면 바로 아래로 목록이 펼쳐지고,
// 위에 '모두 읽기'. 알림 하나를 누르면 그것만 읽음으로 하고 그 화면으로 간다. 펼치기만 해서는 읽음이 되지 않는다.
// 바깥을 누르거나 Esc·화면을 옮기면 닫힌다. 휴대폰 위쪽 막대에선 화면 폭에 맞춰, 데스크톱 옆 메뉴에선 종 아래 왼쪽에 붙는다.

/** 목록 화면(/notifications)이 모두 읽음으로 바꿨을 때 보내는 신호 */
export const NOTIFICATIONS_READ_EVENT = "maengo:notifications-read";
/** 다른 화면이 알림 몇 개를 읽음으로 바꾼 뒤 남은 안 읽은 수를 알리는 신호(브리핑·리포트를 봤을 때, 2026-12-08) */
const UNREAD_EVENT = "maengo:notifications-unread";

/** 남은 안 읽은 수를 종에 알린다(null이면 아무것도 안 한다) */
export function announceUnread(unread: number | null | undefined) {
  if (typeof unread === "number") window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: unread }));
}

export function NotificationBell({ className = "", side = "top" }: { className?: string; side?: "top" | "side" }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback((list: boolean) => {
    if (document.visibilityState !== "visible") return;
    fetch(withBase(`/api/notifications${list ? "?list=1" : ""}`), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { unread: 0 }))
      .then((d: { unread?: number; items?: NotificationView[] }) => {
        setUnread(Number(d.unread) || 0);
        if (d.items) setItems(d.items);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load(false);
    const onShow = () => load(false);
    const onRead = () => setUnread(0);
    // 브리핑·리포트를 봐서 그 알림이 읽음이 됐다. 펼쳐 둔 목록은 다음에 펼칠 때 새로 받는다
    const onUnread = (e: Event) => setUnread(Math.max(0, Number((e as CustomEvent<number>).detail) || 0));
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    window.addEventListener(UNREAD_EVENT, onUnread);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
      window.removeEventListener(UNREAD_EVENT, onUnread);
    };
  }, [pathname, load]);

  // 화면을 옮기면 닫는다(그리는 중에 바꾼다: 효과에서 바꾸면 한 번 더 그린다)
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }

  // 바깥을 누르거나 Esc면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = (ids?: number[]) => {
    setItems((cur) => cur?.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)) ?? cur);
    setUnread((u) => (ids ? Math.max(0, u - ids.length) : 0));
    fetch(withBase("/api/notifications"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ids ? { ids } : {}), keepalive: true }).catch(() => {});
  };

  const now = new Date();
  const panel =
    side === "side"
      ? "absolute left-0 top-full mt-2 w-[360px]"
      : "fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+60px)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px]";
  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={unread ? `받은 알림, 안 읽은 알림 ${unread}개` : "받은 알림"}
        aria-expanded={open}
        aria-controls="notification-list"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load(true);
        }}
        className={`relative flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-snow ${open ? "bg-snow" : ""}`}
      >
        <IconBell className="size-[22px]" />
        {unread > 0 && <span aria-hidden="true" className="absolute right-[11px] top-[10px] size-2 rounded-full bg-cherry ring-2 ring-paper" />}
      </button>
      {open && (
        <div
          id="notification-list"
          role="dialog"
          aria-label="받은 알림"
          className={`${panel} z-50 overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_12px_32px_rgb(31_35_64/0.18)]`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <p className="text-[16px] font-extrabold tracking-[-0.03em]">받은 알림</p>
            <button
              type="button"
              disabled={!unread}
              onClick={() => markRead()}
              className="min-h-9 rounded-full px-2 text-[13.5px] font-bold text-mango-deep hover:bg-snow disabled:text-faint disabled:hover:bg-transparent"
            >
              모두 읽기
            </button>
          </div>
          <div className="max-h-[min(70vh,520px)] overflow-y-auto overscroll-contain">
            {items === null ? (
              <p className="px-4 py-8 text-center text-[14px] font-medium text-sub">불러오는 중이에요</p>
            ) : items.length ? (
              <ul className="divide-y divide-line">
                {items.map((n) => (
                  <li key={n.id} className={n.read ? "" : "bg-snow/60"}>
                    <NotificationItem
                      n={n}
                      now={now}
                      compact
                      onOpen={(x) => {
                        if (!x.read) markRead([x.id]);
                        setOpen(false);
                      }}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center px-4 py-10 text-center">
                <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-snow text-sub">
                  <IconBell className="size-6" />
                </span>
                <p className="mt-3 text-[15px] font-bold">아직 받은 알림이 없어요</p>
                <p className="mt-1 text-[13px] font-medium text-sub">출퇴근 브리핑과 결과 알림이 오면 여기 모여요</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
