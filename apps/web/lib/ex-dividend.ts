import { josa } from "@maengo/core/josa";

// 배당락 그림 설명의 글(components/today/ExDividend.tsx, 2026-12-29). 당일(오늘)과 전날 퇴근길(내일·월요일)이 말만 다르다

/**
 * 그해 결산 배당 몫이 지수로 얼마쯤인지(증권가 추정). 해마다 크게 달라(2025년 말 기준일 결산배당은 시가총액의 0.32%) 확인한 해에만 적고, 없는 해엔 숫자 없이 말한다.
 * 2026: 코스피200 이론 배당락 1.24%(대신증권 2026-12-16), 12월 기준일 결산배당은 시가총액의 1.15%(2026-12-23 보도)
 */
const INDEX_SHARE: Record<string, string> = { "2026": "1% 안팎" };

export interface ExDividendText {
  mean: string;
  /** 배당을 받는 사람·못 받는 사람 */
  had: string;
  not: string;
  why: string;
  checks: string[];
}

/** when은 '오늘'·'내일'·'월요일', date는 배당락일 */
export function exDividendText(when: string, date: string): ExDividendText {
  const until = when === "오늘" ? "어제" : "오늘";
  const share = INDEX_SHARE[date.slice(0, 4)];
  return {
    mean: `${when} 산 주식부터 올해 배당을 못 받는 날`,
    had: `${until}까지 산 사람`,
    not: `${when} 산 사람`,
    why: `배당이 빠진 만큼 덜 쳐 주려는 사람이 많아, ${josa(when, "은", "는")} 낮은 값에서 시작하기 쉬움`,
    checks: [
      share ? `코스피로는 ${share}이 배당 몫(증권가 추정), 그보다 크게 내리면 다른 까닭` : "지수도 배당 몫만큼 낮게 시작, 그만큼은 나쁜 소식이 아님",
      `${until}까지 산 사람은 ${when} 팔아도 배당 받음`,
      `배당 기준일을 내년으로 옮긴 회사는 ${josa(when, "과", "와")} 상관없음`,
    ],
  };
}
