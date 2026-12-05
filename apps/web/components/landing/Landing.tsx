import { archiveLabel, discountPct, type PlanLimits } from "@maengo/core/plans";
import { FOCUS_SECTIONS, SECTIONS } from "@maengo/core/sections";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { resultPushTitle } from "@maengo/core/result";
import { Crown, IconCalendar, IconCheck, IconDoc, IconExternal, IconGlobe, IconList, IconTrendUp } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { JsonLd } from "@/components/public/PublicPage";
import { SiteFooter } from "@/components/public/SiteFooter";
import { ASK_DAILY } from "@/lib/ask";
import { MORE_STEP } from "@/lib/more";
import {
  APP_OPERATING_SYSTEMS,
  APP_STORE_URL,
  BRIEFING_AM_LABEL,
  BRIEFING_PM_LABEL,
  COMPANY_NAME,
  COMPANY_NAME_EN,
  PLAY_STORE_URL,
  SITE_ALT_NAMES,
  SITE_DEFINITION,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_NAME_EN,
  STORE_URLS,
  SUPPORT_EMAIL,
  TRIAL_DAYS,
  appUrl,
  organizationId,
  organizationJsonLd,
} from "@/lib/site";
import { getPlans, monthlyPrice } from "@/lib/server/plans";
import { AppQr } from "@/components/app-install/AppQr";
import { AuthLink } from "./AuthLink";
import articleShot from "./app-article.webp";
import askShot from "./app-ask.webp";
import deepShot from "./app-deep.webp";
import libraryShot from "./app-library.webp";
import listenShot from "./app-listen.webp";
import reportShot from "./app-report.webp";
import todayPmShot from "./app-today-pm.webp";
import todayShot from "./app-today.webp";
import momentDrive from "./moment-drive.webp";
import momentSubway from "./moment-subway.webp";
import momentWinter from "./moment-winter.webp";

// 소개(메인) 페이지. 로그인 전에 맹고가 무엇인지 보여 준다. 그림 대신 실제 앱 화면을 그대로 쓴다.
// 2026-11-10 개편(사용자: '관심사를 선택하는 게 아니고 사용자 관심에 맞게 자동으로 골라 주는 것'): 관심사는 맹고가 찾고 맞춘다,
// 출근길·퇴근길 하루 두 번 브리핑, 주간 리포트(Premium). 예전 소개 영상(예전 화면)·내 관심 링크 소개는 뺐다.
// 2026-11-12 대상 '재테크하는 직장인'(맹고-문서/타겟.md). 핵심(사용자): ① 내 관심 분야 소식 요약 ② 그 소식이 나에게 미칠 영향.
// 분야를 '금리·환율·주식'처럼 나열하지 않고, 주식·부동산·재테크라는 말을 화면에 대놓고 쓰지 않는다('내게 미칠 영향'으로, 2026-11-12 사용자).
// 검색과 속도를 위해 정적으로 만들고, 로그인 여부에 따라 달라지는 버튼만 AuthLink가 브라우저에서 바꾼다.

/** 첫 화면의 큰 버튼(로그인 전). 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 둘러보기(app/try) 대신 가입이 큰 버튼 */
const START = { href: "/login", label: "무료로 시작하기" };
const OPEN = { href: "/today", label: "내 브리핑 열기" };

/** 맹고가 다루는 분야 이름(2026-11-29부터 경제·부동산만, core/sections.ts FOCUS_SECTIONS) */
const SECTION_NAMES = SECTIONS.filter((s) => FOCUS_SECTIONS.includes(s.id)).map((s) => s.label);

/**
 * 요금 카드의 기능 목록(/premium 비교표와 같은 내용). 숫자는 plans 표.
 * 2026-11-10 개편: 하루 소식 → 브리핑마다 소식, 메뉴에서 뺀 내 관심 링크는 빼고 Premium에 주간 리포트.
 * 2026-11-26: Free도 오늘 브리핑은 끝까지 듣고 지난 소식만 하루 몇 개, 맹고 AI 질문 줄은 뺐다(파는 혜택이 아니라서, 기능은 그대로)
 * 2026-12-05: Free는 브리핑 하루 한 번 + '이 글 듣기' 하루 몇 개
 * 2026-12-01 SEO 점검·결제 페이지 개편에 맞춤: 이번 주 리포트는 Free도 받고(일정 미리 보기·딥리서치 요약), Premium은 시나리오 전부·딥리서치 전체와 음성·결과 알림, 무료 체험
 */
function planItems(l: PlanLimits): string[] {
  const plus = l.id === "plus";
  return [
    `출근길·퇴근길 브리핑마다 소식 ${l.dailyItems}개`,
    ...(l.audio
      ? ["앵커 브리핑: 오늘 핵심을 경제 뉴스 앵커 목소리로", "출퇴근 브리핑 두 번 모두, 자연스러운 AI 목소리로 소식 듣기 무제한"]
      : ["브리핑 하루 한 번 귀로 끝까지 듣기", ...(l.dailyListens > 0 ? [`다른 소식 음성 듣기 하루 ${l.dailyListens}개`] : [])]),
    plus ? "이번 주 리포트: 일정마다 시나리오, 딥리서치 전체와 약 2분 음성" : "이번 주 리포트: 경제 일정 미리 보기와 딥리서치 요약",
    ...(plus ? ["일정의 결과가 나오면 알림"] : []),
    l.archiveDays == null ? "받은 소식 무제한 보관" : `받은 소식 ${archiveLabel(l.archiveDays)} 보관, 북마크는 계속`,
    ...(plus ? [`처음 구독하면 ${TRIAL_DAYS}일 무료 체험`] : []),
  ];
}

/**
 * 자주 묻는 질문. 플랜 숫자는 plans 표 값. 검색·AI 답변이 그대로 옮겨 가도 맞도록 답의 첫 문장에 결론을 쓴다
 */
const faq = (free: PlanLimits, plus: PlanLimits): [string, string][] => [
  // 영문 이름·만든 회사를 같이 적어 '망고'·비슷한 이름의 다른 서비스와 헷갈리지 않게 한다(2026-11-06)
  [
    "맹고는 어떤 앱인가요?",
    `${SITE_DEFINITION} 영문 이름은 ${SITE_NAME_EN}이고, ${COMPANY_NAME}(${COMPANY_NAME_EN})가 만들어요. 맹고가 경제·부동산 소식을 골라 출근길·퇴근길 하루 두 번 출처와 함께 요약하고, 그 소식이 나에게 어떤 영향을 줄지 짚어 읽어 드려요. 웹에서 바로 쓰고, ${
      PLAY_STORE_URL ? "Android·iPhone 앱은 Google Play·App Store에서 받아요." : "iPhone 앱은 App Store에서 받아요. Android 앱은 곧 Google Play에 나와요."
    }`,
  ],
  // 2026-11-12 재테크하는 직장인: 핵심 질문 '그게 나한테 어떤 영향을 주지?'와 투자 권유를 안 한다는 답을 앞에
  [
    "관심 분야 소식이 나한테 어떤 영향인지도 알려 주나요?",
    "네. 오늘의 이슈 분석에서 받은 소식을 하나로 엮고, 그 소식이 나에게 부담 요인인지 긍정 요인인지, 아니면 지켜볼 변수인지 짚어 드려요. 내 상황을 알려 주면 더 맞춰지고, 없으면 읽고 듣던 소식과 자주 보는 분야를 바탕으로 짚어요. Free에서도 돼요.",
  ],
  ["사거나 팔라는 말도 하나요?", "아니요. 맹고는 투자를 권하지 않아요. 소식이 무슨 뜻인지, 무엇을 확인해 보면 좋은지만 짚고, 모든 소식에 원문 출처를 붙여요."],
  [
    "관심사는 어떻게 정해요?",
    `따로 고르지 않아요. 맹고는 ${SECTION_NAMES.join("·")} 소식을 다뤄요. 그 안에서 주식·코인·금리·세금·부동산 가운데 무엇을 더 받을지는 읽고 듣고 북마크한 소식과 '덜 받기'를 누른 소식에 맞춰 계속 맞춰요.`,
  ],
  ["어떤 소식을 모아요?", `${SECTION_NAMES.join("·")} 소식을 국내 언론사와 해외 매체에서 모아요. 여러 곳에서 같은 소식을 다루면 하나로 묶고, 많이 다룬 소식을 먼저 놓고, 모든 소식에 원문 출처와 사진을 붙여요.`],
  ["해외 소식도 한국어로 받을 수 있나요?", "네. 해외 매체와 공식 블로그의 영어 글도 한국어로 요약해요. 원문 링크가 함께 붙어서 필요하면 바로 원문을 확인할 수 있어요."],
  // 2026-12-01 알림 시각 고정(core/kst BRIEFING_TIMES). 그 전엔 '처음은 오전 7시·오후 6시, 설정에서 바꿔요'
  ["소식은 언제 와요?", `출근길·퇴근길 하루 두 번 와요. 매일 ${BRIEFING_AM_LABEL}(출근길)과 ${BRIEFING_PM_LABEL}(퇴근길)에 브리핑이 도착하고, 앱에서 알림을 켜 두면 그 시각에 알려 드려요.`],
  // 2026-11-12 '더 보기'(lib/more.ts): 맹고 '하나 더 받기'를 대신한다
  ["소식을 더 보고 싶으면요?", `브리핑을 다 받은 뒤 '소식 ${MORE_STEP}개 더 보기'를 누르면 그날 나온 소식을 더 보여 드려요. 이미 받은 소식과 같은 사건은 빼고, 더 볼 소식이 없을 때까지 받을 수 있어요. Free도 똑같이 돼요.`],
  [
    "음성으로 들을 수 있나요?",
    // 2026-11-10: 첫 화면이 '귀로 들어요'인데 답이 'Premium에서'로 시작해 Free는 못 듣는 것처럼 읽혔다 → Free가 듣는 몫부터
    free.audio
      ? "네. 브리핑 듣기를 누르면 소식을 끝까지 이어서 읽어 주고, 앱에서는 화면을 꺼도 계속 들려요."
      : // 2026-12-05: Free는 브리핑 하루 한 번(그날 먼저 들은 출근길·퇴근길 하나, lib/listen-free.ts) + '이 글 듣기' 하루 몫
        `네. Free는 하루 한 번, 출근길이나 퇴근길 브리핑 하나를 기본 목소리로 끝까지 들을 수 있어요.${free.dailyListens > 0 ? ` 다른 소식은 '이 글 듣기'로 하루 ${free.dailyListens}개까지예요.` : ""} Premium은 출퇴근 브리핑 두 번 모두, 문장이 자연스럽게 이어지는 AI 목소리로 들어요. 앱에서는 화면을 꺼도 계속 들려요.`,
  ],
  ["운전 중이나 손을 쓰기 어려울 때도 들을 수 있나요?", "네. 브리핑 듣기를 누르면 소식을 끝까지 이어서 읽어 주고, 앱에서는 화면을 꺼도 계속 들려요. 운전할 때는 출발 전에 재생을 눌러 두면 화면을 보지 않고 들을 수 있어요."],
  // 2026-12-01: Free도 일정 전부(첫 일정 시나리오 두 줄·딥리서치 요약), Premium은 시나리오 전부·딥리서치 전체와 음성·결과 알림
  [
    "이번 주 리포트는 뭐예요?",
    "매주 월요일 아침, 이번 주에 나올 경제 일정과 결과에 따라 달라지는 것을 미리 정리한 리포트예요. Free도 일정을 전부 보고, 첫 일정의 시나리오를 두 줄까지, 주요 일정의 딥리서치는 요약까지 봐요. Premium은 모든 일정의 시나리오와 딥리서치 전체·약 2분 음성, 수치와 결과 기록까지 보고, 일정의 결과가 나오면 알림으로 받아요.",
  ],
  ["원문은 어디서 읽어요?", "모든 소식에 원문 링크가 있어요. 맹고는 요약과 다시 쓴 전체 글을 보여 주고, 원문은 출처에서 읽을 수 있어요."],
  [
    "소식에 대해 더 물어볼 수 있나요?",
    `네. 소식 화면 오른쪽 아래 물어보기 버튼을 누르면 궁금한 걸 글이나 말로 AI에게 물어볼 수 있어요. 읽던 소식을 바탕으로 물은 것부터 바로 답하고, 소식과 관계없는 질문에도 답해요. Free는 하루 ${ASK_DAILY.free}번, Premium은 하루 ${ASK_DAILY.plus}번까지 물어볼 수 있어요.`,
  ],
  // 2026-12-01 SEO 점검: '지난 소식 듣기 무제한'이 Free 혜택처럼 읽히고 '이번 주 리포트는 Premium'이 틀렸다 → Free 답과 Premium 답을 나눈다
  [
    "무료로 얼마나 쓸 수 있나요?",
    `Free로 출근길·퇴근길 브리핑마다 소식 ${free.dailyItems}개를 받아요. 오늘의 이슈 분석, 이번 주 리포트의 경제 일정과 딥리서치 요약, ${
      free.archiveDays == null ? "받은 소식 무제한 보관" : `받은 소식 ${archiveLabel(free.archiveDays)} 보관`
    }도 Free로 써요.${!free.audio ? ` 브리핑은 하루 한 번 귀로 끝까지 듣고${free.dailyListens > 0 ? `, 다른 소식은 하루 ${free.dailyListens}개까지 들어요` : ""}.` : ""}`,
  ],
  [
    "Premium은 얼마예요?",
    `${monthlyPrice(plus)}${discountPct(plus) > 0 ? `(정가 ${plus.listPriceKrw!.toLocaleString("ko-KR")}원에서 ${discountPct(plus)}% 할인)` : ""}이에요. 처음 구독하면 ${TRIAL_DAYS}일 무료 체험이 있고, 결제는 ${
      PLAY_STORE_URL ? "iPhone·Android" : "iPhone"
    } 맹고 앱에서만 해요. Premium은 이번 주 일정의 결과가 나오면 알림으로 받고, 모든 일정의 시나리오와 딥리서치 전체·약 2분 음성을 봐요.${
      plus.audio && !free.audio ? " 오늘 핵심은 앵커 브리핑으로, 출퇴근 브리핑은 두 번 모두, 지난 소식도 제한 없이 더 자연스러운 AI 목소리로 들어요." : ""
    }`,
  ],
  ["Premium은 언제든 해지할 수 있나요?", "네. 결제한 스토어(App Store·Google Play)의 구독 관리에서 언제든 해지할 수 있어요. 해지해도 이미 결제한 기간이 끝날 때까지는 Premium으로 써요."],
];

/** 소식 하나를 듣는 데 걸리는 시간(분). 둘러보기 소식 10개 음성이 평균 85초(47~101초, 2026-11-10 확인)라 1.5분으로 어림한다 */
const LISTEN_MIN_PER_ITEM = 1.5;

/** 출처 예시(소개용) */
const SOURCES = [
  { kind: "국내 경제지", title: "반도체 수출, 석 달 연속 늘어", Icon: IconDoc },
  { kind: "해외 매체(영어 → 한국어)", title: "미국 증시 마감, 기술주 강세", Icon: IconGlobe },
  { kind: "국내 언론사", title: "청약 제도, 이렇게 바뀌어요", Icon: IconDoc },
];

/**
 * 맞춤 체크 예시(소개용, 2026-11-12, 2026-11-29 경제·부동산만 다루게 되어 AI·반도체 예시를 주식·부동산으로). 실제 소식 내용이 아니라 관심 분야 소식이 재테크에 어떻게 닿는지 보여 주는 일반적인 문장만 쓴다.
 * 사라·팔라는 말은 넣지 않는다(맹고-문서/오늘의-흐름.md)
 */
const CHECKS = [
  { about: "자주 보는 주식 소식", body: "미국 고용 지표가 예상보다 강하면 금리 기대가 바뀌어 국내 증시 수급에도 닿을 수 있어요. 발표 날짜를 확인해 보세요." },
  { about: "자주 보는 부동산 소식", body: "대출 규제가 바뀌면 청약과 내 집 마련 자금 계획에 함께 닿아요. 시행 날짜를 확인해 보세요." },
  { about: "자주 보는 금리 소식", body: "기준금리 소식은 대출 이자와 예금 금리에 함께 닿아요. 발표 날짜를 확인해 보세요." },
];

/**
 * 화면을 보기 어려운 순간들(2026-10-27 사용자: 손 시린 날·만원 지하철·운전 중). 듣기가 맹고의 핵심이라 기능보다 먼저 보인다.
 * 2026-12-01 사용자 '실제 사람 이미지로, 한국인'(만원 지하철·운전 중·겨울 출근길 참고 사진): AI(gpt-image-2)로 만든 한국 출퇴근 장면 사진(실존 인물 아님, 아래에 'AI로 만든 이미지' 안내).
 * 전에는 카드마다 앱 아이콘(2026-11-26), 그 전엔 맹고 표정을 그렸다
 */
const MOMENTS: { title: string; body: string; photo: StaticImageData; alt: string }[] = [
  { title: "손 시린 출근길", body: "듣기를 한 번 누르고 주머니에 넣어 두세요.", photo: momentWinter, alt: "눈 오는 아침, 이어폰을 끼고 버스 정류장 옆 인도를 걷는 롱패딩 차림의 출근길 사람들" },
  { title: "만원 지하철", body: "화면을 볼 틈이 없어도 이어폰만 있으면 돼요.", photo: momentSubway, alt: "출근 시간 붐비는 지하철에서 손잡이를 잡고 무선 이어폰으로 듣고 있는 직장인" },
  { title: "운전 중", body: "출발 전에 눌러 두면 도착할 때까지 들려요.", photo: momentDrive, alt: "해 질 녘 운전 중인 사람과 송풍구 거치대에 꽂힌 휴대폰의 재생 화면" },
];

/** 실제 앱 화면 한 장(휴대폰 틀) */
function Phone({ src, alt = "", className = "", priority = false }: { src: StaticImageData; alt?: string; className?: string; priority?: boolean }) {
  return (
    <div className={`rounded-[34px] bg-[#1F2340] p-2 shadow-[0_18px_44px_rgb(31_35_64/0.2)] ${className}`}>
      <Image src={src} alt={alt} sizes="(min-width: 768px) 240px, 45vw" priority={priority} className="h-auto w-full rounded-[27px]" />
    </div>
  );
}

export async function Landing() {
  const plans = await getPlans();
  const free = plans.get("free")!;
  const plus = plans.get("plus")!;
  const FAQ = faq(free, plus);
  // 한눈에 보기(2026-12-01 SEO·GEO 점검): 맹고를 설명하는 사실을 접히지 않은 글로 한 번에. AI 답변이 그대로 옮겨 가도 맞게 숫자는 plans 표·고정 시각에서
  const FACTS: [string, string][] = [
    ["무엇", SITE_DEFINITION],
    ["다루는 소식", `${SECTION_NAMES.join("·")} 뉴스. 모든 소식에 원문 출처가 붙어요.`],
    ["브리핑 시각", `매일 ${BRIEFING_AM_LABEL}(출근길)과 ${BRIEFING_PM_LABEL}(퇴근길)`],
    [
      "브리핑마다",
      plus.dailyItems > free.dailyItems
        ? `소식 Free ${free.dailyItems}개, Premium ${plus.dailyItems}개`
        : `소식 ${free.dailyItems}개, 다 들어도 약 ${Math.round(free.dailyItems * LISTEN_MIN_PER_ITEM)}분`,
    ],
    ["이번 주 리포트", "매주 월요일 아침, 이번 주 경제 일정과 결과에 따라 달라지는 것"],
    ["요금", `Free 0원, Premium ${monthlyPrice(plus)}(처음 구독하면 ${TRIAL_DAYS}일 무료)`],
    ["쓰는 곳", `웹과 ${PLAY_STORE_URL ? "iPhone·Android" : "iPhone"} 앱`],
    ["만든 곳", `${COMPANY_NAME}(${COMPANY_NAME_EN})`],
  ];
  const navLink = "inline-flex min-h-11 items-center rounded-full px-2.5 text-[15px] font-semibold text-sub no-underline hover:bg-snow sm:px-3";
  return (
    <div className="min-h-dvh bg-paper">
      <LandingJsonLd faq={FAQ} premiumKrw={plus.priceKrw} />
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-3 px-5">
          {/* 앱 머리말과 같은 '맹고 | 오늘 경제 핵심 요약'. 좁은 휴대폰에서는 뒤 문구를 숨겨 메뉴가 한 줄에 들어가게 한다 */}
          <Link href="/" className="flex min-w-0 items-center gap-2.5 no-underline">
            <span className="text-[22px] font-bold tracking-[-0.035em] text-ink">맹고</span>
            <span aria-hidden="true" className="h-4 w-px bg-line-dark max-[519px]:hidden" />
            <span className="text-[15px] font-medium text-sub max-[519px]:hidden">오늘 경제 핵심 요약</span>
          </Link>
          <nav aria-label="소개 메뉴" className="flex items-center gap-1 whitespace-nowrap">
            <a href="#pricing" className={navLink}>
              요금
            </a>
            <Link href="/contact" className={navLink}>
              문의하기
            </Link>
            <AuthLink
              signedOut={{ href: "/login", label: "로그인" }}
              signedIn={{ href: "/today", label: "내 브리핑" }}
              className="ml-1 inline-flex min-h-10 items-center rounded-full border border-line px-4 text-[14px] font-semibold text-ink no-underline hover:bg-snow"
            />
          </nav>
        </div>
      </header>

      <main>
        {/* 첫 화면: 말은 오른쪽, 실제 앱 화면(출근길·퇴근길 두 장)은 왼쪽(모바일은 말이 먼저) */}
        <section aria-labelledby="hero-title" className="mx-auto grid max-w-[1100px] items-center gap-12 px-5 pb-16 pt-10 md:grid-cols-2 md:gap-16 md:pb-24 md:pt-20">
          <div className="md:order-2">
            {/* 큰 제목은 스토어 제목·로그인 화면과 같은 '오늘 경제 핵심 요약, 출퇴근길 듣기'(2026-11-29). 11-12~11-29엔 '내 관심 분야 소식 / 오늘 경제 핵심 요약'. 360px 휴대폰에서 줄마다 한 줄 */}
            <h1 id="hero-title" className="text-[36px] font-bold leading-[1.22] tracking-[-0.05em] md:text-[54px]">
              오늘 경제 핵심 요약
              <br />
              출퇴근길 듣기
            </h1>
            <p className="mt-5 max-w-[470px] text-[17px] font-medium leading-relaxed text-sub md:text-[19px]">
              오늘 경제 뉴스 가운데 이슈가 큰 것만 맹고가 골라 핵심만 요약하고, 그 소식이 나한테 어떤 영향을 줄지 짚어 드려요. 출근길·퇴근길 하루 두 번, 브리핑 하나를
              다 들어도 약 {Math.round(plus.dailyItems * LISTEN_MIN_PER_ITEM)}분이에요.
            </p>
            <ul aria-label="맹고가 다른 점" className="mt-5 flex flex-col gap-2 text-[15px] font-semibold md:text-[16px]">
              {[
                { text: "관심 분야 소식만, 핵심만 요약" },
                { text: "오늘의 이슈 분석과 맞춤 인사이트까지" },
                { text: "출근길·퇴근길 하루 두 번, 다 들으면 끝" },
                // 2026-12-01 새 기능을 첫 화면에도. 이번 주 일정과 딥리서치는 Premium 왕관(2026-12-01 사용자)
                { text: "이번 주 경제 일정, 미리 보고 결과까지", premium: true },
                { text: free.audio ? "누구나 귀로 듣기" : "Free도 브리핑은 귀로 끝까지" },
              ].map(({ text, premium }) => (
                <li key={text} className="flex items-start gap-2">
                  <IconCheck className="mt-0.5 size-5 shrink-0 text-mango-deep [stroke-width:3]" />
                  <span className="flex items-center gap-1.5">
                    {text}
                    {premium && (
                      <>
                        <Crown className="size-4" />
                        <span className="sr-only">(Premium)</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {/* 로그인 전: 가입(2026-11-29 둘러보기 없앰). 로그인 뒤: 내 브리핑 */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <AuthLink signedOut={START} signedIn={OPEN} className="btn btn-ink min-h-14 px-8 text-[17px]" />
            </div>
            {/* 스토어 링크(앱은 이 페이지 대신 로그인·오늘로 가므로 앱 안에는 안 보인다, proxy.ts).
                PC(넓은 화면)는 QR을 앞에 둔다: 출퇴근길에 쓰는 건 휴대폰이라 찍어서 바로 받게(2026-11-11) */}
            <div className="mt-6 flex items-center gap-4">
              <AppQr spot="landing" size={92} className="hidden lg:block" />
              <div className="min-w-0">
                <p className="hidden text-[15px] font-bold lg:block">휴대폰 카메라로 찍으면 앱을 받아요</p>
                <p className="flex flex-wrap gap-x-5 gap-y-1 lg:mt-1">
                  <StoreLink href={APP_STORE_URL} label="App Store에서 iPhone 앱 받기" />
                  {PLAY_STORE_URL && <StoreLink href={PLAY_STORE_URL} label="Google Play에서 Android 앱 받기" />}
                </p>
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="mx-auto flex w-full max-w-[460px] items-start justify-center gap-3 sm:gap-4 md:order-1">
            {/* 첫 화면 두 장만 대체 글(이미지 검색용, 2026-12-01). 묶음이 aria-hidden이라 화면 읽기 프로그램은 읽지 않는다 */}
            <Phone src={todayShot} alt="맹고 출근길 브리핑 화면" priority className="w-1/2 max-w-[220px]" />
            <Phone src={todayPmShot} alt="맹고 퇴근길 브리핑 화면" className="mt-12 w-1/2 max-w-[220px]" />
          </div>
        </section>

        {/*
          서비스 흐름(2026-12-01 사용자 D안: '매일 경제 뉴스를 핵심만 요약해 출퇴근 시간에 브리핑(음성 듣기) → 이번 주 리포트에서 주요 경제 일정과 그 결과에 따라 시장에 미칠 영향을 딥리서치로 → 결과가 나오면 앱 알림').
          글은 단계마다 제목과 한 줄, 나머지는 실제 앱 화면. 이번 주 일정과 딥리서치·결과 알림엔 Premium 왕관(2026-12-01 사용자). 1단계 화면은 첫 화면(출근길·퇴근길)과 겹치지 않게 요약 글·듣기
        */}
        <section aria-labelledby="flow-title" className="mx-auto max-w-[1100px] px-5 py-16 md:py-24">
          <h2 id="flow-title" className="text-[30px] font-extrabold leading-[1.32] tracking-[-0.05em] md:text-center md:text-[46px] md:leading-[1.28]">
            오늘 경제는 핵심만,
            <br />
            이번 주 일정은 깊이 분석,
            <br />
            결과는 알림으로
          </h2>
          <ol className="mt-9 flex flex-col gap-14 md:mt-[72px] md:gap-0">
            <FlowStep
              n={1}
              when={`매일 ${BRIEFING_AM_LABEL}, ${BRIEFING_PM_LABEL}`}
              title={<>경제 뉴스, <br className="max-md:hidden" />핵심만 브리핑</>}
              body={<>출퇴근 시간에 맞춰 핵심만 요약해 보내고, <br className="max-md:hidden" />음성으로 끝까지 읽어 드려요.</>}
            >
              <PhonePair a={{ src: articleShot, alt: "맹고 소식 핵심 요약 화면" }} b={{ src: listenShot, alt: "맹고 브리핑 듣기 화면" }} />
            </FlowStep>
            <FlowStep
              n={2}
              premium
              when="매주 월요일 아침"
              title={<>이번 주 일정과 <br className="max-md:hidden" />딥리서치</>}
              body={<>주요 경제 일정이 무엇을 다루는지, <br className="max-md:hidden" />결과에 따라 시장이 어떻게 움직일지 정리해요.</>}
              extra={
                <ul className="mt-6 hidden flex-col gap-2.5 text-[16px] font-bold md:flex">
                  {(
                    [
                      [IconCalendar, "어떤 일정인지"],
                      [IconList, "무엇을 다루고 누가 어떻게 보는지"],
                      [IconTrendUp, "결과에 따라 시장이 어떻게 될지"],
                    ] as const
                  ).map(([Icon, text]) => (
                    <li key={text} className="flex items-center gap-2.5">
                      <span aria-hidden="true" className="flex size-[26px] items-center justify-center rounded-lg bg-snow">
                        <Icon className="size-[15px]" />
                      </span>
                      {text}
                    </li>
                  ))}
                </ul>
              }
            >
              <PhonePair a={{ src: reportShot, alt: "이번 주 리포트의 젠슨 황 상원 청문회 일정과 결과에 따른 시나리오" }} b={{ src: deepShot, alt: "젠슨 황 상원 청문회 딥리서치 화면" }} />
            </FlowStep>
            <FlowStep n={3} last premium when="결과가 나오면" title={<>앱 알림으로 <br className="max-md:hidden" />받아요</>} body={<>미리 본 시나리오 가운데 <br className="max-md:hidden" />무엇이 됐는지까지 짚어요.</>}>
              {/* 결과 알림 꼴(core/result: 제목 resultPushTitle '{일정 이름}, 결과 나왔어요', 본문 resultPushBody 결과 한 줄). 11-18 엔비디아 실적의 실제 결과 */}
              <div className="keep-light flex flex-col gap-3 rounded-[24px] bg-[#1F2340] px-4 py-[22px] md:gap-4 md:rounded-[32px] md:px-14 md:py-12">
                <figure aria-label="결과 알림 예시" className="m-0 rounded-[18px] bg-paper px-[15px] pb-[15px] pt-[13px] text-ink shadow-[0_12px_28px_rgba(0,0,0,0.3)] md:rounded-[22px] md:px-5 md:pb-[18px] md:pt-4">
                  <div className="flex items-center gap-[7px] text-[12.5px] font-semibold text-sub md:text-[13.5px]">
                    <MangoIcon className="size-5 md:size-[22px]" round />
                    <span className="font-bold text-ink">맹고</span>
                    <span className="ml-auto">지금</span>
                  </div>
                  <p className="mt-[7px] text-[15.5px] font-extrabold md:text-[17px]">{resultPushTitle("엔비디아 실적")}</p>
                  <p className="mt-[3px] text-[14px] font-medium leading-[1.5] text-ink/82 md:text-[15.5px]">젠슨 황 없는 첫 실적에서 매출 1,158억 달러로 예상치를 넘었어요</p>
                </figure>
                <figure aria-label="미리 본 시나리오와 결과" className="m-0 rounded-[18px] bg-white/8 px-[15px] pb-1 pt-[13px] md:rounded-[22px] md:px-5 md:pt-4">
                  <p className="text-[12.5px] font-bold text-white/66 md:text-[13.5px]">엔비디아 실적, 젠슨 황 없이 치르는 첫 시험대</p>
                  <ul className="mt-1">
                    <li className="flex items-center gap-[9px] border-b border-white/12 py-2.5 md:py-[11px]">
                      <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340] md:size-6">
                        <IconCheck className="size-[13px] [stroke-width:3] md:size-[14px]" />
                      </span>
                      <span className="text-[15px] font-extrabold text-white md:text-[16.5px]">예상보다 좋으면</span>
                      <span className="ml-auto text-[12.5px] font-extrabold text-mango md:text-[14px]">이렇게 됐어요</span>
                    </li>
                    <li className="flex items-center gap-[9px] py-2.5 md:py-[11px]">
                      <span aria-hidden="true" className="size-[22px] shrink-0 rounded-full border-2 border-white/25 md:size-6" />
                      <span className="text-[15px] font-semibold text-white/50 md:text-[16.5px]">예상에 못 미치면</span>
                    </li>
                  </ul>
                </figure>
              </div>
            </FlowStep>
          </ol>
        </section>

        <section aria-labelledby="moments-title" className="border-t border-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 md:py-24">
            <h2 id="moments-title" className="text-[26px] font-extrabold leading-[1.3] tracking-[-0.05em] md:text-center md:text-[40px]">
              읽을 수 없을 땐, 들으면 돼요
            </h2>
            <ul className="mt-5 grid gap-6 md:mt-12 md:grid-cols-3 md:gap-7">
              {MOMENTS.map(({ title, body, photo, alt }) => (
                <li key={title}>
                  <Image src={photo} alt={alt} sizes="(min-width: 768px) 340px, 100vw" className="aspect-[4/3] h-auto w-full rounded-[20px] object-cover md:rounded-[24px]" />
                  <h3 className="mt-3.5 text-[19px] font-extrabold tracking-[-0.04em] md:mt-5 md:text-[22px]">{title}</h3>
                  <p className="mt-1 text-[15px] font-medium leading-[1.6] text-sub md:mt-1.5 md:text-[16.5px]">{body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[12px] font-medium text-faint md:mt-5 md:text-center md:text-[12.5px]">사진은 AI로 만든 이미지예요.</p>
          </div>
        </section>

        <section id="features" aria-label="맹고가 해 주는 일" className="scroll-mt-20 border-y border-line bg-snow">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-20 px-5 py-16 md:gap-28 md:py-24">
            <Feature
              title="그게 나한테 어떤 영향을 주지?"
              body="관심 분야 소식을 하나의 흐름으로 엮고, 그 소식이 나에게 부담 요인인지 긍정 요인인지, 아니면 지켜볼 변수인지 짚어 드려요. 내 상황을 알려 주면 더 맞춰지고, 없으면 읽고 듣던 소식을 바탕으로 짚어요. 사거나 팔라는 말은 하지 않아요."
            >
              <div className="tile p-5">
                <p className="text-[14px] font-semibold text-sub">맞춤 체크 예시</p>
                <ul className="mt-3 flex flex-col gap-3">
                  {CHECKS.map(({ about, body }) => (
                    <li key={about} className="rounded-2xl border border-line bg-paper p-4">
                      <span className="inline-flex items-center rounded-lg bg-snow px-2 py-0.5 text-[13px] font-semibold text-ink">{about}</span>
                      <p className="mt-2 text-[16px] font-bold leading-snug">{body}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </Feature>

            {/* 2026-11-13 사용자 '뉴스 내용 중에 궁금한 게 있으면 AI 제미나이한테 물어보세요, 이런 것도 넣어줘' → 같은 날 '질문하는 것도 GPT로 바꾸자'(OpenAI gpt-6-luna) → 11-14 '어떤 모델 쓰는지 넣지 말자'로 모델 이름을 뺀다 */}
            <Feature
              flip
              title="궁금한 건 AI에게 물어보세요"
              body={`소식을 읽다 물어보기 버튼을 누르면, AI가 그 소식을 분석해 궁금해할 만한 예상 질문을 미리 만들어 둬요. 예상 질문을 골라도 되고, 다른 게 궁금하면 글이나 말로 직접 물어봐도 돼요.`}
            >
              <Phone src={askShot} className="mx-auto w-[62%] max-w-[240px]" />
            </Feature>

            <Feature
              title="모든 소식엔 출처가 있어요"
              body="국내 경제지와 언론사, 해외 매체에서 모으고(영어 글도 한국어로), 소식마다 원문 링크가 붙어 있어 더 궁금하면 바로 확인할 수 있어요."
            >
              <div className="tile p-5">
                <p className="text-[14px] font-semibold text-sub">소식마다 붙는 출처</p>
                <ul className="mt-3 flex flex-col gap-3">
                  {SOURCES.map(({ kind, title, Icon }) => (
                    <li key={kind} className="rounded-2xl border border-line bg-paper p-4">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-snow px-2 py-0.5 text-[13px] font-semibold text-ink">
                        <Icon className="size-3.5" />
                        {kind}
                      </span>
                      <p className="mt-2 text-[16px] font-bold leading-snug">{title}</p>
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-sub underline underline-offset-4">
                        원문 보기
                        <IconExternal className="size-3.5" />
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </Feature>

            <Feature
              flip
              title="지난 소식은 보관함에"
              body="받은 소식은 보관함에 2주 동안 최신순으로 쌓이고(북마크한 소식은 계속), 분야로 거르거나 찾아서 골라 들을 수 있어요."
            >
              <Phone src={libraryShot} className="mx-auto w-[62%] max-w-[240px]" />
            </Feature>
          </div>
        </section>

        <section aria-labelledby="how-title" className="mx-auto max-w-[1100px] px-5 py-16 md:py-24">
          <h2 id="how-title" className="text-center text-[28px] font-bold tracking-[-0.04em] md:text-[36px]">
            시작은 1분이면 돼요
          </h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              ["가입하면 바로 시작해요", "고를 것 없이 경제·부동산 소식으로 첫 브리핑을 만들어요. 키워드를 적을 필요도 없어요."],
              ["맹고가 모으고 골라요", "출근길·퇴근길 전에 소식을 모아 같은 소식은 묶고, 요약하고, 내 관심에 맞는 순서로 골라요."],
              ["출퇴근길에 들어요", "브리핑이 도착하면 읽어도 되고 이어서 들어도 돼요. 듣고 읽는 만큼 관심사도 더 잘 맞춰져요."],
            ].map(([title, body], i) => (
              <li key={title} className="tile flex flex-col gap-3 p-6">
                <span className="keep-light flex size-11 items-center justify-center rounded-full bg-mango font-round text-[20px] font-black text-ink">{i + 1}</span>
                <span className="text-[19px] font-bold">{title}</span>
                <span className="text-[15px] font-medium leading-relaxed text-sub">{body}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* '맹고가 다루는 분야'(공개 분야 페이지로 잇는 카드)는 공개 페이지를 없애며 뺐다(2026-12-01). 다루는 소식은 '한눈에 보기'·FAQ에 있다 */}
        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 border-y border-line bg-snow">
          <div className="mx-auto max-w-[880px] px-5 py-16 md:py-24">
            <h2 id="pricing-title" className="text-center text-[28px] font-bold tracking-[-0.04em] md:text-[36px]">
              요금
            </h2>
            <div className="mt-10 grid gap-5 md:grid-cols-2">
              <Plan name="Free" price="0원" items={planItems(free)} cta={{ signedOut: START, signedIn: OPEN, ghost: true }} />
              <Plan
                featured
                name="Premium"
                price={monthlyPrice(plus)}
                listPrice={discountPct(plus) > 0 ? `${plus.listPriceKrw!.toLocaleString("ko-KR")}원` : undefined}
                discount={discountPct(plus)}
                items={planItems(plus)}
                // 로그인 전 버튼: 할인 중이면 '할인가로 시작하기'(2026-10-22 사용자 결정), 아니면 다른 시작 버튼과 같게
                cta={{ signedOut: discountPct(plus) > 0 ? { ...START, label: "할인가로 시작하기" } : START, signedIn: { href: "/premium", label: "Premium 알아보기" } }}
              />
            </div>
          </div>
        </section>

        <section aria-labelledby="facts-title" className="mx-auto max-w-[760px] px-5 pt-16 md:pt-24">
          <h2 id="facts-title" className="text-center text-[28px] font-bold tracking-[-0.04em] md:text-[36px]">
            맹고 한눈에 보기
          </h2>
          <dl className="mt-8 border-t border-line">
            {FACTS.map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1 border-b border-line py-4 sm:flex-row sm:gap-6">
                <dt className="shrink-0 text-[15px] font-bold text-sub sm:w-[120px]">{k}</dt>
                <dd className="text-[16px] font-medium leading-relaxed">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="faq-title" className="mx-auto max-w-[760px] px-5 pt-16 md:pt-24">
          <h2 id="faq-title" className="text-center text-[28px] font-bold tracking-[-0.04em] md:text-[36px]">
            자주 묻는 질문
          </h2>
          <div className="mt-8 flex flex-col gap-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="tile group p-5 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[17px] font-bold">
                  {q}
                  <span aria-hidden="true" className="text-[22px] font-bold text-sub transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] font-medium leading-relaxed text-sub">{a}</p>
              </details>
            ))}
          </div>
          {/* 질문 목록에 없는 건 문의하기 양식으로(로그인 없이도 된다) */}
          {SUPPORT_EMAIL && (
            <div className="tile mt-6 flex flex-col items-center gap-4 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
              <div className="min-w-0">
                <p className="text-[17px] font-bold">더 궁금한 게 있나요?</p>
                <p className="mt-1 break-all text-[14px] font-medium text-sub">{SUPPORT_EMAIL}</p>
              </div>
              <Link href="/contact" className="btn btn-ghost min-h-12 shrink-0 px-6 text-[15px] no-underline">
                문의하기
              </Link>
            </div>
          )}
        </section>

        <section aria-labelledby="cta-title" className="mx-auto max-w-[1100px] px-5 py-16 md:py-24">
          <div className="keep-light flex flex-col items-center gap-6 rounded-3xl bg-mango px-6 py-12 text-center md:flex-row md:px-14 md:text-left">
            {/* 맹고 캐릭터가 있던 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘) */}
            <MangoIcon className="size-28 shrink-0 md:size-36" />
            <div className="flex-1">
              <h2 id="cta-title" className="text-[26px] font-bold leading-snug tracking-[-0.04em] md:text-[34px]">
                오늘 퇴근길부터 들어 보세요
              </h2>
              <p className="mt-2 text-[16px] font-medium text-ink/75">가입하면 고를 것 없이 첫 브리핑을 바로 보여 드려요.</p>
            </div>
            <AuthLink signedOut={START} signedIn={OPEN} className="btn btn-ink min-h-14 shrink-0 px-8 text-[17px]" />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/**
 * 서비스 흐름 한 단계(D안). 넓은 화면은 [번호·세로줄 | 글 | 화면] 세 칸, 휴대폰은 번호·때 한 줄 → 제목·글 → 화면.
 * 3단계(결과 알림)만 망고색 번호(흐름의 끝), Premium 단계는 왕관과 'Premium'
 */
function FlowStep({
  n,
  when,
  title,
  body,
  premium = false,
  last = false,
  extra,
  children,
}: {
  n: number;
  when: string;
  title: React.ReactNode;
  body: React.ReactNode;
  premium?: boolean;
  last?: boolean;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const mark = (
    <>
      <Crown className="size-4" />
      Premium
    </>
  );
  return (
    <li className="md:grid md:grid-cols-[56px_minmax(0,1fr)_minmax(0,560px)] md:gap-10">
      <div className="flex items-center gap-2.5 md:flex-col md:gap-0">
        <span
          aria-hidden="true"
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-[17px] font-extrabold md:size-12 md:text-[21px] ${last ? "bg-mango text-[#1F2340]" : "bg-[#1F2340] text-mango"}`}
        >
          {n}
        </span>
        <span className="text-[14.5px] font-extrabold text-mango-deep md:hidden">{when}</span>
        {premium && <span className="ml-auto flex items-center gap-1 text-[13px] font-bold text-sub md:hidden">{mark}</span>}
        {!last && <span aria-hidden="true" className="hidden w-0.5 flex-1 bg-line md:mt-3 md:block" />}
      </div>
      <div className="md:pt-1.5">
        <p className="hidden text-[16px] font-extrabold text-mango-deep md:block">{when}</p>
        <h3 className="mt-3.5 text-[26px] font-extrabold leading-[1.3] tracking-[-0.05em] md:mt-2 md:text-[36px] md:leading-[1.26]">
          <span className="sr-only">{n}단계. </span>
          {title}
        </h3>
        <p className="mt-2 text-[16px] font-medium leading-[1.6] text-sub md:mt-4 md:max-w-[340px] md:text-[18px] md:leading-[1.65]">{body}</p>
        {extra}
        {premium && <p className="mt-[18px] hidden items-center gap-1.5 text-[15px] font-bold text-sub md:flex">{mark}</p>}
      </div>
      <div className={`mt-5 md:mt-0 ${last ? "" : "md:pb-[88px]"}`}>{children}</div>
    </li>
  );
}

/** 실제 앱 화면 두 장(둘째는 조금 아래로) */
function PhonePair({ a, b }: { a: { src: StaticImageData; alt: string }; b: { src: StaticImageData; alt: string } }) {
  return (
    <div className="flex items-start justify-center gap-3 md:gap-6">
      <Phone src={a.src} alt={a.alt} className="w-1/2 max-w-[250px]" />
      <Phone src={b.src} alt={b.alt} className="mt-8 w-1/2 max-w-[250px] md:mt-14" />
    </div>
  );
}

function Feature({ title, body, flip = false, children }: { title: string; body: string; flip?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-8 md:grid-cols-2 md:gap-16">
      <div className={flip ? "md:order-2" : ""}>
        <h2 className="text-[26px] font-bold leading-snug tracking-[-0.04em] md:text-[34px]">{title}</h2>
        <p className="mt-4 max-w-[460px] text-[16px] font-medium leading-relaxed text-sub md:text-[17px]">{body}</p>
      </div>
      <div aria-hidden="true" className={`mx-auto w-full max-w-[460px] ${flip ? "md:order-1" : ""}`}>
        {children}
      </div>
    </div>
  );
}

function Plan({
  name,
  price,
  listPrice,
  discount = 0,
  items,
  cta,
  badge,
  featured = false,
}: {
  name: string;
  price: string;
  /** 취소선으로 보여 줄 정가(할인할 때만) */
  listPrice?: string;
  discount?: number;
  items: string[];
  cta: { signedOut: { href: string; label: string }; signedIn: { href: string; label: string }; ghost?: boolean };
  badge?: string;
  featured?: boolean;
}) {
  return (
    <div className={`tile flex flex-col p-6 ${featured ? "border-mango" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-[20px] font-bold">
          {featured && <Crown className="size-6" />}
          {name}
        </h3>
        {badge && <span className="keep-light rounded-lg bg-mango px-2 py-0.5 text-[12px] font-bold">{badge}</span>}
      </div>
      {listPrice && (
        <p className="mt-2 flex items-center gap-2 font-round">
          <del className="text-[16px] font-bold text-faint">{listPrice}</del>
          <span className="rounded-lg bg-orange px-2 py-0.5 text-[12px] font-bold text-white">{discount}% 할인</span>
        </p>
      )}
      <p className={`${listPrice ? "mt-0.5" : "mt-2"} flex flex-wrap items-baseline gap-x-2 font-round font-bold tracking-[-0.02em]`}>
        <span className="text-[30px]">{price}</span>
      </p>
      <ul className="mt-5 flex flex-1 flex-col gap-2.5">
        {items.map((it) => (
          <li key={it} className="flex items-start gap-2 text-[15px] font-semibold">
            <IconCheck className={`mt-0.5 size-5 [stroke-width:3] ${featured ? "text-mango-deep" : "text-leaf"}`} />
            {it}
          </li>
        ))}
      </ul>
      <AuthLink signedOut={cta.signedOut} signedIn={cta.signedIn} className={`btn mt-6 w-full ${cta.ghost ? "btn-ghost" : ""}`} />
    </div>
  );
}

function StoreLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-sky-dark no-underline hover:underline">
      {label}
      <IconExternal className="size-3.5" />
    </a>
  );
}

/** 검색엔진용 구조화 데이터: 운영사, 사이트, 서비스(웹앱과 월 요금), 자주 묻는 질문. 서로 @id로 잇는다 */
function LandingJsonLd({ faq, premiumKrw }: { faq: [string, string][]; premiumKrw: number }) {
  const url = appUrl("/");
  const publisher = { "@id": organizationId() };
  const monthly = (price: number) => ({ "@type": "UnitPriceSpecification", price: String(price), priceCurrency: "KRW", billingDuration: "P1M", unitCode: "MON" });
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [
          organizationJsonLd(),
          { "@type": "WebSite", "@id": `${url}#website`, name: SITE_NAME, alternateName: SITE_NAME_EN, url, inLanguage: "ko-KR", description: SITE_DESCRIPTION, publisher },
          {
            // 웹·iOS(·Android) 앱 하나. 스토어 주소를 sameAs로 이어 같은 앱임을 알린다(2026-11-06 iOS 출시)
            "@type": "SoftwareApplication",
            "@id": `${url}#app`,
            name: SITE_NAME,
            alternateName: SITE_ALT_NAMES,
            url,
            sameAs: STORE_URLS,
            installUrl: PLAY_STORE_URL ?? APP_STORE_URL,
            applicationCategory: "NewsApplication",
            operatingSystem: APP_OPERATING_SYSTEMS,
            inLanguage: "ko-KR",
            description: SITE_DESCRIPTION,
            publisher,
            offers: [
              { "@type": "Offer", name: "Free", price: "0", priceCurrency: "KRW", url: `${url}#pricing`, availability: "https://schema.org/InStock" },
              {
                "@type": "Offer",
                name: "Premium",
                price: String(premiumKrw),
                priceCurrency: "KRW",
                priceSpecification: monthly(premiumKrw),
                url: `${url}#pricing`,
                availability: "https://schema.org/InStock",
                description: `월 구독. 처음 구독하면 ${TRIAL_DAYS}일 무료 체험, 결제는 맹고 앱에서`,
              },
            ],
          },
          {
            "@type": "FAQPage",
            "@id": `${url}#faq`,
            mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
          },
        ],
      }}
    />
  );
}
