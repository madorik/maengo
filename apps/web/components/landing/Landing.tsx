import { archiveLabel, discountPct, type PlanLimits } from "@maengo/core/plans";
import { FOCUS_SECTIONS, SECTIONS } from "@maengo/core/sections";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { BRIEFING_TIMES, notifyTimeLabel } from "@maengo/core/kst";
import { Crown, IconArchive, IconBars, IconChat, IconCheck, IconExternal, IconHeadphones, IconLayers } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { JsonLd } from "@/components/public/PublicPage";
import { SiteFooter } from "@/components/public/SiteFooter";
import { ASK_DAILY } from "@/lib/ask";
import { MORE_STEP } from "@/lib/more";
import {
  APP_SAME_AS,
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
  SUPPORT_EMAIL,
  TRIAL_DAYS,
  appUrl,
  organizationId,
  organizationJsonLd,
} from "@/lib/site";
import { getPlans, monthlyPrice } from "@/lib/server/plans";
import { AppQr } from "@/components/app-install/AppQr";
import { storeHref } from "@/lib/app-install";
import { AnchorOnAir } from "./AnchorOnAir";
import { AuthLink } from "./AuthLink";
import alertsShot from "./app-alerts.webp";
import anchorShot from "./app-anchor.webp";
import articleShot from "./app-article.webp";
import askShot from "./app-ask.webp";
import marketShot from "./app-market.webp";
import reportShot from "./app-report.webp";
import todayShot from "./app-today.webp";
import momentDrive from "./moment-drive.webp";
import momentSubway from "./moment-subway.webp";
import momentWinter from "./moment-winter.webp";

// 소개(메인) 페이지. 로그인 전에 맹고가 무엇인지 보여 준다. 그림 대신 실제 앱 화면을 그대로 쓴다.
// 2026-11-10 개편(사용자: '관심사를 선택하는 게 아니고 사용자 관심에 맞게 자동으로 골라 주는 것'): 관심사는 맹고가 찾고 맞춘다,
// 출근길·퇴근길 하루 두 번 브리핑, 주간 리포트(Premium). 예전 소개 영상(예전 화면)·내 관심 링크 소개는 뺐다.
// 2026-11-12 대상 '재테크하는 직장인'(맹고-문서/타겟.md). 핵심(사용자): ① 내 관심 분야 소식 요약 ② 그 소식이 나에게 미칠 영향.
// 분야를 '금리·환율·주식'처럼 나열하지 않고, 주식·부동산·재테크라는 말을 화면에 대놓고 쓰지 않는다('내게 미칠 영향'으로, 2026-11-12 사용자).
// 2026-12-07 앵커 판(사용자 '개편된 앱 정보랑 이미지 새로 교체'): 스토어 1.4.3(제목 '맹고 - AI 앵커 경제 뉴스 브리핑, 출퇴근길 듣기')·로그인과 같게
// 첫 화면은 AI 가상 앵커 사진 + 앵커 브리핑 화면, 큰 제목은 '오늘의 경제 뉴스, 앵커가 브리핑해요'. 화면 사진은 12-07 스토어 원본(앵커·오늘·요약 글·이슈 분석·리포트,
// ~/Desktop/maengo-store/2026-12-07/store/raw)과 같은 날 로컬 개발 서버로 찍은 보관함·물어보기·일정 분석(데모 계정을 잠깐 Premium '지민'으로, 찍고 되돌림)
// 검색과 속도를 위해 정적으로 만들고, 로그인 여부에 따라 달라지는 버튼만 AuthLink가 브라우저에서 바꾼다.

/** 첫 화면의 큰 버튼(로그인 전). 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 둘러보기(app/try) 대신 가입이 큰 버튼 */
const START = { href: "/login", label: "무료로 시작하기" };
const OPEN = { href: "/today", label: "내 브리핑 열기" };

/** 맹고가 다루는 분야 이름(2026-11-29부터 경제·부동산만, 2026-12-24부터 경제만, core/sections.ts FOCUS_SECTIONS) */
const SECTION_NAMES = SECTIONS.filter((s) => FOCUS_SECTIONS.includes(s.id)).map((s) => s.label);

/**
 * 요금 카드의 기능 목록(/premium 비교표와 같은 내용). 숫자는 plans 표.
 * 2026-11-10 개편: 하루 소식 → 브리핑마다 소식, 메뉴에서 뺀 내 관심 링크는 빼고 Premium에 주간 리포트.
 * 2026-11-26: Free도 오늘 브리핑은 끝까지 듣고 지난 소식만 하루 몇 개, 맹고 AI 질문 줄은 뺐다(파는 혜택이 아니라서, 기능은 그대로)
 * 2026-12-05: Free는 브리핑 하루 한 번 + '이 글 듣기' 하루 몇 개
 * 2026-12-01 SEO 점검·결제 페이지 개편에 맞춤: 이번 주 리포트는 Free도 받고(일정 미리 보기·딥리서치 요약), Premium은 시나리오 전부·딥리서치 전체와 음성·결과 알림, 무료 체험
 * 2027-01-02: 일정의 시나리오·결과와 증시 분석은 Free도 전부(사용자 '프리에게도 다 보이게 하는거 어때' → '응 이대로 진행하고'), Premium은 결과 알림·딥리서치 전체와 음성
 * 2026-12-07 앵커 판: 스토어 설명 'Free와 Premium'과 같게 Free는 앵커 브리핑 앞부분(components/listen/AnchorPanel), Premium은 앵커 브리핑 전체·장중 급변 알림(켠 분만, pipeline/src/breaking.ts)
 * 2026-12-12: 1분 긴급 브리핑 알림은 앱 알림을 켠 모두에게, 왜 그런지는 Premium만(사용자 '푸시알림은 Free도 받게 하자. 그런데 이유는 프리미엄만 보게')
 * 2026-12-25 프리미엄 강점 정리(사용자 '1,2,3번까지 해'): Premium은 '이번 주 승부처 한 흐름'(리포트 시나리오 → 결과 알림)과 '장중 급변 땐 왜'를 맨 앞에,
 * 듣기는 그 뒤. Free는 출근길 앵커 브리핑을 끝까지, 퇴근길은 앞부분 → 2027-01-02부터 퇴근길도 끝까지(사용자 '응 풀자'). 맹고 AI 질문 수는 혜택으로 내세우지 않는다(11-26과 같게)
 */
function planItems(l: PlanLimits): string[] {
  const plus = l.id === "plus";
  const archive = l.archiveDays == null ? "받은 소식 무제한 보관" : `받은 소식 ${archiveLabel(l.archiveDays)} 보관, 북마크는 계속`;
  if (plus)
    return [
      "이번 주 일정의 결과가 나오면 바로 알림",
      "딥리서치 전체와 약 2분 음성",
      "장중 급변 땐 1분 긴급 브리핑을 왜 그런지까지",
      ...(l.audio ? ["오늘 소식 듣기 출퇴근 두 번 모두, 지난 소식까지 무제한"] : []),
      `출근길·퇴근길 브리핑마다 소식 ${l.dailyItems}개`,
      archive,
      `처음 구독하면 ${TRIAL_DAYS}일 무료 체험`,
    ];
  return [
    `출근길·퇴근길 브리핑마다 소식 ${l.dailyItems}개`,
    ...(l.audio
      ? ["앵커 브리핑 끝까지, 출퇴근 브리핑 두 번 모두 소식 듣기 무제한"]
      : ["앵커 브리핑 출근길·퇴근길 모두 끝까지 듣기", "오늘 소식 이어 듣기 하루 한 번", ...(l.dailyListens > 0 ? [`다른 소식 음성 듣기 하루 ${l.dailyListens}개`] : [])]),
    "이번 주 경제 일정: 시나리오와 결과까지 전부, 딥리서치 요약",
    "장중 급변 땐 1분 긴급 브리핑 알림",
    archive,
  ];
}

/**
 * 자주 묻는 질문. 플랜 숫자는 plans 표 값. 검색·AI 답변이 그대로 옮겨 가도 맞도록 답의 첫 문장에 결론을 쓴다
 */
const faq = (free: PlanLimits, plus: PlanLimits): [string, string][] => [
  // 영문 이름·만든 회사를 같이 적어 '망고'·비슷한 이름의 다른 서비스와 헷갈리지 않게 한다(2026-11-06)
  [
    "맹고는 어떤 앱인가요?",
    `${SITE_DEFINITION} 영문 이름은 ${SITE_NAME_EN}이고, ${COMPANY_NAME}(${COMPANY_NAME_EN})가 만들어요. 경제 소식을 골라 같은 사건 기사는 하나로 묶어 출처와 함께 요약하고, 그 소식이 나에게 어떤 영향을 줄지 짚어 드려요. 웹에서 바로 쓰고, ${
      PLAY_STORE_URL ? "Android·iPhone 앱은 Google Play·App Store에서 받아요." : "iPhone 앱은 App Store에서 받아요. Android 앱은 곧 Google Play에 나와요."
    }`,
  ],
  // 2026-12-07 앵커 판: 앵커 브리핑(스토어 설명 '▶ 앵커 브리핑'과 같은 말). 목소리는 설정 > 목소리(여성·남성, profiles.voice)
  [
    "앵커 브리핑은 뭐예요?",
    `그날 주요 이슈를 경제 뉴스 앵커 원고 한 편으로 엮어 AI 앵커가 3분 안쪽으로 들려 드리는 브리핑이에요. 여성·남성 AI 앵커 목소리 가운데 고르고, 원고를 보며 들을 수 있어요. 출근길·퇴근길 모두 Free로 끝까지 듣고, 다 들으면 오늘 소식으로 이어져요.`,
  ],
  // 2026-11-12 재테크하는 직장인: 핵심 질문 '그게 나한테 어떤 영향을 주지?'와 투자 권유를 안 한다는 답을 앞에.
  // 2026-12-10 가입 흐름 점검: 관심 분야를 고르지 않게 된 뒤에도 '관심 분야 소식이…'로 물어 바로 아래 '따로 고르지 않아요'와 어긋났다
  [
    "경제 소식이 나한테 어떤 영향인지도 알려 주나요?",
    "네. 오늘의 이슈 분석에서 받은 소식을 이슈 몇 개로 엮고, 이슈마다 핵심 숫자와 그게 나에게 부담 요인인지 긍정 요인인지, 아니면 지켜볼 변수인지 짚어 드려요. 변동금리 대출이나 미국 주식처럼 내 사정에 비춰 얼마나 달라지는지도 보여 드려요. 내 상황을 알려 주면 더 맞춰지고, 없으면 읽고 듣던 소식과 자주 보는 분야를 바탕으로 짚어요. Free에서도 돼요.",
  ],
  ["사거나 팔라는 말도 하나요?", "아니요. 맹고는 투자를 권하지 않아요. 소식이 무슨 뜻인지, 무엇을 확인해 보면 좋은지만 짚고, 모든 소식에 원문 출처를 붙여요."],
  // 2026-12-10: 묻는 말도 '관심사는 어떻게 정해요?'에서 고를 게 없다는 답에 맞게
  [
    "분야나 관심사를 골라야 하나요?",
    `아니요, 따로 고르지 않아요. 맹고는 ${SECTION_NAMES.join("·")} 소식을 다뤄요. 그 안에서 주식·코인·금리·환율·세금 가운데 무엇을 더 받을지는 읽고 듣고 북마크한 소식과 '덜 받기'를 누른 소식에 맞춰 계속 맞춰요.`,
  ],
  ["어떤 소식을 모아요?", `${SECTION_NAMES.join("·")} 소식을 국내 언론사와 해외 매체에서 모아요. 여러 곳에서 같은 소식을 다루면 하나로 묶고, 많이 다룬 소식을 먼저 놓고, 모든 소식에 원문 출처와 사진을 붙여요.`],
  ["해외 소식도 한국어로 받을 수 있나요?", "네. 해외 매체와 공식 블로그의 영어 글도 한국어로 요약해요. 원문 링크가 함께 붙어서 필요하면 바로 원문을 확인할 수 있어요."],
  // 2026-12-01 알림 시각 고정(core/kst BRIEFING_TIMES). 그 전엔 '처음은 오전 7시·오후 6시, 설정에서 바꿔요'. 2026-12-13 토·일은 알림 없음, 2026-12-25 공휴일도(core/kst isPushDay)
  ["소식은 언제 와요?", `출근길·퇴근길 하루 두 번 와요. 매일 ${BRIEFING_AM_LABEL}(출근길)과 ${BRIEFING_PM_LABEL}(퇴근길)에 브리핑이 도착하고, 앱에서 알림을 켜 두면 평일에는 그 시각에 알려 드려요. 토·일·공휴일에는 알림 없이 브리핑만 열려요.`],
  // 2026-11-12 '더 보기'(lib/more.ts): 맹고 '하나 더 받기'를 대신한다
  ["소식을 더 보고 싶으면요?", `브리핑을 다 받은 뒤 '소식 ${MORE_STEP}개 더 보기'를 누르면 그날 나온 소식을 더 보여 드려요. 이미 받은 소식과 같은 사건은 빼고, 더 볼 소식이 없을 때까지 받을 수 있어요. Free도 똑같이 돼요.`],
  [
    "음성으로 들을 수 있나요?",
    // 2026-11-10: 첫 화면이 '귀로 들어요'인데 답이 'Premium에서'로 시작해 Free는 못 듣는 것처럼 읽혔다 → Free가 듣는 몫부터
    free.audio
      ? "네. 브리핑 듣기를 누르면 소식을 끝까지 이어서 읽어 주고, 앱에서는 화면을 꺼도 계속 들려요."
      : // 2026-12-05: Free는 브리핑 하루 한 번(그날 먼저 들은 출근길·퇴근길 하나, lib/listen-free.ts) + '이 글 듣기' 하루 몫
        `네. 앵커 브리핑은 Free도 출근길·퇴근길 모두 끝까지 들어요. 오늘 소식은 하루 한 번, 출근길이나 퇴근길 브리핑 하나를 기본 목소리로 이어서 들어요.${free.dailyListens > 0 ? ` 다른 소식은 '이 글 듣기'로 하루 ${free.dailyListens}개까지예요.` : ""} Premium은 오늘 소식도 출퇴근 두 번 모두, 지난 소식까지 제한 없이 문장이 자연스럽게 이어지는 AI 목소리로 들어요. 앱에서는 화면을 꺼도 계속 들려요.`,
  ],
  ["운전 중이나 손을 쓰기 어려울 때도 들을 수 있나요?", "네. 브리핑 듣기를 누르면 소식을 끝까지 이어서 읽어 주고, 앱에서는 화면을 꺼도 계속 들려요. 운전할 때는 출발 전에 재생을 눌러 두면 화면을 보지 않고 들을 수 있어요."],
  ["증시가 왜 움직였는지도 볼 수 있나요?", "네. 증시 메뉴에서 코스피가 오르내린 이유를 한 줄과 한 달 그래프로 보고, 코스닥·미국 증시·환율·금리·유가도 한곳에서 봐요. 크게 움직인 날은 기사로 쓴 분석과 관련 기사까지 Free로 볼 수 있어요."],
  // 2027-01-02: Free도 일정·시나리오·결과 전부와 딥리서치 요약, Premium은 딥리서치 전체와 음성·결과 알림
  [
    "이번 주 경제 일정은 뭐예요?",
    "매주 월요일 아침, 이번 주에 나올 주요 발표와 결과에 따라 달라지는 것을 미리 정리한 거예요. Free도 모든 일정의 시나리오와 결과를 보고, 주요 일정의 딥리서치는 요약까지 봐요. Premium은 딥리서치 전체와 약 2분 음성까지 보고, 일정의 결과가 나오면 바로 알림으로 받아요.",
  ],
  ["원문은 어디서 읽어요?", "모든 소식에 원문 링크가 있어요. 맹고는 요약과 다시 쓴 전체 글을 보여 주고, 원문은 출처에서 읽을 수 있어요."],
  [
    "소식에 대해 더 물어볼 수 있나요?",
    `네. 소식 화면 오른쪽 아래 물어보기 버튼을 누르면 궁금한 걸 글이나 말로 AI에게 물어볼 수 있어요. 읽던 소식을 바탕으로 물은 것부터 바로 답하고, 소식과 관계없는 질문에도 답해요. Free도 하루 ${ASK_DAILY.free}번까지 물어볼 수 있어요.`,
  ],
  // 2026-12-01 SEO 점검: '지난 소식 듣기 무제한'이 Free 혜택처럼 읽히고 '이번 주 리포트는 Premium'이 틀렸다 → Free 답과 Premium 답을 나눈다
  [
    "무료로 얼마나 쓸 수 있나요?",
    `Free로 출근길·퇴근길 브리핑마다 소식 ${free.dailyItems}개를 받아요. 오늘의 이슈 분석, 이번 주 경제 일정과 딥리서치 요약, ${
      free.archiveDays == null ? "받은 소식 무제한 보관" : `받은 소식 ${archiveLabel(free.archiveDays)} 보관`
    }도 Free로 써요.${!free.audio ? ` 앵커 브리핑은 출퇴근 모두 끝까지 듣고, 오늘 소식은 하루 한 번${free.dailyListens > 0 ? `, 다른 소식은 하루 ${free.dailyListens}개까지` : ""} 들어요.` : ""}`,
  ],
  [
    "Premium은 얼마예요?",
    `${monthlyPrice(plus)}${discountPct(plus) > 0 ? `(정가 ${plus.listPriceKrw!.toLocaleString("ko-KR")}원에서 ${discountPct(plus)}% 할인)` : ""}이에요. 처음 구독하면 ${TRIAL_DAYS}일 무료 체험이 있고, 결제는 ${
      PLAY_STORE_URL ? "iPhone·Android" : "iPhone"
    } 맹고 앱에서만 해요. Premium은 이번 주 일정의 결과가 나오면 바로 알림으로 받고, 딥리서치 전체와 약 2분 음성까지 봐요. 평일 장중에 증시가 크게 흔들리면 1분 긴급 브리핑에서 왜 그런지까지 들어요.${
      plus.audio && !free.audio ? " 오늘 소식은 출퇴근 두 번 모두, 지난 소식도 제한 없이 더 자연스러운 AI 목소리로 들어요." : ""
    }`,
  ],
  // 2026-12-07: 장중 급변 알림(pipeline/src/breaking.ts: 평일 09:00~15:40, 하루 한 번까지, Premium에서 켠 사람만). 2026-12-12부터 앱 알림을 켠 모두에게, 왜는 Premium만(core/urgent.ts urgentFreePart)
  // 2026-12-12: 12-09부터 제목만 보내지 않고 1분 긴급 브리핑(core/urgent.ts)이라 '통신사 기사 제목 그대로'를 고쳤다(검색 노출 점검 뒤 사용자 '1, 2 둘 다 해줘').
  // 조건은 core/feed/impact.ts isKoreaMarketShock. FAQPage 구조화 데이터에도 들어간다
  [
    "장중에 증시가 크게 흔들리면 왜 그런지 알려 주나요?",
    "네. 평일 장중에 코스피·코스닥이 3% 넘게 급락·급등하거나 사이드카·서킷브레이커가 발동하면, 왜 그런지 기사에서 찾아 AI 앵커가 1분 긴급 브리핑으로 전해 드려요. 알림은 앱 알림을 켠 분께 하루 한 번까지 보내고, Free는 무슨 일이 있었는지까지, Premium은 왜 그런지까지 들어요.",
  ],
  ["Premium은 언제든 해지할 수 있나요?", "네. 결제한 스토어(App Store·Google Play)의 구독 관리에서 언제든 해지할 수 있어요. 해지해도 이미 결제한 기간이 끝날 때까지는 Premium으로 써요."],
];

/** 소식 하나를 듣는 데 걸리는 시간(분). 둘러보기 소식 10개 음성이 평균 85초(47~101초, 2026-11-10 확인)라 1.5분으로 어림한다 */
const LISTEN_MIN_PER_ITEM = 1.5;

/**
 * 첫 화면 아래 남색 띠의 하루 시간표(2026-12-07): 브리핑 시각은 고정(core/kst BRIEFING_TIMES, 2026-12-01), 이번 주 리포트는 월요일 아침.
 * 셋째 칸은 사용자 '월요일 아침 / 이번주 리포트' → '이번 주 주요 경제 일정 리포트'(2026-12-07 시안 A2)
 */
const clock = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")}`;
};
const partOf = (hhmm: string) => notifyTimeLabel(hhmm).split(" ")[0];
const SCHEDULE = [
  { time: clock(BRIEFING_TIMES.am), label: `${partOf(BRIEFING_TIMES.am)} 출근길 브리핑` },
  { time: clock(BRIEFING_TIMES.pm), label: `${partOf(BRIEFING_TIMES.pm)} 퇴근길 브리핑` },
  { time: "월요일 아침", label: "이번 주 주요 경제 일정" },
];

/**
 * 서비스 흐름(2026-12-01 사용자 D안: '매일 경제 뉴스를 핵심만 요약해 출퇴근 시간에 브리핑(음성 듣기) → 이번 주 리포트에서 주요 경제 일정과 그 결과에 따라 시장에 미칠 영향을 딥리서치로 → 결과가 나오면 앱 알림').
 * 2026-12-07 시안 A2(사용자 '여기 공백이 너무 많아'): 따로 있던 큰 제목을 세 칸의 제목으로 나눠 이어 읽힌다('오늘 경제는 핵심만, 이번 주 일정은 깊이, 결과는 알림으로').
 * 시각은 바로 위 남색 띠에 있어 칸마다 적지 않는다. 단계마다 실제 화면 한 장(오늘 출근길 · 이번 주 리포트 · 받은 알림), 3단계(결과 알림)만 Premium 왕관(2026-12-01 사용자, 일정은 2027-01-02부터 누구나)
 */
const FLOW: { title: string; body: string; shot: StaticImageData; alt: string; premium: boolean }[] = [
  {
    title: "오늘 경제는 핵심만,",
    // 2027-01-02 사용자 '앱 소개 글이랑 이미지도 최신 내용으로 넣자': 사진을 모두 12-30 실제 화면으로, 첫 칸 글은 지금 브리핑 차례대로
    body: "아침엔 밤사이 미국 증시와 오늘 움직일 포인트를, 저녁엔 장 마감과 그 이유를 앵커가 짚어요.",
    shot: todayShot,
    alt: "맹고 출근길 브리핑 화면: 국내 증시 상승·하락 비율, 밤사이 미국 증시, 오늘 움직일 포인트",
    premium: false,
  },
  {
    title: "이번 주 일정은 깊이,",
    body: "주요 경제 일정이 무엇을 다루는지, 결과에 따라 시장이 어떻게 움직일지 미리 분석해요.",
    shot: reportShot,
    alt: "12월 마지막 주 경제 일정: 한국 11월 산업활동 결과와 직전 값, FOMC 의사록, 12월 수출",
    premium: false,
  },
  {
    title: "결과는 알림으로",
    body: "미리 본 시나리오 가운데 무엇이 됐는지 짚고, 평일 장중에 증시가 크게 흔들려도 바로 알려 드려요.",
    shot: alertsShot,
    alt: "받은 알림 화면: 퇴근길 브리핑, 한국 산업활동 결과 알림, 이번 주 경제 일정",
    premium: true,
  },
];

/**
 * 듣고, 읽고, 물어보는 것(2027-01-02 증시를 더해 네 칸. 처음엔 세 가지, 2026-12-07 사용자 '맹고 AI에게 묻기, 한 사건 소식 묶음, 플레이어 듣기 이런것도 내용 추가하자', 시안 A2).
 * 이슈 분석(영향)·딥리서치는 위 흐름 칸에 있어 뺐고, 보관함은 제목 옆 한 줄로. 화면 윗부분만 보인다(물어보기는 아래쪽 질문 창이라 아랫부분).
 * 사거나 팔라는 말은 하지 않는다(맹고-문서/오늘의-흐름.md)
 */
const STRENGTHS: { title: string; body: string; shot: StaticImageData; alt: string; Icon: typeof IconHeadphones; bottom?: boolean }[] = [
  { title: "원고를 보며 플레이어로 듣기", body: "앵커가 읽는 문단을 짚어 주고, 다 들으면 오늘 소식으로 이어져요.", shot: anchorShot, alt: "앵커 브리핑 플레이어: 원고를 보며 듣는 퇴근길 경제 브리핑", Icon: IconHeadphones },
  { title: "증시가 왜 움직였는지 한 줄로", body: "코스피와 미국 증시가 움직인 이유를 한 달 그래프와 함께 봐요. 크게 오르내린 날은 관련 기사까지 남겨 둬요.", shot: marketShot, alt: "증시 화면: 코스피 한 달 그래프와 크게 움직인 날의 이유", Icon: IconBars },
  { title: "같은 사건은 소식 하나로", body: "같은 사건을 다룬 기사 여러 개를 요약 하나로 묶고, 언론사와 원문 링크는 그대로 남겨요.", shot: articleShot, alt: "같은 사건을 다룬 기사를 묶어 두 줄로 요약한 11월 수출 소식", Icon: IconLayers },
  { title: "궁금하면 맹고 AI에게 묻기", body: "소식에 맞춘 예상 질문을 누르거나, 글·말로 직접 물어봐요.", shot: askShot, alt: "소식 화면에서 연 물어보기 창과 예상 질문 세 개", Icon: IconChat, bottom: true },
];

/**
 * 화면을 보기 어려운 순간들(2026-10-27 사용자: 손 시린 날·만원 지하철·운전 중). 2026-12-07 사용자 '출퇴근길 만원 지하철, 운전중 듣기, 비오거나 눈이 와도 듣기 가능
 * 이런걸 설명하는거야': 상황을 제목으로, 기능 소개 뒤 맨 아래에(시안 A2).
 * 2026-12-01 사용자 '실제 사람 이미지로, 한국인'(만원 지하철·운전 중·겨울 출근길 참고 사진): AI(gpt-image-2)로 만든 한국 출퇴근 장면 사진(실존 인물 아님, 아래에 'AI로 만든 이미지' 안내)
 */
const MOMENTS: { title: string; body: string; photo: StaticImageData; alt: string }[] = [
  { title: "출근길 만원 지하철에서도", body: "화면 볼 틈이 없어도 이어폰만 꽂으면 오늘 경제 핵심이 들려요.", photo: momentSubway, alt: "출근 시간 붐비는 지하철에서 손잡이를 잡고 무선 이어폰으로 듣고 있는 직장인" },
  { title: "퇴근길 운전하면서도", body: "출발 전에 한 번 눌러 두면 도착할 때까지 앵커가 읽어 줘요.", photo: momentDrive, alt: "해 질 녘 운전 중인 사람과 송풍구 거치대에 꽂힌 휴대폰의 재생 화면" },
  { title: "비나 눈이 오는 날에도", body: "우산을 든 채, 휴대폰은 주머니에 넣어 두고 들으면 돼요.", photo: momentWinter, alt: "눈 오는 아침, 이어폰을 끼고 버스 정류장 옆 인도를 걷는 롱패딩 차림의 출근길 사람들" },
];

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
    ["앵커 브리핑", "그날 주요 이슈를 AI 앵커가 3분 안쪽으로 전해요(출근길·퇴근길 모두 Free로 끝까지)"],
    [
      "브리핑마다",
      plus.dailyItems > free.dailyItems
        ? `소식 Free ${free.dailyItems}개, Premium ${plus.dailyItems}개`
        : `소식 ${free.dailyItems}개, 다 들어도 약 ${Math.round(free.dailyItems * LISTEN_MIN_PER_ITEM)}분`,
    ],
    ["증시", "코스피·미국 증시·환율·금리·유가가 왜 움직였는지 한 줄과 한 달 그래프"],
    ["이번 주 경제 일정", "매주 월요일 아침, 주요 발표와 결과에 따라 달라지는 것"],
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
          {/* 앱 머리말과 같은 '맹고 | 경제 뉴스 브리핑'(2026-12-10 사용자 '경제 뉴스 브리핑 이거로 바꿔', 그 전엔 'AI 앵커 경제 뉴스 브리핑'·'오늘 경제 핵심 요약'). 좁은 휴대폰에서는 뒤 문구를 숨겨 메뉴가 한 줄에 들어가게 한다 */}
          <Link href="/" className="flex min-w-0 items-center gap-2.5 no-underline">
            <span className="text-[22px] font-bold tracking-[-0.035em] text-ink">맹고</span>
            <span aria-hidden="true" className="h-4 w-px bg-line-dark max-[519px]:hidden" />
            <span className="text-[15px] font-medium text-sub max-[519px]:hidden">경제 뉴스 브리핑</span>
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
        {/*
          첫 화면(2026-12-07 사용자 '빈 공간이 많아, 서비스의 정체성과 장점을 명확하게' + '브리핑 여자, 남자꺼 하나씩 듣기'): 남색 방송 스튜디오 바탕(앱 아이콘·스토어 첫 장의 남색)에
          AI 가상 앵커와 방송 자막, 여자·남자 앵커 샘플 듣기(AnchorOnAir). 넓은 화면은 [제목·듣기·시작 | 앵커 사진], 휴대폰은 제목 → 사진 → 듣기·시작. 아래 띠는 하루 시간표(시안 A2).
          'AI 앵커'의 망고 글자는 스토어 첫 장의 '앵커'와 같다(남색 위 흰 글자 밑에 형광펜을 그으면 읽기 어렵다, globals.css outcome-mark)
        */}
        {/* 넓은 화면은 남색 첫 화면이 머리(64px+선 1px) 아래 화면 높이를 다 채우고 시간표 띠가 화면 맨 아래에 닿는다: 화면이 남으면 아래 칸 제목이 반쯤 걸쳐 보였다
            (2026-12-07 사용자 '한 페이지에 이렇게 밑에 내용이 잘려??'). 남는 높이는 띠 위 내용의 위아래로 나눈다.
            높이 820px 이하(short-wide, 노트북)는 위아래 여백·띠를 줄이고 사진을 남는 높이에 맞춰(머리 65 + 여백 56 + 띠 90 = 211px) 720px 화면까지 띠가 다 보이게 한다. 왼쪽 글 칸이 492px라 사진은 그보다 작아지지 않는다 */}
        <section aria-labelledby="hero-title" className="keep-light bg-[#1F2340] text-white md:flex md:min-h-[calc(100svh-65px)] md:flex-col">
          <div className="mx-auto grid w-full max-w-[1100px] gap-x-12 gap-y-7 px-5 pt-9 pb-11 md:my-auto md:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)] md:grid-rows-[auto_1fr] md:pt-11 md:pb-12 lg:gap-x-16 short-wide:pt-6 short-wide:pb-8">
            <div className="md:self-end">
              {/* 360px 휴대폰부터 넓은 화면까지 줄마다 한 줄(글자 크기를 화면 폭에 맞춘다). 로그인·스토어 첫 장은 '앵커가 브리핑해요' */}
              {/* 글자색은 h1에 바로 준다: 섹션의 .keep-light가 color를 ink(남색)로 되돌려 text-white가 물려 오지 않는다(2026-12-07 남색 위 남색 글자로 '오늘의 경제 뉴스'가 안 보였다) */}
              <h1 id="hero-title" className="text-[clamp(28px,8.2vw,40px)] leading-[1.24] font-extrabold tracking-[-0.045em] text-white md:text-[clamp(30px,4.2vw,50px)]">
                오늘의 경제 뉴스
                <br />
                <span className="text-mango">AI 앵커</span>가 브리핑해 줘요
              </h1>
              {/* 설명은 스토어 홍보 문구(STORE.md)와 같은 말 */}
              <p className="mt-4 max-w-[480px] text-[16.5px] leading-relaxed font-medium text-white/75 md:mt-5 md:text-[18px]">
                출근 전에 다 읽기 어려운 경제 뉴스, AI 앵커가 3분 안쪽으로 브리핑해 드려요. 같은 사건 기사는 하나로 묶어 요약하고, 그게 나한테 어떤 영향을 주는지 짚어요.
              </p>
            </div>
            <AnchorOnAir photoClassName="md:col-start-2 md:row-span-2 md:row-start-1 md:self-center short-wide:max-h-[max(492px,calc(100svh-211px))]" controlsClassName="md:self-start">
              {/* 로그인 전: 가입(2026-11-29 둘러보기 없앰). 로그인 뒤: 내 브리핑. 스토어 링크는 앱 안에는 안 보인다(앱은 이 페이지 대신 로그인·오늘로 간다, proxy.ts).
                  PC(넓은 화면)는 QR을 둔다: 출퇴근길에 쓰는 건 휴대폰이라 찍어서 바로 받게(2026-11-11) */}
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/12 pt-7">
                <AuthLink signedOut={START} signedIn={OPEN} className="btn min-h-14 px-8 text-[17px]" />
                <div className="flex items-center gap-4">
                  <AppQr spot="landing" size={76} className="hidden lg:block" />
                  <p className="flex flex-col">
                    {/* 스토어로 바로 가지 않고 앱 받기(/go/app)를 거쳐 어느 채널에서 온 사람이 눌렀는지 센다(2026-12-09, lib/channels.ts) */}
                    <StoreLink dark href={storeHref("landing", "ios")} label="App Store에서 받기" />
                    {PLAY_STORE_URL && <StoreLink dark href={storeHref("landing", "android")} label="Google Play에서 받기" />}
                  </p>
                </div>
              </div>
            </AnchorOnAir>
          </div>
          <div className="border-t border-white/10">
            {/* 세 칸 모두 같은 글꼴·크기·줄 높이라 아래 이름 줄이 같은 높이에 온다('월요일 아침'은 360px 휴대폰 한 칸에도 한 줄) */}
            <ul aria-label="맹고가 오는 때" className="mx-auto grid max-w-[1100px] grid-cols-3 divide-x divide-white/10 px-5">
              {SCHEDULE.map(({ time, label }) => (
                <li key={label} className="py-4 pl-3 first:pl-0 sm:pl-6 md:py-6 md:pl-10 short-wide:py-4">
                  <p className="text-[19px] leading-[1.2] font-extrabold tracking-[-0.03em] whitespace-nowrap text-mango tabular-nums md:text-[26px]">{time}</p>
                  <p className="mt-1 text-[13px] leading-[1.4] font-semibold text-white/72 md:text-[15.5px]">{label}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 서비스 흐름(2026-12-01 사용자 D안, 2026-12-07 시안 A2): 큰 제목을 세 칸의 제목으로 나눴다. 휴대폰은 단계마다 [글 | 화면] 한 줄 */}
        <section aria-labelledby="flow-title" className="mx-auto max-w-[1100px] px-5 py-12 md:py-20">
          <h2 id="flow-title" className="sr-only">
            맹고가 하는 일
          </h2>
          <ol className="grid gap-9 md:grid-cols-3 md:gap-8">
            {FLOW.map((s) => (
              <li key={s.title} className="grid grid-cols-[minmax(0,1fr)_40%] items-start gap-4 md:flex md:flex-col md:gap-0">
                <div>
                  <h3 className="text-[22px] leading-[1.3] font-extrabold tracking-[-0.045em] md:text-[clamp(24px,2.6vw,30px)]">
                    {s.title}
                    {s.premium && (
                      <>
                        {" "}
                        <Crown className="inline-block size-[0.8em] align-[-0.1em]" />
                        <span className="sr-only">(Premium)</span>
                      </>
                    )}
                  </h3>
                  <p className="mt-2 text-[14.5px] leading-[1.6] font-medium text-pretty text-sub md:mt-3 md:text-[16px]">{s.body}</p>
                </div>
                <Image
                  src={s.shot}
                  alt={s.alt}
                  sizes="(min-width: 768px) 340px, 40vw"
                  className="aspect-[600/860] w-full rounded-[16px] border border-line object-cover object-top md:mt-6 md:rounded-[24px]"
                />
              </li>
            ))}
          </ol>
        </section>

        {/* 듣고, 읽고, 물어보는 것(2026-12-07 시안 A2, 사용자 '너무 허전해. 잘 맞춰봐'): 제목은 한 줄, 같은 줄 끝에 보관함. 화면을 같은 높이로 나란히(좁은 태블릿은 두 칸씩)(휴대폰은 [글 | 화면]) */}
        <section aria-labelledby="inside-title" className="border-t border-line">
          <div className="mx-auto max-w-[1100px] px-5 py-12 md:py-20">
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
              <h2 id="inside-title" className="text-[26px] leading-[1.3] font-extrabold tracking-[-0.045em] text-balance md:text-[clamp(28px,3.4vw,40px)]">
                듣고, 읽고, 물어보는 경제 브리핑
              </h2>
              <p className="flex items-center gap-2 text-[14.5px] font-semibold text-sub md:text-[16px]">
                <IconArchive className="size-[18px] md:size-5" />
                지난 브리핑과 소식은 보관함에 2주 동안 남아요
              </p>
            </div>
            <ul className="mt-7 grid gap-8 md:mt-9 md:grid-cols-2 md:gap-8 lg:grid-cols-4 lg:gap-6">
              {STRENGTHS.map(({ title, body, shot, alt, Icon, bottom }) => (
                <li key={title} className="grid grid-cols-[minmax(0,1fr)_40%] items-start gap-4 md:flex md:flex-col md:gap-0">
                  <div className="md:contents">
                    <h3 className="flex items-start gap-2 text-[19px] leading-[1.32] font-extrabold tracking-[-0.04em] md:order-2 md:mt-5 md:text-[21px]">
                      <Icon className="mt-[0.08em] size-[1.15em]" />
                      <span className="text-balance">{title}</span>
                    </h3>
                    <p className="mt-1.5 text-[14.5px] leading-[1.58] font-medium text-pretty text-sub md:order-3 md:mt-2 md:text-[15.5px]">{body}</p>
                  </div>
                  <Image
                    src={shot}
                    alt={alt}
                    sizes="(min-width: 768px) 340px, 40vw"
                    className={`aspect-[600/820] w-full rounded-[16px] border border-line object-cover md:order-1 md:rounded-[24px] ${bottom ? "object-bottom" : "object-top"}`}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="moments-title" className="border-t border-line">
          <div className="mx-auto max-w-[1100px] px-5 py-12 md:py-20">
            <h2 id="moments-title" className="text-[26px] leading-[1.3] font-extrabold tracking-[-0.045em] text-balance md:text-[clamp(28px,3.4vw,40px)]">
              읽을 수 없을 땐, 들으면 돼요
            </h2>
            <ul className="mt-6 grid gap-5 md:mt-9 md:grid-cols-3 md:gap-8">
              {MOMENTS.map(({ title, body, photo, alt }) => (
                <li key={title} className="grid grid-cols-[42%_minmax(0,1fr)] items-center gap-4 md:block">
                  <Image src={photo} alt={alt} sizes="(min-width: 768px) 340px, 42vw" className="aspect-square h-auto w-full rounded-[16px] object-cover md:aspect-[4/3] md:rounded-[24px]" />
                  <div>
                    <h3 className="text-[18px] leading-[1.32] font-extrabold tracking-[-0.04em] md:mt-5 md:text-[21px]">{title}</h3>
                    <p className="mt-1.5 text-[14.5px] leading-[1.55] font-medium text-pretty text-sub md:mt-2 md:text-[15.5px]">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[12px] font-medium text-sub md:mt-5 md:text-[12.5px]">사진은 AI로 만든 이미지예요.</p>
          </div>
        </section>

        {/* '맹고가 다루는 분야'(공개 분야 페이지로 잇는 카드)는 공개 페이지를 없애며 뺐다(2026-12-01). 다루는 소식은 '한눈에 보기'·FAQ에 있다.
            '시작은 1분이면 돼요' 세 칸은 2026-12-07 뺐다(가입하면 바로 시작한다는 말은 맨 아래 시작하기 칸에 있다) */}
        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-20 border-y border-line bg-snow">
          <div className="mx-auto max-w-[880px] px-5 py-14 md:py-20">
            <h2 id="pricing-title" className="text-center text-[28px] font-extrabold tracking-[-0.045em] md:text-[40px]">
              요금
            </h2>
            <div className="mt-9 grid gap-5 md:grid-cols-2">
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

        {/* 한눈에 보기와 자주 묻는 질문: 넓은 화면은 나란히(2026-12-07, 한 줄씩 아래로 길게 이어져 빈 곳이 컸다) */}
        <div className="mx-auto grid max-w-[1100px] gap-14 px-5 pt-14 md:pt-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <section aria-labelledby="facts-title">
            <h2 id="facts-title" className="text-[28px] font-extrabold tracking-[-0.045em] md:text-[34px]">
              맹고 한눈에 보기
            </h2>
            <dl className="mt-6 border-t border-line">
              {FACTS.map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1 border-b border-line py-3.5 sm:flex-row sm:gap-5">
                  <dt className="shrink-0 text-[14.5px] font-bold text-sub sm:w-[104px]">{k}</dt>
                  <dd className="text-[15.5px] leading-relaxed font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="faq-title">
            <h2 id="faq-title" className="text-[28px] font-extrabold tracking-[-0.045em] md:text-[34px]">
              자주 묻는 질문
            </h2>
            <div className="mt-6 flex flex-col gap-2.5">
              {FAQ.map(([q, a]) => (
                <details key={q} className="tile group p-5 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[16.5px] font-bold">
                    {q}
                    <span aria-hidden="true" className="text-[22px] font-bold text-sub transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-[15px] leading-relaxed font-medium text-sub">{a}</p>
                </details>
              ))}
            </div>
            {/* 질문 목록에 없는 건 문의하기 양식으로(로그인 없이도 된다) */}
            {SUPPORT_EMAIL && (
              <div className="mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 text-[15px] font-semibold text-sub">
                  더 궁금한 게 있으면 <span className="break-all text-ink">{SUPPORT_EMAIL}</span>
                </p>
                <Link href="/contact" className="btn btn-ghost min-h-11 shrink-0 px-5 text-[15px] no-underline">
                  문의하기
                </Link>
              </div>
            )}
          </section>
        </div>

        <section aria-labelledby="cta-title" className="mx-auto max-w-[1100px] px-5 py-14 md:py-20">
          <div className="keep-light flex flex-col items-center gap-6 rounded-3xl bg-mango px-6 py-10 text-center md:flex-row md:px-12 md:py-11 md:text-left">
            {/* 맹고 캐릭터가 있던 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘) */}
            <MangoIcon className="size-24 shrink-0 md:size-28" />
            <div className="flex-1">
              <h2 id="cta-title" className="text-[26px] leading-snug font-extrabold tracking-[-0.045em] md:text-[34px]">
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

/** 스토어 링크. dark는 남색 첫 화면 위(흰 글자) */
function StoreLink({ href, label, dark = false }: { href: string; label: string; dark?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={`inline-flex min-h-10 items-center gap-1 text-[15px] font-semibold no-underline hover:underline ${dark ? "text-white/85" : "text-sky-dark"}`}
    >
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
            sameAs: APP_SAME_AS,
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
