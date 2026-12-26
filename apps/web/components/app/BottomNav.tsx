"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { currentTab, NAV } from "./nav";

/**
 * 모바일 아래 메뉴(2026-11-26 사용자 '메뉴를 밑으로 내리자', 6안): 윗모서리가 둥근 흰 막대에 브리핑·리포트·보관함(nav.ts NAV 순서, 2026-12-25 능력치 칸을 없애 세 칸).
 * 지금 칸은 망고 알약 위 남색 아이콘 + 굵은 글자, 나머지는 회색. 데스크톱은 왼쪽 메뉴(SideNav)라 숨긴다.
 * 리포트 칸의 왕관은 뺐다(2026-12-01 사용자: 리포트 메뉴명에 왕관 아이콘 없애 줘. Free도 이번 주 리포트를 받는다. 화면 제목 앞 왕관은 그대로)
 * 2026-12-26 증시 칸을 더해 네 칸.
 * data-tabbar가 있으면 globals.css가 --tabbar-h를 잡아 떠 있는 플레이어·알림·고르기 막대가 그 위로 올라간다
 * 리포트·보관함은 내용까지 미리 받아 둔다(prefetch, 5분). 2026-12-09 사용자 '리포트는 이미 만들어놓은거 아냐? 로딩 왜케 느려?' →
 * '그럼 보관함도 마찬가지아냐? 하루에 2번 바뀌잖아': 서버는 평균 0.2초대인데 기본 미리 받기는 뼈대(loading.tsx)까지만이라
 * 누를 때마다 로딩 화면을 띄우고 서버를 다녀왔다(미들웨어·통신 포함 0.5~1.5초). 둘 다 하루 두 번(리포트는 한 주) 바뀌고 그리는 값이 싸서 미리 받는다.
 * 오늘 화면은 무거워서(P75 0.75초) 기본 그대로.
 * 미리 받은 것이 낡지 않게: 결과 알림을 바꾸면 router.refresh()로 받아 둔 것을 비우고(ResultFollowButton),
 * 보관함의 읽음·들음은 이 화면에서 읽고 들은 것을 겹쳐 보인다(BriefingArchive heardOf, LibraryCards consumed)
 */
/** 내용까지 미리 받는 칸 */
const FULL_PREFETCH = new Set(["/report", "/library"]);

export function BottomNav() {
  const tab = currentTab(usePathname());
  return (
    <nav
      data-tabbar
      aria-label="주 메뉴"
      className="fixed inset-x-0 bottom-0 z-30 rounded-t-[24px] border-t border-line bg-paper pb-[max(10px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_24px_rgb(31_35_64/0.06)] lg:hidden dark:shadow-[0_-6px_24px_rgb(0_0_0/0.4)]"
    >
      <div className="mx-auto grid max-w-[640px] grid-cols-4 px-3">
        {NAV.map(({ href, label, Icon }) => {
          const on = tab === href;
          return (
            <Link
              key={href}
              href={href}
              prefetch={FULL_PREFETCH.has(href) ? true : "auto"}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 text-[12px] tracking-[-0.01em] no-underline ${on ? "font-extrabold text-ink" : "font-semibold text-sub"}`}
            >
              <span className={`flex h-[30px] w-14 items-center justify-center rounded-full transition-colors duration-150 ${on ? "bg-mango text-[#1F2340]" : ""}`}>
                <Icon className={`size-[22px] ${on ? "[stroke-width:2.2]" : ""}`} />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
