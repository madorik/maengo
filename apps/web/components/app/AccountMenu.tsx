"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import { isAppUserAgent } from "@/lib/app-client";
import { unregisterThisBrowser } from "@/lib/web-push";
import { Crown, IconChevronDown, IconGear, IconLogout, IconTrendUp } from "@/components/icons";
import { useProfile } from "@/components/providers/ProfileProvider";
import { PremiumCrown } from "./PremiumCrown";

/**
 * 프로필 사진(구글 사진, 없으면 이름 첫 글자). Premium이면 금테를 두르고 오른쪽 아래에 남색 왕관 배지를 단다
 * (2026-12-03 사용자 시안 ③, 전엔 동그라미 위에 왕관을 씌웠다)
 */
function Avatar({ size, crown }: { size: "sm" | "md" | "lg"; crown: boolean }) {
  const p = useProfile();
  const initial = (p.displayName ?? p.email ?? "맹").trim().charAt(0).toUpperCase();
  const circle = { sm: "size-8", md: "size-9", lg: "size-10" }[size];
  const badge = { sm: "size-[15px]", md: "size-4", lg: "size-[17px]" }[size];
  const face = (border: string) =>
    p.avatarUrl ? (
      // 구글 프로필 사진. 리퍼러를 보내면 가끔 막혀서 보내지 않는다
      // eslint-disable-next-line @next/next/no-img-element
      <img src={p.avatarUrl} alt="" referrerPolicy="no-referrer" className={`size-full rounded-full object-cover ${border}`} />
    ) : (
      <span aria-hidden className="keep-light flex size-full items-center justify-center rounded-full bg-mango text-[15px] font-black text-ink">
        {initial}
      </span>
    );
  if (!crown) return <span className={`${circle} inline-flex shrink-0`}>{face("border-2 border-line")}</span>;
  return (
    <span className={`${circle} relative inline-flex shrink-0`}>
      <span className="premium-ring flex size-full rounded-full p-[2px]">{face("")}</span>
      <PremiumCrown className={`absolute -bottom-0.5 -right-1 rounded-full ring-2 ring-paper ${badge}`} />
    </span>
  );
}

/**
 * 계정 메뉴: 프로필 사진(+이름)을 누르면 계정 정보, 설정, (관리자면) 관리자, 로그아웃이 열린다.
 * 관리자는 lib/server/admin.ts isAdmin과 같은 기준(ADMIN_EMAILS의 이메일, 로컬은 데모 계정)이라 보이면 들어갈 수 있다.
 * 데스크톱은 왼쪽 메뉴 맨 아래(위로 열림), 모바일은 위쪽 막대 오른쪽(아래로 열림).
 */
export function AccountMenu({ placement }: { placement: "up" | "down" }) {
  const p = useProfile();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const name = p.displayName ?? (p.demo ? "데모 계정" : "맹고 사용자");
  const premium = p.plan === "plus";
  const account = p.demo ? "공용 데모 계정(로컬 개발용)" : `${p.provider === "apple" ? "Apple" : "Google"} 계정${p.email ? ` · ${p.email}` : ""}`;
  // 로그아웃 전에 이 기기(앱)·이 브라우저(웹 푸시)의 알림 토큰을 지운다(다음 사람이 여기서 로그인해도 앞사람 알림이 오지 않게)
  const logout = async () => {
    if (isAppUserAgent(navigator.userAgent)) {
      await (await import("@/lib/native/push")).unregisterApp();
      // 홈 화면 위젯도 앞사람 소식을 보이지 않게
      await (await import("@/lib/native/widget")).clearWidget();
    } else await unregisterThisBrowser();
    await signOut();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label={`계정 메뉴, ${name}${premium ? ", Premium" : ""}`}
        onClick={() => setOpen((o) => !o)}
        className={
          placement === "up"
            ? "flex w-full min-h-[52px] items-center gap-3 rounded-xl px-2 text-left hover:bg-snow"
            : "flex size-11 items-center justify-center rounded-full hover:bg-snow"
        }
      >
        <Avatar size={placement === "up" ? "md" : "sm"} crown={premium} />
        {placement === "up" && (
          <>
            <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{name}</span>
            <IconChevronDown className={`size-5 shrink-0 text-faint transition-transform ${open ? "" : "rotate-180"}`} />
          </>
        )}
      </button>
      {open && (
        <div
          id="account-menu"
          className={`tile absolute z-50 w-64 p-2 shadow-[0_12px_32px_rgb(31_35_64/0.18)] ${
            placement === "up" ? "bottom-full left-0 mb-2" : "right-0 top-full mt-2"
          }`}
        >
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar size="lg" crown={premium} />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-black">{name}</p>
              <p className="truncate text-[12px] font-semibold text-sub">{account}</p>
            </div>
          </div>
          {premium ? (
            <p className="mx-2 mb-2 inline-flex items-center gap-1 rounded-lg bg-snow px-2 py-0.5 text-[12px] font-extrabold text-ink">
              <Crown className="size-3.5" />
              Premium
            </p>
          ) : (
            <div className="mx-2 mb-2 flex items-center justify-between gap-2">
              <span className="rounded-lg bg-snow px-2 py-0.5 text-[12px] font-extrabold text-sub">Free</span>
              <Link href="/premium" onClick={() => setOpen(false)} className="inline-flex items-center gap-1 text-[13px] font-extrabold text-mango-deep no-underline hover:underline">
                <Crown className="size-3.5" />
                Premium 알아보기
              </Link>
            </div>
          )}
          <div className="border-t-2 border-line pt-2">
            {/* 경제 능력치(2026-12-02 사용자) */}
            <Link
              href="/abilities"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-[15px] font-extrabold text-ink no-underline hover:bg-snow"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 text-sub" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" />
                <path d="M12 8l3.5 2v4L12 16l-3.5-2v-4z" fill="currentColor" fillOpacity="0.35" />
              </svg>
              내 경제 능력치
            </Link>
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-[15px] font-extrabold text-ink no-underline hover:bg-snow"
            >
              <IconGear className="size-5 text-sub" />
              설정
            </Link>
            {p.admin && (
              <Link
                href="/admin"
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-[15px] font-extrabold text-ink no-underline hover:bg-snow"
              >
                <IconTrendUp className="size-5 text-sub" />
                관리자
              </Link>
            )}
            <form action={logout}>
              <button type="submit" className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[15px] font-extrabold text-orange hover:bg-snow">
                <IconLogout className="size-5" />
                로그아웃
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
