import type { SectionId } from '@maengo/core/sections';
import type { CategoryId } from '@maengo/core/categories';
import type { LinkError } from '@maengo/core/topics';
import type { Chapter, FeedbackKind, Persona, Plan, Voice } from '@maengo/core/types';

// 서버 → 클라이언트로 넘기는 화면용 데이터. 서버 전용 모듈을 끌어오지 않도록 타입만 둔다.

export interface FeedItem {
  rank: number;
  clusterId: number;
  /** 글 화면 주소의 토큰(/article/<token>, 소식 번호를 숨긴다, lib/server/share-token.ts) */
  token: string;
  /** 이 소식이 들어간 피드 날짜(YYYY-MM-DD) */
  feedDate: string;
  title: string;
  kind: 'article' | 'video';
  /** AI가 자동으로 고른 카테고리 */
  category: CategoryId;
  sourceLabel: string;
  /** 글쓴이 또는 유튜브 채널 */
  author: string;
  /** '오늘 오전 9시' 같은 작성 시각. 서버에서 KST로 만든다 */
  publishedLabel: string;
  /** 작성 시각(ISO). 브리핑 큰 제목이 하루 지난 소식을 고르지 않게 AI에 넘긴다(2026-12-19). 모르면 없음 */
  publishedAt?: string | null;
  coverage?: string;
  url: string;
  /** 유튜브 썸네일. 영상 ID를 알 수 없으면 null */
  thumbnail: string | null;
  /** 원문 대표 사진(글 소식, 2026-11-10). 상세 화면·오늘 노선·보관함 썸네일. 없으면 null·없음 */
  photo?: { url: string; source: string } | null;
  /** 어느 브리핑에서 받았는지(2026-11-10 하루 두 번): am 출근길, pm 퇴근길 */
  slot?: 'am' | 'pm';
  /** 분야 8개 중 하나(정치·경제·사회·생활/문화·IT/과학·세계·스포츠·엔터). 못 정하면 null */
  section?: string | null;
  /** 이 소식을 다룬 출처 수(대표 글 포함). 2곳 이상이면 '언론 N곳' */
  sourceCount?: number;
  /** 한 줄 요약을 읽는 데 걸리는 시간(초, 어림값). 한 줄 듣기 길이 표시 */
  shortSeconds?: number;
  /** 전체 요약을 읽는 데 걸리는 시간(초, 어림값). '자세히' 길이 표시 */
  fullSeconds?: number;
  /** 목록에 보이는 요약 */
  short: string;
  /** 상세 화면의 전체 글(문단) */
  body: string[];
  scenes?: { t: string; label: string }[];
  topicId: string;
  topicName: string;
  why: string;
}

export interface TodayData {
  date: string;
  /** 피드가 바뀌면 클라이언트 상태를 새로 시작하기 위한 키 */
  signature: string;
  /**
   * 오늘 브리핑이 오기 전(알림 시각 전)이라 대신 보여 주는 지난 브리핑(2026-12-04 사용자 '8시 10분 전이면 퇴근시간에 받은 거 그대로'). 오늘 것을 보여 주면 없다.
   * 이때 date·slot·items는 그 브리핑의 것이다. day는 받은 날('12월 3일 목요일'), nextAt은 오늘 브리핑 알림 시각(ms, 그 무렵부터 화면을 새로 그려 오늘 것으로 바꾼다)
   */
  carried?: { day: string; nextAt: number };
  greetingDate: string;
  topicNames: string[];
  readMinutes: number;
  notifyLabel: string;
  /** 하루 맹고(플랜의 하루 소식 수, plans 표) */
  dailyLimit: number;
  /** 최근 가입 선물: 가입 7일 안 회원이면 가입 시각(at), 오래됐으면 null. offer: 가입 축하 '7일 무료 체험' 팝업을 띄울지(이 기기에서 한 번, 구독한 적 없는 Free만, 2026-12-12) */
  signupGift: { amount: number; at: string; offer: boolean } | null;
  /**
   * 오늘 소식이 비었을 때 왜 비었는지. first = 가입하고 아직 한 번도 안 받았다(눌러야 받는다), waiting = 오늘 배치가 아직 안 돌았다,
   * exhausted = 토픽에서 안 본 소식을 다 썼다, scheduled = 알림 시각 전인데 대신 보여 줄 지난 브리핑도 없다(지금 받기는 2026-12-04 없앴다), arriving = 알림 시각이 돼 배송이 만드는 중,
   * building = '오늘 소식 받기'가 만드는 중(다른 탭·기기에서 눌렀거나 만드는 중에 화면을 옮겼다 돌아옴)
   */
  emptyReason: 'first' | 'scheduled' | 'arriving' | 'waiting' | 'exhausted' | 'building' | null;
  items: FeedItem[];
  read: number[];
  listened: number[];
  /** 오늘(KST) 받은 브리핑 소식(출근길·퇴근길 둘 다). 11-26~12-04엔 Free도 이 소식은 제한 없이 들었다(12-05부터 브리핑 듣기는 Premium만) */
  briefingIds: number[];
  /** 오늘 들을 수 있는 브리핑(출근길·퇴근길 따로, 키 'YYYY-MM-DD|am'). Free는 이 중 하나만 끝까지(lib/listen-free.ts, 2026-12-05) */
  briefingGroups: { key: string; ids: number[] }[];
  /** Free가 오늘 이미 듣기 시작한 브리핑(그 키), 아직 없으면 null */
  freeBriefing: string | null;
  /** 오늘(KST) 처음 들은 소식 중 브리핑 밖의 것(보관함). Free의 하루 듣기 수를 센다 */
  listenedToday: number[];
  feedback: Record<number, FeedbackKind>;
  /** 북마크한 소식(reads.starred). 보관함 거르기는 DB가 하고, 이건 글 화면 버튼과 보관함 카드 표시에 쓴다 */
  bookmarks: number[];
  /** 지금 보여 주는 브리핑(2026-11-10): 오전에 열면 출근길(am), 오후에 열면 퇴근길(pm). 퇴근길 소식이 아직 없으면 출근길 */
  slot: 'am' | 'pm';
}

export interface ProfileView {
  /** 회원 id(인앱 결제 RevenueCat app_user_id. 오늘 화면의 맹고 추가 구매 시트가 쓴다) */
  id: string;
  displayName: string | null;
  provider: 'apple' | 'google';
  email: string | null;
  avatarUrl: string | null;
  /** 데모 계정으로 들어왔는지(애플 연동 전) */
  demo: boolean;
  plan: Plan;
  audio: boolean;
  /** audio가 없을 때 하루에 '이 글 듣기'로 들을 수 있는 소식 수(Free 1). audio면 0 */
  dailyListens: number;
  dailyItems: number;
  /** 맹고 추가 구매를 할 수 있는지(plans 표) */
  canBuyMaengo: boolean;
  persona: Persona;
  voice: Voice;
  autoNext: boolean;
  skipRead: boolean;
  /** 재생 속도. 플레이어·글 하나 듣기의 처음 속도 */
  playbackRate: number;
  aiProvider: 'dummy' | 'gemini';
  /** 관리자(/admin)에 들어갈 수 있는지(lib/server/admin.ts isAdmin: ADMIN_EMAILS의 이메일, 로컬은 데모 계정). 계정 메뉴에 '관리자'를 보인다 */
  admin: boolean;
  /** 가입 24시간 안인지(퇴근길 앵커 브리핑도 끝까지, core/briefing-script firstDayOf). 화면을 그릴 때 정한다 */
  firstDay?: boolean;
  /** 맹고 앱을 연 적이 있는지(앱 안이면 늘 true). 웹의 앱 받기 안내를 숨긴다(lib/app-install.ts). (app) 레이아웃이 채운다 */
  usesApp?: boolean;
}

export interface EpisodeData {
  date: string;
  persona: Persona;
  voice: Voice;
  audioUrl: string;
  /** 음성이 다 만들어져 있는지. false면 chapters·durationMs는 어림값이고, audioUrl을 열 때 음성을 만든다 */
  ready: boolean;
  durationMs: number;
  chapters: Chapter[];
  /** 음성을 이미 만든 소식(2026-12-04: 플레이어가 몰라서 이미 만든 소식에도 '다듬고 있어요' 안내가 끼어 2~4초 늦게 시작했다) */
  readyIds?: number[];
}

export interface LibraryEntry {
  clusterId: number;
  /** 글 화면 주소의 토큰(/article/<token>) */
  token: string;
  feedDate: string;
  title: string;
  short: string;
  kind: 'article' | 'video';
  category: CategoryId;
  sourceLabel: string;
  author: string;
  publishedLabel: string;
  read: boolean;
  listened: boolean;
  /** 원문 대표 사진 주소(2026-11-10 보관함 썸네일). 없으면 null */
  photo?: { url: string; source: string } | null;
  /** 분야 8개 중 하나. 못 정하면 null */
  section?: string | null;
  /** 그날 브리핑 이슈 분석의 큰 숫자(그 이슈의 첫 소식에만, 보관함 소식 탭 숫자 줄). 없으면 null */
  figure?: { value: string; label: string } | null;
}

/** 보관함 거르기: 안 읽은 소식만(2026-10-15 '읽음' 칸은 뺌) */
export type LibraryReadFilter = 'unread';

export interface LibraryData {
  /** 지금까지 받은 소식 전체 수 */
  total: number;
  /** 분야·읽음·북마크로 거른 뒤의 수 */
  filteredTotal: number;
  page: number;
  pageCount: number;
  /** 분야 거르기(주소의 ?section=, 2026-11-10 글 종류 대신 분야 8개). null이면 전체 */
  section: SectionId | null;
  /** 읽음 거르기(주소의 ?read=). null이면 전체 */
  readFilter: LibraryReadFilter | null;
  /** 북마크한 소식만(주소의 ?bookmark=1). 안 읽음·카테고리와 같이 걸 수 있다 */
  bookmark: boolean;
  /** 검색어(주소의 ?q=, 제목·요약·출처). null이면 검색 안 함 */
  query: string | null;
  /** 검색어에 맞는 소식 수(검색 안 하면 total과 같다) */
  matchedTotal: number;
  /** 지금 카테고리 안에서 전체·안 읽음 수(들은 것도 읽음) */
  readCounts: { all: number; unread: number };
  /** 지금 카테고리 안에서 북마크한 소식 수 */
  bookmarkCount: number;
  /** 골라 듣기 '전체': 지금 거른 소식 전부(모든 쪽, 최신순). 안 읽은 것만 고르려면 '안 읽음'으로 거른 뒤 전체 */
  pickIds: number[];
  /** 받은 소식에 있는 분야와 개수(분야 순서대로) */
  sections: { id: SectionId; label: string; count: number }[];
  /** 이 페이지의 소식을 피드 날짜별로 묶은 것 */
  groups: { date: string; label: string; entries: LibraryEntry[] }[];
}

/** 관심 토픽 고치기 결과(설정 화면 안내 문구) */
/** 관심사 고치기 결과. ok는 들어감(message는 한도로 일부만 들어갔을 때만), warn은 막힘. 성공 안내 문구는 없다(목록에 보인다) */
export type TopicResult = { tone: 'ok' | 'warn'; message: string; /** 막힌 까닭(온보딩이 알맞은 안내를 고른다, 링크는 분석 이벤트에 남긴다) */ code?: 'adult' | LinkError };

export interface UserTopic {
  /** 내 키워드(예전 '기타', 목록에 없어 직접 적은 관심사)인지 */
  custom?: boolean;
  /** 내 관심 링크(토픽 's-<sources.id>')인지 */
  link?: boolean;
  id: string;
  name: string;
}

/** 설정 > 내 관심 링크 칸 하나에 든 링크 */
export interface LinkView {
  /** 토픽 id('s-<sources.id>'). 빼기는 이 id로 */
  id: string;
  /** 칸 번호(1부터). 설정 화면의 인풋박스 자리 */
  slot: number;
  name: string;
  /** 사용자가 넣은 사이트 주소(목록에서 여는 곳) */
  siteUrl: string;
  /** '3일 전' 같은 마지막 글 시점. 모르면 null */
  lastItemLabel: string | null;
  /** 최근 수집이 계속 실패하는지(설정 목록에 알린다) */
  failing: boolean;
}

/** 설정 > 관심사: 관심 분야와 그 아래 상세 관심사 */
export interface TopicGroupView {
  id: string;
  name: string;
  picked: boolean;
  details: { id: string; name: string; picked: boolean }[];
}
