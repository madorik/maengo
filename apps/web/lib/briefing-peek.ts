// 앱 받기 화면(/get-app)의 휴대폰에 보이는 그날 출근길 브리핑(2026-12-30 사용자 시안 3안 '앱 화면 먼저').
// 사용자 2026-12-30 '상승 하락률이랑 밤사이 미국 증시 오늘 움직일 포인트 이런것도 보여지게해야해. 중요해':
// 세 칸이 있는 것은 국내 장이 열리는 날 출근길뿐이라, 퇴근길이 와도 그날 출근길을 보이고 쉬는 날엔 마지막 거래일 출근길을 보인다.
// 어느 날 것인지는 휴대폰 첫 줄('오늘 출근길'·'12월 30일 출근길')이 그대로 말한다. 테스트: __tests__/briefing-peek.test.ts
import { isOdds, PREVIEW_PUBLIC, type MarketOdds } from "@maengo/core/market-call";
import { addDays, BRIEFING_TIMES, kstDate, notifyTimeMs } from "@maengo/core/kst";
import type { BriefingInsight, MarketPreview } from "./server/briefing-insight";

type Flow = BriefingInsight["flows"][number];

export interface BriefingPeek {
  /** 브리핑 날짜(KST) */
  date: string;
  headline: string;
  /** 큰 제목 아래 근거 한 줄 */
  fact: string;
  /** 오늘 국내 증시: 상승·하락 비율과 이유, 오늘 움직일 포인트 */
  preview: MarketPreview;
  odds: MarketOdds;
  /** 밤사이 미국 증시 숫자 칸 */
  overnight: { title: string; quotes: MarketPreview["quotes"]; basis: string };
  /** 오늘의 이슈 분석(큰 제목이 짚은 이슈는 뺀다, 오늘 화면과 같게) */
  issues: Pick<Flow, "title" | "claim" | "fact" | "figure" | "stance">[];
}

/** 이만큼 지난 것까지 찾는다(분석은 14일 보관) */
const LOOK_BACK_DAYS = 13;

/** 보일 수 있는 날짜의 처음과 끝. 오늘 출근길이 열리기 전(07:10)이면 어제까지 */
export function peekRange(now: Date = new Date()): { from: string; to: string } {
  const today = kstDate(now);
  const to = now.getTime() >= notifyTimeMs(BRIEFING_TIMES.am, now) ? today : addDays(today, -1);
  return { from: addDays(today, -LOOK_BACK_DAYS), to };
}

/** 저장된 공통 이슈 분석에서 화면에 쓸 것만. 비율이나 숫자 칸이 없으면 null(포인트는 없는 날도 있다) */
export function peekOf(date: string, insight: Pick<BriefingInsight, "headline" | "flows" | "lead" | "preview" | "overnight"> | null): BriefingPeek | null {
  const preview = insight?.preview;
  if (!PREVIEW_PUBLIC || !insight?.headline || !preview || !isOdds(preview.odds)) return null;
  const overnight = insight.overnight ?? { title: "밤사이 미국 증시", quotes: preview.quotes, basis: preview.basis };
  if (!overnight.quotes?.length) return null;
  const head = insight.lead?.flow ?? 0;
  return {
    date,
    headline: insight.headline,
    fact: insight.lead?.fact ?? "",
    preview,
    odds: preview.odds,
    overnight,
    issues: insight.flows.filter((_, k) => k !== head).slice(0, 3).map(({ title, claim, fact, figure, stance }) => ({ title, claim, fact, figure, stance })),
  };
}

/** 앱 받기 화면의 큰 글 두 줄. 오늘 것이 아니면(쉬는 날·아침 7시 10분 전) '오늘 브리핑'이라고 하지 않는다 */
export function getAppHeadline(joined: boolean, date: string, now: Date = new Date()): [string, string] {
  if (!joined) return ["경제 뉴스 브리핑,", "앱에서 바로 들어 보세요"];
  return ["가입했어요!", date === kstDate(now) ? "오늘 브리핑이 앱에 있어요" : "브리핑은 앱에 있어요"];
}

/** 못 읽었을 때(DB 오류) 보이는 예. 2026-12-30 출근길에 실제로 나간 브리핑 */
export const PEEK_FALLBACK: BriefingPeek = {
  date: "2026-12-30",
  headline: "뉴욕 3대 지수 이틀째 하락, 반도체주 약세",
  fact: "기술주 약세와 쿠바 공습에 따른 지정학적 긴장에 연말 산타랠리 기대 약화",
  odds: { up: 37, down: 63 },
  preview: {
    odds: { up: 37, down: 63 },
    why: ["미국 반도체 −1.94%, 한국 ETF −0.08% 동반 하락,", "어제 상승 뒤 숨 고르기까지 더해 하락 쪽이 높음"],
    points: [
      { name: "반도체주 약세", reach: "삼성전자·SK하이닉스에 부담", side: "down", quote: { name: "마이크론", pct: -4.54 } },
      { name: "미 국채 금리 상승", reach: "국내 시장금리와 성장주에 부담", side: "down" },
    ],
    watch: { text: "9시 개장 뒤, 외국인이 반도체를 사는지 보기", note: "외국인은 어제 코스피 4,162억 원 순매도" },
    quotes: [],
    basis: "뉴욕 12월 29일 마감 기준",
  },
  overnight: {
    title: "밤사이 미국 증시",
    basis: "뉴욕 12월 29일 마감 기준",
    quotes: [
      { name: "S&P 500", value: "7,393.40", pct: -0.34 },
      { name: "나스닥", value: "24,936.33", pct: -0.62 },
      { name: "필라델피아 반도체", value: "9,634.80", pct: -1.94 },
      { name: "SK하이닉스(미국)", value: "", pct: -3.42 },
      { name: "한국 ETF", value: "", pct: -0.08, note: "사흘째 하락" },
      { name: "원/달러", value: "1,333.00원", pct: -0.52 },
    ],
  },
  issues: [
    { title: "코스피 5200선 회복", claim: "쿠바의 에너지 공급 영향이 작아 국내 증시 충격 제한", figure: { value: "5,238.44", label: "코스피 마감" } },
    { title: "국고채 금리 일제히 상승", claim: "국고채 3·10·30년물 금리 일제히 상승", figure: { value: "+0.10%p", label: "국고채 30년물 금리 상승폭" } },
    { title: "AI 투자 64% 증가 전망", claim: "골드만삭스, 글로벌 AI 투자 내년 64% 증가 전망", figure: { value: "1조8,000억달러", label: "내년 글로벌 AI 투자" } },
  ],
};
