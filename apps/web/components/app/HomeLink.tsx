"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * 메뉴 화면 위쪽(모바일 TopBar)·왼쪽(데스크톱 SideNav)의 맹고 로고(2026-11-11).
 * 예전엔 소개(/)로 갔는데, 앱은 소개 대신 서버가 /today로 되돌려 보내서(proxy.ts) 오늘 화면을 처음부터 다시 그리느라 오래 걸렸다.
 * 이제 오늘 소식으로 간다. 이미 오늘 화면이면 다시 불러오지 않고 맨 위로만 올린다.
 * 이름은 보이는 글('맹고 경제 뉴스 브리핑') 뒤에 '오늘 소식'을 붙인다(2026-12-19 점검: aria-label '오늘 소식'만 있어 보이는 글과 달라 '맹고'라고 말해 누르는 음성 조작이 안 됐다, WCAG 2.5.3)
 */
export function HomeLink({ className, children }: { className: string; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <Link
      href="/today"
      className={className}
      onClick={(e) => {
        if (pathname !== "/today") return;
        e.preventDefault();
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    >
      {children}
      <span className="sr-only">, 오늘 소식</span>
    </Link>
  );
}
