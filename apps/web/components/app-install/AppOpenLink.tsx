"use client";

import { usePathname } from "next/navigation";
import { track } from "@/lib/analytics";
import { appScreenOf, installHref, mobileOsOf, openAppOrInstall } from "@/lib/app-install";

/**
 * 휴대폰 웹의 앱 버튼(2026-12-01 사용자 '앱이 아니라 모바일 웹에서 로그인한 경우 앱을 열어 주던가, 앱이 없으면 앱 다운로드 페이지로').
 * 휴대폰에서 누르면 앱이 있으면 지금 보던 화면을 앱에서 열고, 없으면 스토어로(lib/app-install.ts openAppOrInstall).
 * 주소는 앱 받기(/go/app)라 스크립트가 없거나 PC면 그대로 스토어·앱 받기로 간다.
 * installed: 앱을 연 적 있는 회원(ProfileProvider usesApp). iPhone은 이때만 앱 주소를 연다. path: 앱에서 열 화면(없으면 지금 보던 화면)
 */
export function AppOpenLink({ where, installed = false, path, className, children }: { where: string; installed?: boolean; path?: string; className?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <a
      href={installHref(where)}
      onClick={(e) => {
        if (!mobileOsOf(navigator.userAgent)) {
          track("app_install_click", { where });
          return;
        }
        e.preventDefault();
        const opened = openAppOrInstall({ where, path: appScreenOf(path ?? pathname), installed });
        track("app_install_click", { where, kind: opened ? "app" : "store" });
      }}
      className={className}
    >
      {children}
    </a>
  );
}
