// 관심사 고르는 칸을 화면에서 감춘다(2026-11-29 사용자: '관심사 고르는 칸 자체를 숨겨둬. 내 관심 링크는 냅둬. 일단 UI에서만 숨김 처리해').
// 맹고가 경제·부동산만 다루게 되어(core/sections.ts FOCUS_SECTIONS) 고를 것이 없다. 서버 코드·데이터(관심 분야·내 키워드 비중)는 그대로 두고 화면만 감춘다.
// 감추는 곳: 내 관심 키워드 화면의 '관심 분야'·'내 키워드'(화면 이름은 '내 관심 링크'로), 설정의 그 화면 줄 이름, 오늘 화면 관심사 칩 옆 '바꾸기', 메뉴 이름.
// 다시 보이려면 true로
export const SHOW_INTEREST_PICKERS = false;

// 내 관심 링크(블로그·사이트·유튜브 주소 넣기)도 화면에서 뺀다(2026-12-08 사용자 '내 관심링크 설정 기능은 ui에서 제거해').
// 서버 코드·데이터(넣어 둔 링크, 링크 출처 소식 모으기)는 그대로 두고 들어가는 곳만 닫는다: 설정의 관심 링크 줄, 데스크톱 왼쪽 메뉴, /keywords(설정으로 보낸다).
// 다시 보이려면 true로
export const SHOW_INTEREST_LINKS = false;

/** 내 관심 키워드 화면(/keywords)에 보일 것이 있는지. 둘 다 감추면 그 화면과 들어가는 곳을 모두 닫는다 */
export const SHOW_KEYWORDS_PAGE = SHOW_INTEREST_PICKERS || SHOW_INTEREST_LINKS;

/** 내 관심 키워드 화면(/keywords)의 이름: 관심사 칸을 감추면 내 관심 링크만 남는다 */
export const KEYWORDS_PAGE_NAME = SHOW_INTEREST_PICKERS ? "내 관심 키워드" : "내 관심 링크";
