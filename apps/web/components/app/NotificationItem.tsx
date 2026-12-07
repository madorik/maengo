"use client";

import Link from "next/link";
import { addDays, kstDate } from "@maengo/core/kst";
import { Crown, IconBell, IconCalendar, IconFlag } from "@/components/icons";
import { MyMangoIcon } from "@/components/abilities/MyTier";

// 받은 알림 한 줄(위쪽 종 아래 목록과 /notifications 화면이 같이 쓴다, 2026-12-03 사용자 '종 누르면 밑에 드롭다운으로 목록').

export type NotificationView = { id: number; title: string; body: string; path: string | null; createdAt: string; read: boolean };

/** 한 줄. 누르면 onOpen(읽음 표시) 뒤 그 알림이 열던 화면으로 */
export function NotificationItem({ n, now, onOpen, compact = false }: { n: NotificationView; now: Date; onOpen?: (n: NotificationView) => void; compact?: boolean }) {
  const kind = kindOf(n.path);
  const body = (
    <>
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-snow text-ink">
        {kind.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-sub">
          {kind.label}, {timeLabel(n.createdAt, now)}
          {!n.read && <span className="size-1.5 rounded-full bg-cherry" aria-label="안 읽음" />}
        </span>
        <span className={`mt-0.5 block font-bold leading-snug tracking-[-0.02em] text-balance ${compact ? "text-[14.5px]" : "text-[15.5px]"} ${n.read && compact ? "text-ink/70" : ""}`}>{n.title}</span>
        {n.body && <span className={`mt-0.5 block font-medium leading-[1.55] text-ink/75 ${compact ? "line-clamp-2 text-[13px]" : "text-[14px]"}`}>{n.body}</span>}
      </span>
    </>
  );
  const href = n.path ? inboxHref(n.path) : null;
  const cls = `flex gap-3.5 text-ink no-underline active:bg-snow ${compact ? "px-4 py-3 hover:bg-snow" : "py-4"}`;
  return href ? (
    <Link href={href} onClick={() => onOpen?.(n)} className={cls}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={() => onOpen?.(n)} className={`${cls} w-full text-left`}>
      {body}
    </button>
  );
}

/** 알림이 열던 경로로 가되, 들어온 곳(from)은 목록으로 남긴다 */
function inboxHref(path: string): string {
  if (!path.startsWith("/")) return "/today";
  return /[?&]from=/.test(path) ? path.replace(/([?&])from=[^&]*/, "$1from=inbox") : `${path}${path.includes("?") ? "&" : "?"}from=inbox`;
}

/** 알림 종류(보낸 경로로 가린다): 결과 알림, 이번 주 리포트, Premium, 장중 급변, 그 밖은 브리핑 */
function kindOf(path: string | null): { label: string; icon: React.ReactNode } {
  const p = path ?? "";
  if (/[?&]from=result\b/.test(p) || /[?&]follow=/.test(p)) return { label: "결과 알림", icon: <IconFlag className="size-[19px]" /> };
  if (p.startsWith("/report")) return { label: "이번 주 리포트", icon: <IconCalendar className="size-[19px]" /> };
  if (p.startsWith("/premium")) return { label: "Premium", icon: <Crown className="size-[19px]" /> };
  // 장중 급변 알림(?from=breaking)도 /today로 가지만 브리핑이 아니다(2026-12-07 사용자 '고쳐', 스토어 이미지 받은 알림 장). 급등·급락 모두라 종 아이콘
  if (/[?&]from=breaking\b/.test(p)) return { label: "장중 급변", icon: <IconBell className="size-[19px]" /> };
  if (p.startsWith("/today") || !p) return { label: "브리핑", icon: <MyMangoIcon className="size-7" /> };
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
