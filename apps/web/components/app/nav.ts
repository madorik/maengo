import { IconArchive, IconBars, IconCalendar, IconHash, IconHome, IconLink, IconWon } from "@/components/icons";
import { KEYWORDS_PAGE_NAME, SHOW_INTEREST_PICKERS, SHOW_KEYWORDS_PAGE } from "@/lib/interest-ui";

/**
 * 2026-12-26 사용자 '메뉴명은 일정으로 바꿔': 리포트 칸 이름을 '일정'으로(주소 /report는 그대로), 화면·알림 이름은 '이번 주 경제 일정'. 아래 옛 기록의 '리포트'가 이 칸이다.
 * 2026-12-26 사용자 시안 1안: 둘째 칸에 증시(/market)를 더해 네 칸(브리핑·증시·리포트·보관함).
 * 아래 메뉴 세 칸(2026-11-26 사용자 '메뉴를 밑으로 내리자', 2026-11-25 6안): 브리핑·리포트·보관함.
 * 2026-12-25 사용자 '출석체크 능력치 같은 강점과 거리가 먼 건 제거해': 넷째 칸 능력치를 없앴다.
 * 2026-12-09 사용자 '리포트 메뉴를 두번째로 옮겨. 브리핑 다음으로'(그 전엔 브리핑·보관함·리포트·능력치).
 * 2026-12-03 사용자 '설정 메뉴를 하단에서 제거하고 능력치 메뉴를 그 위치로': 설정은 위쪽 프로필(계정 메뉴)에서 들어간다.
 * 모바일은 아래 둥근 막대(BottomNav), 데스크톱은 왼쪽 메뉴(SideNav). 예전 모바일의 ☰ 왼쪽 서랍과 위쪽 프로필 사진(계정 메뉴)은 없앴다.
 * 리포트 칸은 주간 리포트(/report)다. 6안의 이름은 '리서치'였는데 2026-11-26 사용자가 '리포트'로 바꿨다.
 * 설정(/settings)에 계정 정보·로그아웃·내 관심 키워드가 있다(계정 메뉴에서).
 * 플레이리스트는 메뉴에 넣지 않는다(2026-11-26 사용자). 보관함 '골라 듣기' → '플레이리스트에 담기'로 들어가고, 그 화면에선 보관함 칸이 켜진다.
 */
export const NAV = [
  // 6안의 '홈'을 2026-11-26 사용자가 '브리핑'으로 바꿨다(출근길·퇴근길 브리핑 화면이라. '오늘'을 거쳐 정함)
  { href: "/today", label: "브리핑", Icon: IconHome },
  { href: "/market", label: "증시", Icon: IconBars },
  { href: "/report", label: "일정", Icon: IconCalendar },
  // 보관함은 북마크만이 아니라 받은 소식 전부가 모이는 곳이라 보관 상자 아이콘(2026-11-26 사용자)
  { href: "/library", label: "보관함", Icon: IconArchive },
] as const;

/** 아래 메뉴 칸이 아닌 화면이 어느 칸에 속하는지(그 칸을 켠다) */
const NAV_PARENT: Record<string, string> = {
  "/playlist": "/library",
};

/** 좌우로 밀어 옮기는 탭(앱): 아래 메뉴 칸 그대로(브리핑·리포트·보관함) */
export const SWIPE_TABS = NAV;

/** 데스크톱 왼쪽 메뉴 아래쪽 링크(모바일은 설정 안에서 들어간다). 요금은 Premium이면 뺀다(NavLinks).
 *  내 관심 키워드 화면은 보일 것이 있을 때만(2026-12-08 내 관심 링크도 화면에서 뺌, lib/interest-ui.ts) */
export const NAV_MORE = [
  ...(SHOW_KEYWORDS_PAGE ? [{ href: "/keywords", label: KEYWORDS_PAGE_NAME, Icon: SHOW_INTEREST_PICKERS ? IconHash : IconLink }] : []),
  { href: "/premium", label: "요금", Icon: IconWon },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** 지금 주소에서 켤 아래 메뉴 칸 */
export function currentTab(pathname: string): string | undefined {
  const own = NAV.find((n) => under(pathname, n.href));
  if (own) return own.href;
  const parent = Object.keys(NAV_PARENT).find((p) => under(pathname, p));
  return parent ? NAV_PARENT[parent] : undefined;
}

/** 데스크톱 왼쪽 메뉴에서 켤 줄: 아래쪽 링크 화면(내 관심 키워드·요금)이면 그 줄, 아니면 속한 칸 */
export function currentLink(pathname: string): string | undefined {
  return NAV_MORE.find((m) => under(pathname, m.href))?.href ?? currentTab(pathname);
}
