"use client";

import { useProfile } from "@/components/providers/ProfileProvider";
import { AccountMenu } from "./AccountMenu";
import { HomeLink } from "./HomeLink";
import { NotificationBell } from "./NotificationBell";

/**
 * 모바일 위쪽 막대: 로고 + 머리말 + 오른쪽 계정 메뉴(프로필 사진, Premium이면 왕관).
 * 메뉴는 아래 메뉴(BottomNav)로 내렸고 ☰ 서랍은 없앴다(2026-11-26 사용자). 프로필 사진은 그대로 둔다(같은 날 사용자: 프로필이 안 보인다).
 * 출석 도장 자리 셋(2026-12-19 사용자 시안 D2 '헤더 안 도장' 고름, components/abilities/StampToast.tsx가 도장이 올 때만 여기에 그린다):
 * 종 왼쪽 마크 자리(크기 0이라 막대 배치를 밀지 않는다), 막대 바로 밑 점수 자리(화면 내용을 밀지 않고 위에 겹친다, 누를 수 없다),
 * 막대 안 왼쪽 한 줄 자리('2일 더 들으면 라이트 맹고로 익어요'가 로고 자리를 잠깐 덮는다. 막대 밑에 두면 남색 머리의 큰 제목과 겹친다).
 * 한 줄 자리의 오른쪽 끝(150px)은 도장 왼쪽 끝, 점수 자리의 오른쪽 여백(StampToast의 84px)은 도장 가운데에 맞춘 값이라
 * 종·계정 버튼(각 44px)·오른쪽 여백 8px을 바꾸면 같이 본다
 */
export function TopBar() {
  const premium = useProfile().plan === "plus";
  return (
    <header data-topbar className="sticky top-0 z-20 border-b border-line bg-paper pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="relative mx-auto flex min-h-14 max-w-[640px] items-center gap-1 pl-5 pr-2">
        {/* 머리말 '맹고 | 경제 뉴스 브리핑'(2026-12-10 사용자 'AI 앵커 경제 뉴스 브리핑 -> 경제 뉴스 브리핑 이거로 바꿔'. 같은 날 가입 흐름 점검에서 스토어 제목 앞부분 'AI 앵커 경제 뉴스 브리핑'으로 했었다). 11-29~12-10엔 '오늘 경제 핵심 요약'(사용자 '이제 오늘 뉴스가 아니고 오늘 경제 핵심 요약이야'), 그 전엔 '오늘 뉴스 핵심 요약' */}
        <HomeLink className="flex min-w-0 items-center gap-2.5 no-underline">
          {/* Premium이면 유튜브처럼 맹고 옆에 작게 'Premium'(2026-12-03 사용자) */}
          <span className="flex shrink-0 items-start gap-1">
            <span className="text-[21px] font-bold tracking-[-0.035em] text-ink">맹고</span>
            {premium && <span className="pt-[3px] text-[12px] font-black tracking-[-0.01em] premium-gold">Premium</span>}
          </span>
          <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-line-dark" />
          <span className="truncate text-[15px] font-medium tracking-[-0.02em] text-sub">경제 뉴스 브리핑</span>
        </HomeLink>
        {/* 받은 알림 종(2026-12-02 사용자) + 계정 메뉴 */}
        <div className="ml-auto flex items-center">
          <span data-stamp-mark className="relative size-0 shrink-0" />
          <NotificationBell />
          <AccountMenu placement="down" />
        </div>
        <span data-stamp-line className="pointer-events-none absolute inset-y-0 left-0 right-[150px]" />
      </div>
      <div data-stamp-note className="pointer-events-none absolute inset-x-0 top-[calc(100%+1px)]" />
    </header>
  );
}
