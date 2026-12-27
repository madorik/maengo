"use client";

import Link from "next/link";
import { addDays, kstDate } from "@maengo/core/kst";
import { URGENT_NAME } from "@maengo/core/urgent";
import { Crown, IconBell, IconCalendar, IconFlag, IconMegaphone, IconPulse } from "@/components/icons";
import { BrandMango } from "@/components/BrandMango";

// 받은 알림 한 줄(위쪽 종 아래 목록과 /notifications 화면이 같이 쓴다, 2026-12-03 사용자 '종 누르면 밑에 드롭다운으로 목록').

export type NotificationView = { id: number; title: string; body: string; path: string | null; createdAt: string; read: boolean };

/** 한 줄. 누르면 onOpen(읽음 표시) 뒤 그 알림이 열던 화면으로 */
export function NotificationItem({ n, now, onOpen, compact = false }: { n: NotificationView; now: Date; onOpen?: (n: NotificationView) => void; compact?: boolean }) {
  const kind = kindOf(n.path);
  // 1분 긴급 브리핑 푸시 본문은 '1분 긴급 브리핑 · 연합뉴스 오후 2시 14분'. 목록은 윗줄에 이름이 있어 겹치는 앞머리를 뗀다
  const text = kind.premium ? n.body.replace(`${URGENT_NAME} · `, "") : n.body;
  const body = (
    <>
      {/* 종류마다 색 판 위 흰 그림(2026-12-09 사용자 '맹고 아이콘만 색깔있어. 다 색깔 있는걸로'). 모서리는 앱 아이콘과 같은 22.5% */}
      <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[22.5%] ${kind.tile}`}>
        {kind.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-sub">
          {/* Premium 기능이라는 왕관은 이름 바로 옆(1분 긴급 브리핑, 2026-12-09 사용자 '종 알림에만 추가(옆엔 프리미엄 아이콘)') */}
          <span>
            {kind.label}
            {kind.premium && <Crown className="ml-1 inline size-3.5 align-[-2.5px]" />}, {timeLabel(n.createdAt, now)}
          </span>
          {!n.read && <span className="size-1.5 rounded-full bg-cherry" aria-label="안 읽음" />}
        </span>
        <span className={`mt-0.5 block font-bold leading-snug tracking-[-0.02em] text-balance ${compact ? "text-[14.5px]" : "text-[15.5px]"} ${n.read && compact ? "text-ink/70" : ""}`}>{n.title}</span>
        {text && <span className={`mt-0.5 block font-medium leading-[1.55] text-ink/75 text-pretty ${compact ? "line-clamp-2 text-[13px]" : "text-[14px]"}`}>{text}</span>}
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

/** 흰 줄 그림(색 판 위) */
const GLYPH = "size-[21px] text-white [stroke-width:2.1]";

/**
 * 알림 종류(보낸 경로로 가린다): 1분 긴급 브리핑, 결과 알림, 이번 주 리포트, Premium, 장중 급변, 그 밖은 브리핑.
 * tile: 아이콘 판 색. 브리핑은 내 등급 맹고(남색 앱 아이콘)가 판을 꽉 채운다
 */
function kindOf(path: string | null): { label: string; icon: React.ReactNode; tile: string; premium?: boolean } {
  const p = path ?? "";
  // 1분 긴급 브리핑(?from=breaking&urgent=날짜, 2026-12-09): Free는 알림 없이 종에만 오고, 눌러 앞부분을 듣는다.
  // 확성기, 장중 급변과 다른 주황 판(2026-12-09 사용자 '장중 급변이랑 1분 긴급 브리핑은 아이콘이랑 색상 다르게' → '확성기로 바꿔')
  if (/[?&]from=breaking\b/.test(p) && /[?&]urgent=/.test(p)) return { label: URGENT_NAME, icon: <IconMegaphone className="size-[24px] text-white [stroke-width:2]" />, tile: "bg-orange", premium: true };
  if (/[?&]from=result\b/.test(p) || /[?&]follow=/.test(p)) return { label: "결과 알림", icon: <IconFlag className={GLYPH} />, tile: "bg-leaf" };
  if (p.startsWith("/report")) return { label: "이번 주 경제 일정", icon: <IconCalendar className={GLYPH} />, tile: "bg-[#2563EB]" };
  if (p.startsWith("/premium")) return { label: "Premium", icon: <Crown className="size-[30px]" />, tile: "bg-[#1F2340]" };
  // 장중 급변 알림(?from=breaking)도 /today로 가지만 브리핑이 아니다(2026-12-07 사용자 '고쳐', 스토어 이미지 받은 알림 장). 급등·급락 모두라 출렁이는 선, 빨강 판
  if (/[?&]from=breaking\b/.test(p)) return { label: "장중 급변", icon: <IconPulse className={GLYPH} />, tile: "bg-cherry" };
  if (p.startsWith("/today") || !p) return { label: "브리핑", icon: <BrandMango className="size-10" />, tile: "" };
  return { label: "알림", icon: <IconBell className="size-[21px] text-[#1F2340] [stroke-width:2.1]" />, tile: "bg-mango" };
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
