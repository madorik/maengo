import type { Metadata } from "next";
import Link from "next/link";
import { addDays, kstDate } from "@maengo/core/kst";
import { MarkNotificationsRead } from "@/components/app/MarkNotificationsRead";
import { Crown, IconBell, IconCalendar, IconFlag } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { listNotifications, type NotificationRow } from "@/lib/server/notifications";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "받은 알림" };

/**
 * 받은 알림 목록(2026-12-02 사용자 '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게해줘'). 위쪽 종(NotificationBell)에서 온다.
 * 최근 30일 동안 앱 푸시로 받은 알림(lib/server/notifications.ts). 누르면 알림을 눌렀을 때와 같은 화면으로 간다. 열면 모두 읽음
 */
export default async function NotificationsPage() {
  const profile = await requireProfile();
  const items = await listNotifications(profile.id);
  const now = new Date();
  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      <h1 className="text-[28px] font-black tracking-[-0.03em]">받은 알림</h1>
      <p className="mt-1 text-[14px] font-medium text-sub">최근 30일 동안 받은 알림을 다시 볼 수 있어요</p>
      {items.length ? (
        <ul className="mt-5 border-t border-line">
          {items.map((n) => (
            <li key={n.id} className="border-b border-line">
              <Item n={n} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-12 flex flex-col items-center text-center">
          <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-snow text-sub">
            <IconBell className="size-7" />
          </span>
          <p className="mt-4 text-[17px] font-bold">아직 받은 알림이 없어요</p>
          <p className="mt-1 text-[14px] font-medium text-sub">출퇴근 브리핑과 결과 알림이 오면 여기 모여요</p>
        </div>
      )}
      <MarkNotificationsRead hasUnread={items.some((n) => !n.read)} />
    </div>
  );
}

function Item({ n, now }: { n: NotificationRow; now: Date }) {
  const kind = kindOf(n.path);
  const body = (
    <>
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-snow text-ink">
        {kind.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-sub">
          {kind.label} · {timeLabel(n.createdAt, now)}
          {!n.read && <span className="size-1.5 rounded-full bg-cherry" aria-label="안 읽음" />}
        </span>
        <span className="mt-0.5 block text-[15.5px] font-bold leading-snug tracking-[-0.02em] text-balance">{n.title}</span>
        {n.body && <span className="mt-0.5 block text-[14px] font-medium leading-[1.55] text-ink/75">{n.body}</span>}
      </span>
    </>
  );
  const href = n.path ? inboxHref(n.path) : null;
  return href ? (
    <Link href={href} className="flex gap-3.5 py-4 text-ink no-underline active:bg-snow">
      {body}
    </Link>
  ) : (
    <div className="flex gap-3.5 py-4">{body}</div>
  );
}

/** 알림이 열던 경로로 가되, 들어온 곳(from)은 목록으로 남긴다 */
function inboxHref(path: string): string {
  if (!path.startsWith("/")) return "/today";
  return /[?&]from=/.test(path) ? path.replace(/([?&])from=[^&]*/, "$1from=inbox") : `${path}${path.includes("?") ? "&" : "?"}from=inbox`;
}

/** 알림 종류(보낸 경로로 가린다): 결과 알림, 이번 주 리포트, Premium, 그 밖은 브리핑 */
function kindOf(path: string | null): { label: string; icon: React.ReactNode } {
  const p = path ?? "";
  if (/[?&]from=result\b/.test(p) || /[?&]follow=/.test(p)) return { label: "결과 알림", icon: <IconFlag className="size-[19px]" /> };
  if (p.startsWith("/report")) return { label: "이번 주 리포트", icon: <IconCalendar className="size-[19px]" /> };
  if (p.startsWith("/premium")) return { label: "Premium", icon: <Crown className="size-[19px]" /> };
  if (p.startsWith("/today") || !p) return { label: "브리핑", icon: <MangoIcon className="size-7" /> };
  return { label: "알림", icon: <IconBell className="size-[19px]" /> };
}

/** '오늘 오후 5시 10분' | '어제 오전 8시 10분' | '11월 28일 오후 5시 10분'(KST) */
function timeLabel(iso: string, now: Date): string {
  const at = new Date(iso);
  const kst = new Date(at.getTime() + 9 * 3600_000);
  const h = kst.getUTCHours();
  const m = kst.getUTCMinutes();
  const clock = `${h === 0 ? "밤 12시" : h === 12 ? "낮 12시" : `${h < 12 ? "오전" : "오후"} ${h % 12}시`}${m ? ` ${m}분` : ""}`;
  const day = kstDate(at);
  const today = kstDate(now);
  if (day === today) return `오늘 ${clock}`;
  if (day === addDays(today, -1)) return `어제 ${clock}`;
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일 ${clock}`;
}
