// 사이트 공통 정보(SEO). 제목·설명·주소를 한곳에서 관리한다.
import { BRIEFING_TIMES, notifyTimeLabel } from "@maengo/core/kst";
import { DEFAULT_SITE_ORIGIN, REPORT_OPENAI_FROM } from "@maengo/core/site";
import type { Metadata } from "next";
import { withBase } from "./base-path";

// 화면 문구는 '소식'. 검색용(제목·키워드)에는 '뉴스 요약' 같은 검색어를 쓴다(2026-11-08 사용자 결정, 맹고-문서/검색-노출.md).
// 대상은 출퇴근하는 30~50대 직장인(2026-11-10) → 재테크하는 직장인(2026-11-12, 맹고-문서/타겟.md). 2026-11-29부터 경제·부동산만 다루고 대표 문구는 '오늘 경제 핵심 요약'(사용자 '이제 오늘 뉴스가 아니고 오늘 경제 핵심 요약이야').
// 핵심: 관심 분야 소식 요약 + 그 소식이 내게 미칠 영향. 보이는 문구엔 재테크·주식·부동산을 대놓고 쓰지 않는다(아래 키워드 칸만, 2026-11-12 사용자).
export const SITE_NAME = "맹고";
/** 영문 이름. 검색·AI가 '망고'와 헷갈리지 않게 구조화 데이터에 같이 적는다 */
export const SITE_NAME_EN = "Maengo";
// 스토어 제목과 같은 말로(2026-11-29 사용자 'og도 수정해야 해'). 2026-12-07 스토어 제목이 앵커 판으로 바뀌어 같이 바꿨다(사용자 '소개 페이지도 개편된 앱 정보로').
// 11-29~12-07엔 '맹고 - 오늘 경제 핵심 요약, 출퇴근길 듣기', 그 전엔 '맹고 - 내 관심 분야 소식, 오늘 뉴스(경제) 핵심 요약'
export const SITE_TITLE = "맹고 - AI 앵커 경제 뉴스 브리핑, 출퇴근길 듣기";
/** 맹고가 무엇인지 한 문장으로. 소개 첫 화면·자주 묻는 질문·llms.txt가 같은 말을 쓴다 */
/** 2026-11-10 개편: 관심사를 고르는 앱이 아니라 맹고가 읽고 듣는 소식에 맞춰 골라 주는 앱. 2026-11-12: 핵심(내게 미칠 영향)을 넣음 */
/** 2026-12-07 앵커 판(스토어 전체 설명 첫 줄과 같은 말). 그 전엔 '맹고는 오늘 경제 뉴스의 핵심만 AI가 골라 요약하고, 출근길·퇴근길에 읽어 주는 앱이에요.' */
export const SITE_DEFINITION = "맹고는 오늘의 경제 뉴스를 AI 앵커가 브리핑해 주는 앱이에요. 출근길·퇴근길 하루 두 번, 핵심만 요약해 귀로 들려 드려요.";
/** 브리핑이 오는 시각 글('아침 7시 10분'·'오후 5시 10분'). 2026-12-01부터 고정(core/kst BRIEFING_TIMES). 소개·FAQ·llms.txt가 같은 말을 쓴다 */
export const BRIEFING_AM_LABEL = notifyTimeLabel(BRIEFING_TIMES.am);
export const BRIEFING_PM_LABEL = notifyTimeLabel(BRIEFING_TIMES.pm);
/** 2026-12-01 SEO 점검: 124자라 모바일 검색 결과에서 잘렸다 → 80자 안팎, 고정 시각을 넣었다. 2026-12-07 앵커 판으로(제목과 같은 말을 앞에) */
export const SITE_DESCRIPTION = `AI 앵커 경제 뉴스 브리핑, 출퇴근길 듣기. 경제 뉴스의 핵심과 나한테 미칠 영향을 매일 ${BRIEFING_AM_LABEL}·${BRIEFING_PM_LABEL}에 앵커가 전해 드려요.`;
// 2026-11-12 재테크하는 직장인: 검색어 칸이라 경제·주식·금리·환율·부동산을 써도 된다(화면엔 안 보인다).
// 2026-12-12 검색 노출 점검: 지금 맹고와 다른 말(관심 분야·코인·맞춤 뉴스)을 빼고, 네이버 서치어드바이저에 실제로 들어온 검색어(출근길브리핑·아침 뉴스 브리핑앱·앵커 앱)를 넣었다
export const SITE_KEYWORDS = [
  "맹고",
  "맹고 앱",
  "Maengo",
  "AI 앵커 경제 뉴스",
  "경제 뉴스 브리핑 앱",
  "경제 뉴스 듣기",
  "경제 뉴스 요약",
  "주식 뉴스 요약",
  "재테크 뉴스",
  "금리 뉴스",
  "환율 뉴스",
  "증시 뉴스",
  "미국 주식 뉴스",
  "증시 브리핑",
  "직장인 재테크",
  "출근길 경제 뉴스",
  "출근길 브리핑",
  "아침 뉴스 브리핑",
  "출근길 뉴스 듣기",
  "뉴스 읽어주는 앱",
  "뉴스 요약",
  "AI 뉴스 요약",
  "오디오 브리핑",
  "출퇴근길 브리핑",
];
/**
 * 공유 카드 이미지(app/opengraph-image.tsx). 페이지가 openGraph를 따로 주면 파일 이미지를 물려받지 못해서 직접 넣는다.
 * 주소는 메타데이터를 그릴 때 만든다(siteUrl()이 환경 변수를 읽는다)
 */
export function ogImages() {
  return [{ url: appUrl("/opengraph-image"), width: 1200, height: 630, alt: SITE_TITLE }];
}
/**
 * 공개 페이지(문의·약관·처리방침·계정 삭제·앱 받기)의 메타데이터. 제목·설명·대표 주소와 공유 카드(og·twitter)를 그 페이지 것으로 준다.
 * 2026-12-01 SEO 점검: layout의 og(소개 페이지 주소·제목)를 물려받아 og:url이 canonical과 달랐고 설명도 소개 문구와 같았다
 */
export function pageMetadata(o: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  const url = appUrl(o.path);
  const full = `${o.title} | ${SITE_NAME}`;
  return {
    title: o.title,
    description: o.description,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_NAME, title: full, description: o.description, url, images: ogImages() },
    twitter: { card: "summary_large_image", title: full, description: o.description },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
/** 처음 구독하는 회원의 무료 체험 일수(App Store·Google Play 상품 설정과 같게, 앱은 스토어 값을 쓴다). 소개·FAQ·llms.txt 글에만 쓴다 */
export const TRIAL_DAYS = 7;
/** 소개 페이지 문구를 바꾼 날. 사이트맵 lastmod로 나간다(빌드 시각을 쓰면 배포마다 모두 '바뀜'이 돼 검색엔진이 믿지 않는다) */
export const LANDING_UPDATED_ON = "2026-12-12";

/**
 * 다른 이름. 검색·AI가 과일 '망고'(Mango)나 비슷한 이름의 다른 서비스와 헷갈리지 않게 구조화 데이터에 같이 적는다
 * (2026-11-06 검색해 보니 '맹고'로 Mango AI·마고가 먼저 나왔다)
 */
export const SITE_ALT_NAMES = [SITE_NAME_EN, "맹고 앱", "Maengo app"];

// ---- 앱 스토어 ----
/** App Store 앱 id(iOS 1.3.0, 2026-11-06 한국 출시). 사파리 '앱 열기' 배너·구조화 데이터·소개 페이지 링크에 쓴다 */
export const APP_STORE_ID = "6821451147";
export const APP_STORE_URL = `https://apps.apple.com/kr/app/id${APP_STORE_ID}`;
/** Google Play 주소(Android 1.3.0, 2026-11-07 출시. 31개국). 바꾸면 apps/company(index.html JSON-LD·llms.txt)도 같이 고친다 */
export const PLAY_STORE_URL: string | null = "https://play.google.com/store/apps/details?id=kr.maengo.app";
/**
 * 스토어 리뷰 쓰기 주소(설정 > 앱 정보 '맹고 평가하기'). iOS 앱은 App Store 앱의 리뷰 쓰기 화면을 바로 연다(itms-apps는 웹뷰가 시스템으로 넘긴다).
 * 안드로이드 앱은 Play가 공개된 뒤에만. 웹은 App Store 리뷰 쓰기 페이지
 */
export function storeReviewUrl(platform: "ios" | "android" | null): string | null {
  // 안드로이드 앱은 Play 스토어 앱으로 연다(market:은 웹뷰가 시스템으로 넘긴다)
  if (platform === "android") return PLAY_STORE_URL ? "market://details?id=kr.maengo.app" : null;
  if (platform === "ios") return `itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;
  return `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;
}
/**
 * 안드로이드 최신 버전(설정 > 앱 정보 '최신으로 업데이트하기', 2026-12-03). Play는 공개 조회 주소가 없어서 운영 트랙 출시가 끝나면 손으로 올린다
 * (apps/mobile/scripts/store/README.md 출시 순서). iOS는 App Store 조회(app/api/app-version)로 바로 안다.
 * 2026-12-10 1.4.4(versionCode 14) 운영 출시 completed를 Play API로 확인하고 1.4.0에서 올렸다
 */
export const ANDROID_LATEST_VERSION = "1.4.4";
/** 스토어 앱의 맹고 페이지(업데이트 버튼). 웹뷰가 market:·itms-apps:를 시스템으로 넘긴다 */
export function storeAppUrl(platform: "ios" | "android"): string {
  return platform === "android" ? "market://details?id=kr.maengo.app" : `itms-apps://apps.apple.com/app/id${APP_STORE_ID}`;
}
/** 디스콰이엇 맹고 제품 페이지(2026-12-07 개편판). 구조화 데이터 sameAs에만 쓴다 */
export const DISQUIET_URL = "https://disquiet.io/products/morning-and-evening-news-go";
/**
 * 구조화 데이터 sameAs·운영체제. 2026-12-12 검색 노출 점검: 스토어 둘에 디스콰이엇 제품 페이지를 더해 검색엔진이 '맹고'를 한 앱으로 묶게 한다
 * (네이버가 '맹고 앱'을 '망고앱'으로 고쳐 검색했다). 바꾸면 apps/company/index.html의 SoftwareApplication sameAs도 같이 고친다
 */
export const STORE_URLS = [APP_STORE_URL, PLAY_STORE_URL].filter((u): u is string => !!u);
export const APP_SAME_AS = [...STORE_URLS, DISQUIET_URL];
export const APP_OPERATING_SYSTEMS = ["Web", "iOS", ...(PLAY_STORE_URL ? ["Android"] : [])].join(", ");

// ---- 운영사(와타랩스) ----
export const COMPANY_NAME = "와타랩스";
export const COMPANY_NAME_EN = "WataLabs";
/** 와타랩스 네이버 블로그(맹고 소개·경제 분석 글). 운영사 구조화 데이터 sameAs로 회사와 잇는다(2026-12-12). apps/company/index.html의 Organization sameAs와 같게 둔다 */
export const COMPANY_BLOG_URL = "https://blog.naver.com/nomad-rich";

/** 회사 사이트 주소(https://watalabs.com/) */
export function companyUrl(): string {
  return new URL("/", siteUrl()).toString();
}

/** 구조화 데이터에서 운영사를 가리키는 id. 회사 사이트(apps/company/index.html)의 Organization과 같은 값이다 */
export function organizationId(): string {
  return `${companyUrl()}#organization`;
}

/** 운영사 구조화 데이터(schema.org Organization). 회사 사이트에 같은 내용이 있고, 맹고 페이지는 @id로 잇는다 */
export function organizationJsonLd() {
  return {
    "@type": "Organization",
    "@id": organizationId(),
    name: COMPANY_NAME,
    alternateName: COMPANY_NAME_EN,
    url: companyUrl(),
    logo: new URL("/apple-touch-icon.png", siteUrl()).toString(),
    email: SUPPORT_EMAIL,
    sameAs: [COMPANY_BLOG_URL],
  };
}


// ---- 약관·개인정보 처리방침 ----
/** 약관·처리방침의 운영자(개인사업자 와타랩스, 2026-10-28 등록) */
export const OPERATOR_NAME = COMPANY_NAME;
/** 대표자이자 개인정보 보호책임자 */
export const CEO_NAME = "정민균";

/**
 * 사업자 정보(전자상거래법 표시 의무). 맹고 바닥·약관 페이지·설정 > 앱 정보·회사 사이트(apps/company/index.html) 바닥에 나온다.
 * 빈 값은 그 줄을 숨긴다. 통신판매업은 2026-11-02 서초구청 신고(신고증 발급), 번호가 있으면 공정위 사업자정보 확인 링크도 붙는다.
 * 회사 사이트는 정적 HTML이라 바꾸면 거기도 고친다.
 */
export const BUSINESS = {
  regNo: "422-17-02792",
  mailOrderNo: "제2026-서울서초-3688호",
  address: "서울특별시 서초구 방배로 141, 4층 415-47호(방배동, 텔콤빌딩 내방)",
  phone: "010-2809-7499",
};

/** 공정위 사업자정보 공개 페이지. 통신판매업 신고가 끝나야 내용이 나온다 */
export const businessCheckUrl = () => `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${BUSINESS.regNo.replaceAll("-", "")}`;
/** 문의·개인정보 요청 메일(문의 전용으로 새로 만든 주소). 문의하기 양식(/contact)도 이 주소로 보낸다. 비어 있으면 운영에서 약관·개인정보 처리방침 페이지를 숨긴다(404) */
export const SUPPORT_EMAIL = "watalabs.help@gmail.com";
/**
 * 이용약관·개인정보 처리방침 시행일. 2026-11-06 영업 시작에 맞춰 이 날로 하고 그 전 개정 이력은 지웠다(사용자 결정).
 * 이 뒤로 내용을 바꾸면 날짜도 바꾸고 약관 페이지 부칙 아래에 개정 이력을 다시 단다. 앱 안 팝업 공지는 하지 않는다(2026-10-18 사용자 결정)
 */
// 2026-12-01 약관 개정(경제·부동산만, 브리핑 시각 고정, 이번 주 리포트·딥리서치·결과 알림·이자 계산기). 유료 회원이 없어 바로 시행(사용자)
// 2026-12-02 '더 보기' 30개 상한 없앰(제6조의2). 회원에게 유리해 바로 시행
// 2026-12-08 '지금 받기' 문장 뺌(제6조의2, 기능은 12-04에 없앰, 사용자 '약관 고쳐')
// 2026-12-24 다루는 소식에서 부동산 뺌(제2조·제5조, 사용자 '부동산 빼줘' → '다른 곳에 부동산만 뺀 버전으로 연관있는곳에 문구 수정해줘')
export const LEGAL_EFFECTIVE_ON = "2026-12-24";
/** "2026-11-17" → "2026년 11월 17일" */
export const koDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};
export const LEGAL_EFFECTIVE_DATE = koDate(LEGAL_EFFECTIVE_ON);
/**
 * 개인정보 처리방침만의 시행일(2026-11-10부터 약관과 나눔). 처리방침 12조에 '시행 7일 전부터 서비스 안에 알린다'고 했으므로
 * 고친 날(PRIVACY_UPDATED_ON)에 올리고 7일 뒤를 시행일로 한다. 시행일 전에는 처리방침 맨 위에 바뀌는 점 안내가 보인다
 */
// 2026-11-11: 내 맞춤 정보·오늘의 흐름을 더하며 11-17 예정판(Google 신호)과 합쳐 바로 시행(사용자 결정: 실사용자가 거의 없어 7일 알림 없이)
// 2026-11-14 운영 배포: 오늘의 흐름·맹고 AI를 OpenAI(gpt-6-luna)로 만들며 OpenAI 국외 이전·요즘 신경 쓰는 경제 부문·하는 일을 더한 판.
//   처음엔 7일 뒤(11-21) 시행으로 냈다가 같은 날 사용자 '바로 시행해'로 11-14 바로 시행(11-11처럼). 시행일부터 OpenAI로 보낸다(lib/server/openai.ts openAiKey)
// 2026-11-25: 주간 리포트도 OpenAI(gpt-6-luna)로 만들며 OpenAI에 맡기는 일에 주간 리포트를 더한 판. 이번엔 7일 알림을 지켜 12-02 시행
//   (시행일은 리포트가 OpenAI로 바뀌는 날과 같다: packages/core/src/site.ts REPORT_OPENAI_FROM)
export const PRIVACY_UPDATED_ON = "2026-11-25";
export const PRIVACY_EFFECTIVE_ON = REPORT_OPENAI_FROM;
export const PRIVACY_PREVIOUS_ON = "2026-11-14";
/** 오늘의 흐름·맹고 AI를 OpenAI로 보내기 시작한 날(2026-11-14 시행 방침). 처리방침 시행일과 나눴다(2026-11-25: 다음 판이 12-02 시행이라 같이 쓰면 그때까지 Gemini로 되돌아간다) */
export const OPENAI_SINCE = "2026-11-14";
/**
 * 맹고 AI·오늘의 흐름을 OpenAI GPT로 만드는 날인지(OPENAI_SINCE부터, 개발 서버는 늘). 서버 쪽 openAiKey와 같은 기준이다.
 * 시행 전에는 실제로 Gemini가 답하므로 GPT 표시(AiMark)·소개 문구도 이걸 따라 바꾼다(2026-11-14)
 */
export const gptLive = (now = new Date()) =>
  process.env.NODE_ENV === "development" ||
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(now) >= OPENAI_SINCE;

/**
 * 문의 메일. 빈 메일로 문서를 공개하지 않도록 운영에서는 비어 있으면 null(문서 페이지가 404로 숨는다).
 * 빌드는 막지 않는다(다른 작업의 배포까지 멈추지 않게). 로컬에서는 자리만 보여 준다.
 */
export function supportEmail(): string | null {
  if (SUPPORT_EMAIL) return SUPPORT_EMAIL;
  return process.env.NODE_ENV === "production" ? null : "문의 메일(준비 중)";
}

/**
 * 정식 도메인(경로 없이). NEXT_PUBLIC_SITE_URL을 먼저 쓰고, 없으면 Vercel 빌드(운영·미리 보기)는 회사 도메인, 그 밖은 로컬.
 * 맹고 화면 주소는 이 도메인 아래 /maengo라 appUrl()로 만든다. Next는 canonical·OG 주소에 basePath를 안 붙여서
 * metadataBase도 appUrl("/")로 준다(app/layout.tsx).
 */
export function siteUrl(): URL {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (fromEnv) return new URL(new URL(fromEnv).origin);
  if (process.env.VERCEL) return new URL(DEFAULT_SITE_ORIGIN);
  return new URL("http://localhost:3000");
}

/** 맹고 화면의 전체 주소. appUrl("/privacy") → https://watalabs.com/maengo/privacy */
export function appUrl(path = "/"): string {
  return new URL(withBase(path), siteUrl()).toString();
}
