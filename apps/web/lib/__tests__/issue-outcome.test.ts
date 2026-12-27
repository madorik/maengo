import assert from "node:assert/strict";
import { test } from "node:test";
import { dropRepeatedBranches, fitFlowWatch, fixInsightDates, settleBranches } from "../issue-outcome";

const good = [
  { when: "추가 인상 의견이 많으면", then: "금리에 민감한 인터넷주가 먼저 눌릴 가능성. 이미 끝난 회의라 하루 반응에 그칠 여지." },
  { when: "추가 인상 의견이 적으면", then: "석 달 새 크게 빠진 반도체주에 되돌림 여지. 이틀 뒤 고용 발표까지 제한적." },
];
const flow = (over: Record<string, unknown> = {}) => ({ title: "S&P 500 한 주 1.8% 반등", text: "10월 최고치보다 5% 낮은 수준", ids: [1], tag: "", kind: "market", watch: ["12월 30일 미국 12월 FOMC 의사록 공개"], branches: good, ...over }) as never;

test("큰 제목·알림·확인거리의 의사록 날짜를 한국 날짜로, 기사 제목은 그대로", () => {
  const x = fixInsightDates(
    { headline: "뉴욕 반등", push: "12월 30일 연준 의사록 앞둔 뉴욕증시", pushNote: "S&P 500 한 주 1.8% 상승", lead: { fact: "12월 30일 FOMC 의사록 공개", tone: "watch", about: "" }, checks: [{ text: "12월 30일 연준 의사록 확인", id: 1 }], personal: [], flows: [flow({ story: [{ id: 2, title: "연준 12월 30일 의사록 공개", date: "12월 24일" }] })] } as never,
    "2026-12-26",
  );
  assert.equal(x.push, "12월 31일 연준 의사록 앞둔 뉴욕증시");
  assert.equal(x.lead?.fact, "12월 31일 FOMC 의사록 공개");
  assert.equal(x.checks[0]?.text, "12월 31일 연준 의사록 확인");
  assert.deepEqual(x.flows[0]?.watch, ["12월 31일 미국 12월 FOMC 의사록 공개"]);
  assert.equal((x.flows[0] as { story?: { title: string }[] }).story?.[0]?.title, "연준 12월 30일 의사록 공개");
});

test("이어지지 않는 지표를 빼고, 첫 확인거리가 빠지면 갈래도 뺀다", () => {
  const f = flow({ kind: "indicator", title: "미 기업 가격 인상 전망 확대", text: "미국 CFO 설문", watch: ["12월 31일 한국 12월·연간 소비자물가 발표", "12월 31일 미국 FOMC 의사록 공개"], watchDates: ["2026-12-31", "2026-12-31"] });
  const got = fitFlowWatch(f, "미국 기업 재무 책임자 설문, 연준 금리 인상 뒤 물가 전망");
  assert.deepEqual(got.watch, ["12월 31일 미국 FOMC 의사록 공개"]);
  assert.deepEqual(got.watchDates, ["2026-12-31"]);
  assert.equal(got.branches, undefined);
  const same = flow();
  assert.equal(fitFlowWatch(same, "뉴욕 증시가 올랐다"), same);
});

test("쓸 수 없는 갈래는 칸째 빼고 까닭을 남긴다", () => {
  assert.equal(settleBranches(flow()).fault, null);
  const bad = settleBranches(flow({ branches: [{ when: "발효되면", then: "수출 여건 개선" }, { when: "발효가 미뤄지면", then: "개선 시점 지연" }] }));
  assert.match(bad.fault ?? "", /늦어지느냐/);
  assert.equal(bad.flow.branches, undefined);
  assert.equal(settleBranches(flow({ watch: [] })).flow.branches, undefined);
});

test("같은 일정의 갈래는 앞선 이슈 하나에만", () => {
  const got = dropRepeatedBranches([flow(), flow({ title: "근원 PCE 물가 3.4%", watch: ["12월 31일 미국 FOMC 12월 의사록 발표"] }), flow({ title: "다른 이슈", watch: ["1월 14일 금통위 기준금리 결정"] })]);
  assert.ok(got[0]?.branches);
  assert.equal(got[1]?.branches, undefined);
  assert.ok(got[2]?.branches);
});

test("너무 먼 일은 확인거리에서 빼고, 날짜를 모르면(견주는 스크립트) 그대로", () => {
  const f = flow({ kind: "company", title: "데이터센터 투자 확정", text: "전력 계약 체결", watch: ["2029년 데이터센터 완공", "1월 15일 데이터센터 전력 계약 공시"], watchDates: ["", "2027-01-15"] });
  const got = fitFlowWatch(f, "데이터센터 전력 계약", "2026-12-18");
  assert.deepEqual(got.watch, ["1월 15일 데이터센터 전력 계약 공시"]);
  assert.deepEqual(got.watchDates, ["2027-01-15"]);
  assert.equal(got.branches, undefined);
  assert.equal(fitFlowWatch(f, "데이터센터 전력 계약").watch?.length, 2);
  // 회사 전략회의는 결과가 밖으로 나오지 않는다(12-21 퇴근길 연습)
  const inside = flow({ kind: "company", title: "삼성전자 HBM 점유율 1위 전망", watch: ["12월 23일 삼성전자 DS 전략회의"], watchDates: ["2026-12-23"], branches: undefined });
  assert.deepEqual(fitFlowWatch(inside, "삼성전자 HBM", "2026-12-21").watch, []);
});

test("다른 나라 중앙은행 일정은 '다음에 볼 것'에 두지 않는다(2026-12-27 사용자 '중앙은행은 한국, 미국, 중국, 일본 정도만')", () => {
  const f = flow({ title: "주요국 금리 줄줄이 인상", text: "일본은행 1.5%로 인상", watch: ["내년 2월 영국 중앙은행 금리 결정", "1월 28일 미국 금리 결정"] });
  assert.deepEqual(fitFlowWatch(f, "연준과 일본은행이 기준금리를 올렸다", "2026-12-18").watch, ["1월 28일 미국 금리 결정"]);
});

test("무역·수출통제 이슈에는 연준 의사록을 붙이지 않는다. 우리 글이 금리를 말하면 둔다(12-28 아침 연습)", () => {
  const source = "주미 중국대사관이 단호 대응을 경고했다. 연준 금리 인상 뒤 뉴욕 증시는 올랐다.";
  const chips = flow({ title: "미중 반도체 갈등 재점화", text: "중국, 미국 반도체 수출통제법 절차 중단 촉구", watch: ["12월 31일 미국 FOMC 의사록"], branches: [{ when: "추가 인상 의견이 많으면", then: "반도체주가 먼저 눌릴 가능성" }] });
  const got = fitFlowWatch(chips, source, "2026-12-28");
  assert.deepEqual(got.watch, []);
  assert.equal(got.branches, undefined);
  const rates = flow({ title: "관세에 물가 다시 들썩", text: "관세 인상분이 물가에 번져 연준 금리 부담", watch: ["12월 31일 미국 FOMC 의사록"] });
  assert.equal(fitFlowWatch(rates, source, "2026-12-28"), rates);
});
