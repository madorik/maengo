import type { Metadata } from "next";
import { FreshOnShow } from "@/components/app/FreshOnShow";
import { MarkNotificationsRead } from "@/components/app/MarkNotificationsRead";
import { NotificationItem } from "@/components/app/NotificationItem";
import { IconBell } from "@/components/icons";
import { listNotifications } from "@/lib/server/notifications";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "받은 알림" };

/**
 * 받은 알림 목록(2026-12-02 사용자 '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게해줘'). 위쪽 종(NotificationBell)에서 온다.
 * 최근 14일 동안 앱 푸시로 받은 알림(lib/server/notifications.ts, 열었거나 들은 브리핑은 빼고 2026-12-25). 누르면 알림을 눌렀을 때와 같은 화면으로 간다. 열면 모두 읽음
 */
export default async function NotificationsPage() {
  const profile = await requireProfile();
  const items = await listNotifications(profile.id);
  const now = new Date();
  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      {/* 새 알림은 아무 때나 온다: 받아 둔 목록이 오래면 뒤에서 새로 받는다(2026-12-09 다녀온 화면 기억 5분) */}
      <FreshOnShow at={now.getTime()} />
      <h1 className="text-[28px] font-black tracking-[-0.03em]">받은 알림</h1>
      <p className="mt-1 text-[14px] font-medium text-sub">최근 14일 동안 받은 알림을 다시 볼 수 있어요</p>
      {items.length ? (
        <ul className="mt-5 border-t border-line">
          {items.map((n) => (
            <li key={n.id} className="border-b border-line">
              <NotificationItem n={n} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-12 flex flex-col items-center text-center">
          <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-snow text-sub">
            <IconBell className="size-7" />
          </span>
          <p className="mt-4 text-[17px] font-bold">새로 볼 알림이 없어요</p>
          <p className="mt-1 text-[14px] font-medium text-sub">열어 본 브리핑은 여기서 빠져요</p>
        </div>
      )}
      <MarkNotificationsRead hasUnread={items.some((n) => !n.read)} />
    </div>
  );
}
