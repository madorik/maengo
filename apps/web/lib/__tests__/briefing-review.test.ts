import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { indexPeriod, type IndexPeriod } from "@maengo/core/index-period";
import { applyReview, avoidLines, expectProblems, housingProblems, fixFlowExpect, fixFlowPeriods, fixFlowRates, fixFlowSizes, periodProblems, rateProblems, withRates, shortPeriodPush, problemsOf, reviewPrompt, reviewSummary, reviewTargets, sizeProblems, type ReviewEnv } from "../briefing-review";
import type { BriefingInsight } from "../server/briefing-insight";

// 2026-12-26 출근길 실제 큰 제목('…해킹에 상승폭 반납…')과 12-26 점검에서 나온 숫자 칸 잘못을 본뜬 브리핑
const insight = (): BriefingInsight => ({
  headline: "비트코인 5만 달러 돌파 뒤 후퇴, 해킹에 상승폭 반납…",
  lead: { fact: "비트코인 한때 5만 120달러", tone: "minus", about: "", flow: 0 },
  push: "비트코인 5만 달러 돌파 뒤 후퇴",
  pushNote: "한때 5만 120달러까지",
  flows: [
    {
      title: "비트코인 5만 달러 돌파 뒤 후퇴",
      text: "거래소 해킹 소식에 상승폭 반납",
      claim: "거래소 해킹 소식에 상승폭 반납",
      fact: "한때 5만 120달러",
      effect: "코인 변동성 확대",
      ids: [1],
      tone: "minus",
      figure: { value: "-4.2%", label: "비트코인 종가" },
    },
    {
      title: "GTX 삼성역 보강 공사",
      text: "보강 기둥 80개 설치",
      claim: "보강 기둥 80개 설치",
      ids: [2],
    },
  ],
  checks: [],
});

const env = (): ReviewEnv => ({
  items: [
    { id: 1, title: "비트코인 5만 달러 돌파 뒤 후퇴", text: "비트코인이 한때 5만 120달러까지 올랐다가 국내 거래소 해킹 소식에 4.2% 내렸다." },
    { id: 2, title: "GTX 삼성역 보강", text: "보강 대상 기둥 8개를 내년 3월까지 고친다." },
  ],
  known: "코스피 5,246.43",
  advises: (t) => /사세요|팔아/.test(t),
  date: "2026-12-26",
});

test("검수할 칸: 큰 제목·아래 한 줄·알림 두 줄·이슈 줄마다 제목·핵심 한 줄·사실·의미·큰 숫자 이름표", () => {
  const keys = reviewTargets(insight()).map((t) => t.key);
  assert.deepEqual(keys, ["headline", "headlineFact", "push", "pushNote", "f1.title", "f1.claim", "f1.fact", "f1.effect", "f1.figure", "f2.title", "f2.claim"]);
  const prompt = reviewPrompt({ dayLine: "12월 26일 토요일", slot: "오전", items: env().items, known: ["코스피 5,246.43"], targets: reviewTargets(insight()) });
  assert.match(prompt, /\[소식 1\] 비트코인/);
  assert.match(prompt, /f1\.figure \(이슈 1 큰 숫자 '-4\.2%'의 이름표\): 비트코인 종가/);
});

test("AI 답: 모르는 칸·종류는 버리고 칸마다 처음 것 하나", () => {
  const targets = reviewTargets(insight());
  const got = problemsOf(
    {
      problems: [
        { key: "headline", kind: "wording", problem: "무슨 해킹인지 모름", fix: "a" },
        { key: "headline", kind: "fact", problem: "둘째", fix: "b" },
        { key: "f9.title", kind: "fact", problem: "없는 칸", fix: "" },
        { key: "f1.claim", kind: "style", problem: "모르는 종류", fix: "" },
      ],
    },
    targets,
  );
  assert.deepEqual(got.map((p) => `${p.key}:${p.problem}`), ["headline:무슨 해킹인지 모름"]);
  assert.deepEqual(problemsOf(null, targets), []);
});

test("고침이 그 칸의 거르기를 넘으면 넣는다(큰 제목은 plainHeadline으로 끝 '…'를 뗀다)", () => {
  const { insight: out, notes } = applyReview(insight(), [{ key: "headline", kind: "wording", problem: "무슨 해킹인지 모름", fix: "비트코인 5만 달러 돌파 뒤 후퇴, 거래소 해킹에 상승폭 반납…" }], env());
  assert.equal(out.headline, "비트코인 5만 달러 돌파 뒤 후퇴, 거래소 해킹에 상승폭 반납");
  assert.equal(notes[0]!.action, "fixed");
  assert.equal(notes[0]!.before, "비트코인 5만 달러 돌파 뒤 후퇴, 해킹에 상승폭 반납…");
});

test("소식에 없는 숫자·권유·존댓말 끝·너무 긴 고침은 넣지 않는다", () => {
  for (const fix of ["보강 기둥 12개 설치", "삼성역 일대 아파트 사세요", "보강 기둥 8개를 고쳐요", `보강 대상 기둥 8개 내년 3월까지 보수 ${"공사 기간 교통 통제 ".repeat(12)}`]) {
    const { insight: out, notes } = applyReview(insight(), [{ key: "f2.claim", kind: "wording", problem: "뜻", fix }], env());
    assert.equal(out.flows[1]!.claim, "보강 기둥 80개 설치", fix);
    assert.equal(notes[0]!.action, "kept", fix);
  }
});

test("핵심 한 줄을 고치면 그것을 옮겨 쓴 흐름 글도 같이", () => {
  const { insight: out } = applyReview(insight(), [{ key: "f2.claim", kind: "number", problem: "소식은 8개", fix: "보강 대상 기둥 8개 내년 3월까지 보수" }], env());
  assert.equal(out.flows[1]!.claim, "보강 대상 기둥 8개 내년 3월까지 보수");
  assert.equal(out.flows[1]!.text, "보강 대상 기둥 8개 내년 3월까지 보수");
});

test("못 고친 사실·숫자 잘못은 빼도 되는 칸이면 빼고, 뜻만 어색하면 그대로 둔다", () => {
  const { insight: out, notes } = applyReview(
    insight(),
    [
      { key: "f1.figure", kind: "number", problem: "등락률에 종가", fix: "" },
      { key: "f1.effect", kind: "wording", problem: "막연함", fix: "" },
      { key: "pushNote", kind: "fact", problem: "소식과 다름", fix: "" },
    ],
    env(),
  );
  assert.equal(out.flows[0]!.figure, undefined);
  assert.equal(out.flows[0]!.effect, "코인 변동성 확대");
  assert.equal(out.pushNote, undefined);
  assert.deepEqual(notes.map((n) => n.action), ["dropped", "kept", "dropped"]);
  assert.deepEqual(reviewSummary({ at: "", ms: 0, notes }), { fixed: 0, dropped: 2, kept: 1 });
});

test("큰 숫자 이름표 고침, 알림 제목 고침은 알림 거르기(24자·물음·숫자)를 넘어야", () => {
  const ok = applyReview(insight(), [{ key: "f1.figure", kind: "number", problem: "등락률에 종가", fix: "비트코인 하루 등락" }], env());
  assert.deepEqual(ok.insight.flows[0]!.figure, { value: "-4.2%", label: "비트코인 하루 등락" });
  const long = applyReview(insight(), [{ key: "push", kind: "wording", problem: "뜻", fix: "비트코인 5만 달러 돌파 뒤 거래소 해킹 소식에 4.2% 후퇴" }], env());
  assert.equal(long.insight.push, "비트코인 5만 달러 돌파 뒤 후퇴");
  // 알림 제목을 못 고친 사실 잘못이면 제목·본문을 같이 뺀다(알림은 첫 이슈의 사실 줄로 간다)
  const drop = applyReview(insight(), [{ key: "push", kind: "fact", problem: "소식과 다름", fix: "" }], env());
  assert.equal(drop.insight.push, undefined);
  assert.equal(drop.insight.pushNote, undefined);
});

test("큰 제목을 못 고친 사실 잘못이면 첫 이슈 줄 제목으로", () => {
  const { insight: out, notes } = applyReview(insight(), [{ key: "headline", kind: "fact", problem: "소식에 없는 원인", fix: "" }], env());
  assert.equal(out.headline, "비트코인 5만 달러 돌파 뒤 후퇴");
  assert.equal(notes[0]!.action, "fixed");
});

test("원본은 건드리지 않는다", () => {
  const before = insight();
  applyReview(before, [{ key: "f1.figure", kind: "number", problem: "x", fix: "" }, { key: "headline", kind: "fact", problem: "x", fix: "" }], env());
  assert.deepEqual(before, insight());
});

test("둘째 이슈부터: 부동산 줄 제목이거나 줄 제목·핵심 한 줄의 사실 잘못을 못 고치면 이슈를 통째로 뺀다", () => {
  const three = (): BriefingInsight => {
    const x = insight();
    x.flows.push({ title: "비트코인 ETF 순유입 전환", text: "1255만 달러 순유입", claim: "1255만 달러 순유입", ids: [3] });
    x.lead = { ...x.lead!, flow: 2 };
    return x;
  };
  const e = { ...env(), items: [...env().items, { id: 3, title: "비트코인 ETF 순유출", text: "현물 ETF가 3거래일 연속 순유출을 기록했다." }] };
  const { insight: out, notes } = applyReview(
    three(),
    [
      { key: "f2.title", kind: "rule", problem: "부동산 이야기", fix: "삼성역 보강" },
      { key: "f2.claim", kind: "number", problem: "소식은 8개", fix: "" },
      { key: "f3.title", kind: "fact", problem: "소식은 순유출", fix: "" },
    ],
    e,
  );
  assert.deepEqual(out.flows.map((f) => f.title), ["비트코인 5만 달러 돌파 뒤 후퇴"]);
  assert.deepEqual(notes.map((n) => `${n.key}:${n.action}`), ["f2:dropped", "f3:dropped"]);
  // 큰 제목이 짚던 흐름이 빠지면 첫 흐름으로
  assert.equal(out.lead?.flow, 0);
  // 첫 이슈는 빼지 않는다
  const first = applyReview(three(), [{ key: "f1.title", kind: "fact", problem: "x", fix: "" }], e);
  assert.equal(first.insight.flows.length, 3);
  assert.equal(first.notes[0]!.action, "kept");
});

test("고침에 새로 넣은 숫자 덩어리는 소식에 그 꼴로 있어야", () => {
  const { insight: out, notes } = applyReview(insight(), [{ key: "f1.fact", kind: "number", problem: "x", fix: "한때 4만9천 달러" }], env());
  assert.equal(out.flows[0]!.fact, undefined);
  assert.equal(notes[0]!.action, "dropped");
});

// 2026-12-26 퇴근길 'S&P 500 한 주 7% 반등'(실제 1.8%): 원문 기사가 틀려 소식과만 견준 검수가 못 잡았다
const weekly = (name: string, from: number, to: number): IndexPeriod => indexPeriod(name, [{ day: "2026-12-17", close: from }, { day: "2026-12-18", close: from }, { day: "2026-12-23", close: to }, { day: "2026-12-24", close: to }], "2026-12-26")!;
const periods = [weekly("S&P500", 7301.33, 7430.93), weekly("코스피", 5150.48, 5246.43)];

test("한 주 등락은 우리 종가로 고친다: 큰 제목·알림·이슈 줄, AI를 부르지 않는다", () => {
  const got = { ...insight(), headline: "S&P 500 한 주 7% 반등, 사상 최고치엔 아직 5% 넘게 밑돌아", push: "S&P 500 한 주 7% 반등" };
  const p = periodProblems(got, periods);
  assert.deepEqual(p.map((x) => x.key), ["headline", "push"]);
  for (const x of p) assert.match(x.fix, /1\.8%/, x.key);
  assert.deepEqual(periodProblems(insight(), periods), []);
  assert.deepEqual(periodProblems(got, []), []);
});

test("시트 안 큰 숫자·근거·숫자 목록도 같이 고치고, 맞는 흐름은 받은 그대로", () => {
  const flow = { ...insight().flows[0]!, title: "S&P 500 한 주 7% 반등", figure: { value: "+7%", label: "S&P 500 한 주 등락" }, reasons: ["기술주 반등에 힘입어 S&P 500 지난주 7% 상승", "연말 거래 감소"] };
  const out = fixFlowPeriods(flow, periods);
  assert.ok(out.notes.length >= 2);
  assert.ok(!/7%/.test(JSON.stringify([out.flow.figure, out.flow.reasons]).replace(/1\.7\d?%/g, "")));
  assert.ok(out.flow.reasons!.includes("연말 거래 감소"));
  const same = insight().flows[0]!;
  assert.equal(fixFlowPeriods(same, periods).flow, same);
});

test("기간을 붙여 길어진 알림 제목은 그 지수 마디만(12-27 '코스피 1.86% 상승에도')", () => {
  assert.equal(shortPeriodPush("코스피 한 주 1.86% 상승에도 반도체 지수 하락", 24), "코스피 한 주 1.86% 상승");
  assert.equal(shortPeriodPush("코스피 한 주 1.86% 상승", 24), "코스피 한 주 1.86% 상승");
  assert.equal(shortPeriodPush("반도체 지수 하락에 국내 반도체주까지 줄줄이 흔들", 24), "");
});

// 2026-12-27 아침에 실제로 나간 이슈: 소식은 연준이 더 올린다는데 '금리 인하 시점이 늦춰질 수 있음'
const pceEnv = { ...env(), items: [{ id: 1, title: "근원 PCE 물가 3.4%", text: "미국 근원 PCE 물가가 3.4% 올랐다." }, { id: 2, title: "내년 연준 전망", text: "연준은 내년에 금리를 두 차례 더 올릴 전망이다." }] };
const pce = (claim: string): BriefingInsight => {
  const x = insight();
  return { ...x, flows: [{ ...x.flows[0]!, title: "근원 PCE 물가 3.4%", text: claim, claim, fact: "근원 PCE 물가 3.4% 상승", effect: "물가 부담 지속", figure: undefined }, x.flows[1]!] };
};

test("금리 방향: AI가 '짚은 곳 없음'이라 해도 방향 없는 말로 바꿔 내보낸다", () => {
  const x = pce("물가 부담이 이어지며 금리 인하 시점이 늦춰질 수 있음");
  assert.deepEqual(rateProblems(x, pceEnv).map((p) => p.key), ["f1.claim"]);
  const out = applyReview(x, withRates(x, [], pceEnv), pceEnv);
  assert.equal(out.insight.flows[0]!.claim, "물가 부담이 이어지며 금리 부담이 이어질 수 있음");
  assert.equal(rateProblems(out.insight, pceEnv).length, 0);
  // 바꿀 말을 모르면 사실 줄로
  const odd = pce("금리 인하가 곧 시작된다는 신호");
  assert.equal(applyReview(odd, withRates(odd, [], pceEnv), pceEnv).insight.flows[0]!.claim, "근원 PCE 물가 3.4% 상승");
});

test("금리 방향: AI 고침이 또 반대면 버리고, 맞으면 AI 고침을 쓴다", () => {
  const x = pce("물가 부담이 이어지며 금리 인하 시점이 늦춰질 수 있음");
  const ai = (fix: string) => [{ key: "f1.claim", kind: "fact" as const, problem: "방향", fix }];
  assert.equal(applyReview(x, withRates(x, ai("금리 인하 기대가 약해질 가능성"), pceEnv), pceEnv).insight.flows[0]!.claim, "물가 부담이 이어지며 금리 부담이 이어질 수 있음");
  assert.equal(applyReview(x, withRates(x, ai("물가 부담에 추가 금리 인상 가능성 확대"), pceEnv), pceEnv).insight.flows[0]!.claim, "물가 부담에 추가 금리 인상 가능성 확대");
});

test("금리 방향: 시트 안 글(근거·결과에 따라·확인할 것)도 본다. 갈래 하나가 못 쓰게 되면 갈래를 통째로 뺀다", () => {
  const flow = {
    ...pce("물가 부담 지속").flows[0]!,
    reasons: ["금리 인하 기대 약화", "물가 상승률 3.4%"],
    counter: "금리 인하가 곧 시작된다는 신호",
    branches: [{ when: "물가가 더 오르면", then: "금리 인하 시점이 늦춰질 가능성", signal: "red" as const }, { when: "물가가 꺾이면", then: "부담 완화 가능성", signal: "green" as const }],
  };
  const got = fixFlowRates(flow as never, pceEnv);
  assert.deepEqual(got.flow.reasons, ["금리 부담 지속", "물가 상승률 3.4%"]);
  assert.equal(got.flow.counter, "");
  assert.equal(got.flow.branches?.[0]?.then, "금리 부담이 이어질 가능성");
  assert.equal(got.notes.length, 3);
  const cut = fixFlowRates({ ...flow, branches: [{ ...flow.branches[0]!, then: "금리 인하가 곧 시작된다는 신호" }, flow.branches[1]!] } as never, pceEnv);
  assert.equal(cut.flow.branches, undefined);
  const clean = { ...flow, reasons: ["추가 금리 인상 가능성"], counter: "", branches: undefined };
  assert.equal(fixFlowRates(clean as never, pceEnv).flow, clean);
});

test("금리 방향: 큰 제목은 첫 이슈가 아니라 큰 제목이 짚은 이슈의 소식과 견준다", () => {
  const e = { ...env(), items: [{ id: 1, title: "연준 전망", text: "연준은 내년에 금리를 두 차례 더 올릴 전망이다." }, { id: 2, title: "태국 기준금리", text: "태국 중앙은행이 금리를 내렸다." }] };
  const x = { ...insight(), headline: "태국 중앙은행 금리 인하", lead: { fact: "태국 금리 인하 결정", tone: "plus" as const, about: "", flow: 1 }, push: "연준 금리 인상 전망", pushNote: "" };
  assert.deepEqual(rateProblems(x as BriefingInsight, e), []);
  assert.deepEqual(rateProblems({ ...x, lead: { ...x.lead, flow: 0 } } as BriefingInsight, e).map((p) => p.key), ["headline", "headlineFact"]);
});

test("말만 다듬는 줄 제목 고침은 한 줄 길이까지만, 사실 고침은 길어도 받는다", () => {
  const long = "비트코인 거래소 해킹에 상승폭 반납 뒤 후퇴"; // 23자
  const at = (kind: "wording" | "fact") => applyReview(insight(), [{ key: "f1.title", kind, problem: "뜻", fix: long }], env()).insight.flows[0]!.title;
  assert.equal(at("wording"), insight().flows[0]!.title);
  assert.equal(at("fact"), long);
});

test("숫자의 조건에서 크기가 빠진 칸은 소식의 크기를 넣는다(2026-12-27 일요일 오후 연습)", () => {
  const x: BriefingInsight = {
    headline: "자영업자 대출 1,097조 원, 금리 오르면 이자 1.9조 원 증가",
    push: "금리 오르면 이자 1.9조 원 증가",
    flows: [{ title: "자영업자 이자 부담", text: "", claim: "금리 오르면 자영업자 이자 1조 9천억 원 증가", ids: [1], reasons: ["금리 상승 시 이자 1조 9천억 원 증가", "대출 1,097조 원"] }],
    checks: [],
  } as unknown as BriefingInsight;
  const items = [{ id: 1, title: "자영업자 빚 1,097조…금리 0.25%p 오르면 이자 1.9조↑", text: "금리가 0.25%p 오르면 자영업자의 연간 이자 부담은 1조 9천억 원 늘어요. 대출은 1,097조 원이에요." }];
  const found = sizeProblems(x, items);
  assert.deepEqual(found.map((p) => p.key), ["headline", "push", "f1.claim"]);
  const out = applyReview(x, found, { items, known: "", advises: () => false, date: "2026-12-27" }).insight;
  // 넣으면 40자를 넘어 조건이 든 마디만 남긴다
  assert.equal(out.headline, "금리 0.25%p 오르면 이자 1.9조 원 증가");
  assert.equal(out.flows[0]?.claim, "금리 0.25%p 오르면 자영업자 이자 1조 9천억 원 증가");
  assert.deepEqual(fixFlowSizes(x.flows[0]!, items).reasons, ["금리 0.25%p 상승 시 이자 1조 9천억 원 증가", "대출 1,097조 원"]);
});

test("첫 이슈의 핵심 한 줄이 틀렸는데 못 고치면 그 줄만 빼고 사실 한 줄로 간다", () => {
  const wrong = { key: "f1.claim", kind: "fact" as const, problem: "소식에 없는 원인", fix: "" };
  const { insight: out, notes } = applyReview(insight(), [wrong], env());
  assert.equal(out.flows[0]!.claim, undefined);
  assert.equal(out.flows[0]!.text, "한때 5만 120달러");
  assert.equal(notes[0]!.action, "dropped");
  // 사실 줄도 짚였으면 둘 다 뺄 수 없어 그대로 두고 알린다
  const both = applyReview(insight(), [wrong, { key: "f1.fact", kind: "fact", problem: "소식과 다름", fix: "" }], env());
  assert.equal(both.insight.flows[0]!.claim, "거래소 해킹 소식에 상승폭 반납");
  assert.equal(both.notes[0]!.action, "kept");
  // 뜻만 어색한 것은 빼지 않는다
  assert.equal(applyReview(insight(), [{ ...wrong, kind: "wording" }], env()).insight.flows[0]!.claim, "거래소 해킹 소식에 상승폭 반납");
});

test("검수에서 근거 없다고 나온 말은 원고에 넘기되 숫자가 든 것·뜻 고침은 넘기지 않는다", () => {
  const n = (kind: "fact" | "number" | "wording", problem: string) => ({ key: "f1.claim", kind, problem, before: "x", action: "dropped" as const });
  assert.deepEqual(
    avoidLines({ notes: [n("fact", "신용등급 하향은 하락 원인으로 나오지 않음"), n("fact", "신용등급 하향은 하락 원인으로 나오지 않음"), n("fact", "소식은 3거래일 순유출"), n("wording", "막연함"), n("number", "값이 다름")] }),
    ["신용등급 하향은 하락 원인으로 나오지 않음"],
  );
  assert.deepEqual(avoidLines(undefined), []);
});

test("경제 이슈의 핵심·의미 줄이 집값이면 그 줄만 뺀다(12-26 연습의 소비심리 이슈)", () => {
  const x = insight();
  x.flows[0] = { ...x.flows[0]!, title: "소비심리 3개월째 하락", claim: "집값 전망지수도 12포인트 내려 106", text: "집값 전망지수도 12포인트 내려 106", fact: "12월 소비자심리지수 102.0", effect: "소비 위축은 내수 업종 매출 기대를 낮추는 요인" };
  const found = housingProblems(x);
  assert.deepEqual(found.map((p) => p.key), ["f1.claim"]);
  const { insight: out } = applyReview(x, found, env());
  assert.equal(out.flows[0]!.claim, undefined);
  assert.equal(out.flows[0]!.text, "12월 소비자심리지수 102.0");
  assert.equal(housingProblems(insight()).length, 0);
});

// 2026-12-27 일요일 오후 '한은 물가·성장 함께 고려': 소식은 2029년 전망을 2027년 8월에 공개인데 할 일과 숫자 줄이 '2027년 경제전망'이라 했고 AI 재검토도 넘겼다
test("해가 엉뚱한 것에 붙은 칸은 소식의 해로 고친다: 이슈 줄과 시트 안 항목 모두", () => {
  const items = [{ id: 1, title: "한은, 물가·성장·금융안정 고려해 기준금리 결정", text: "한국은행은 2027년 통화신용정책 운영방향을 공개했어요. 2029년 경제전망은 기존 계획보다 앞당겨 2027년 8월에 공개해요." }];
  const x = {
    headline: "한은 금리 결정에 물가·성장 함께 고려",
    flows: [
      {
        title: "한은 물가·성장 함께 고려",
        text: "",
        claim: "물가·성장을 함께 고려한 금리 결정 방침",
        fact: "2027년 경제전망 공개 앞당김",
        ids: [1],
        reasons: ["2027년 경제전망 8월 공개 계획"],
        numbers: [{ label: "2027년 경제전망 공개", value: "2027년 8월", note: "기존 계획보다 앞당김" }],
        checklist: [{ state: "done", text: "2027년 경제전망 8월 공개 계획" }],
      },
    ],
    checks: [],
  } as unknown as BriefingInsight;
  const found = sizeProblems(x, items);
  assert.deepEqual(found.map((p) => [p.key, p.kind]), [["f1.fact", "number"]]);
  assert.equal(applyReview(x, found, { items, known: "", advises: () => false, date: "2026-12-27" }).insight.flows[0]!.fact, "2029년 경제전망 공개 앞당김");
  const f = fixFlowSizes(x.flows[0]!, items);
  assert.deepEqual(f.reasons, ["2029년 경제전망 2027년 8월 공개 계획"]);
  assert.deepEqual(f.numbers, [{ label: "2029년 경제전망 공개", value: "2027년 8월", note: "기존 계획보다 앞당김" }]);
  assert.equal(f.checklist![0]!.text, "2029년 경제전망 2027년 8월 공개 계획");
});

test("시트 안 항목은 두 번째로 받아 붙은 뒤에도 규칙을 거친다: AI 재검토 앞뒤로 한 번씩", () => {
  const code = readFileSync(new URL("../server/briefing-insight.ts", import.meta.url), "utf8");
  const body = code.slice(code.indexOf("async function reviewDetails("));
  assert.match(body.slice(0, 1800), /fixFlowSizes\([^]*?withoutRepeats\(/);
  assert.match(body, /settle\('재검토 전'\);[^]*?applyDetailReview\([^]*?settle\('재검토 뒤'\);/);
});

test("이미 정해진 일을 '기대'로 쓴 칸은 규칙이 고친다(2026-12-28 무역휴전)", () => {
  const items = [{ id: 1, title: '뉴욕증시 상승 마감, 다우 0.86% 올라', text: '미·중 무역휴전이 6개월 연장된 데 따른 낙관론과 기술주 매수세가 지수 상승을 이끌었어요.' }];
  const base = insight();
  const given = { ...base, flows: [{ ...base.flows[0]!, title: '뉴욕 3대 지수 상승', claim: '무역휴전 연장 기대에 뉴욕 지수 상승', reasons: ['미·중 무역휴전 연장 기대와 연말 기술주 매수세가 상승 뒷받침'], ids: [1] }] } as BriefingInsight;
  const p = sizeProblems(given, items).find((x) => x.key === 'f1.claim');
  assert.deepEqual([p?.kind, p?.fix], ['fact', '무역휴전 연장에 뉴욕 지수 상승']);
  assert.equal(fixFlowSizes(given.flows[0]!, items).reasons?.[0], '미·중 무역휴전 연장과 연말 기술주 매수세가 상승 뒷받침');
});

test("'기대'를 고친 칸도 나머지 규칙(조건 크기·장중)을 함께 거친다(2026-12-28 검토: 한 가지만 고치고 끝났다)", () => {
  const items = [{ id: 1, title: "무역휴전 6개월 연장", text: "미·중 무역휴전이 6개월 연장됐어요. 코스피는 장중 2.5% 올랐어요." }];
  const base = insight();
  const given = { ...base, flows: [{ ...base.flows[0]!, title: "코스피 상승", claim: "무역휴전 연장 기대에 코스피 2.5% 상승", reasons: [], ids: [1] }] } as BriefingInsight;
  const p = sizeProblems(given, items).find((x) => x.key === "f1.claim");
  assert.deepEqual([p?.kind, p?.fix, p?.alt], ["fact", "무역휴전 연장에 코스피 장중 2.5% 상승", ["무역휴전 연장에 코스피 2.5% 상승"]]);
});

// 2027-01-01 퇴근길: 100.2%는 11월 값(직전)인데 '시장 예상'이라고 알림과 화면에 나갔다
const exports_ = (known: string) => {
  const e: ReviewEnv = { items: [{ id: 1, title: "한국 12월 수출 103.5% 증가", text: "12월 수출이 반도체 호조에 전년 대비 103.5% 늘어 사상 처음 1,200억 달러를 넘었다." }], known, advises: () => false, date: "2027-01-01" };
  const base = insight();
  const x = { ...base, headline: "한국 수출 두 배로 껑충", push: "12월 수출 사상 첫 1,200억 달러", pushNote: "시장 예상 100.2% 웃돈 103.5% 증가", flows: [{ ...base.flows[0]!, title: "12월 수출 103.5% 증가", claim: "반도체 호조에 수출 증가", fact: "전년 대비 103.5% 증가", figureNote: "시장 예상 100.2% 상회", reasons: ["시장 예상 100.2%를 웃돈 반도체 수출", "반도체 호조"], ids: [1] }] } as BriefingInsight;
  return { e, x, source: `${e.items[0]!.title}. ${e.items[0]!.text}\n${known}` };
};

test("예상이 아닌 숫자를 시장 예상이라고 한 칸: 자료의 직전 값이면 직전으로, 아니면 뺀다", () => {
  const a = exports_("1월 1일(금) 한국 12월 수출: 결과 전년 대비 103.5% 증가 (시장 예상 없음, 직전 11월 100.2% 증가(전년 대비))");
  const out = applyReview(a.x, expectProblems(a.x, a.source), a.e);
  assert.equal(out.insight.pushNote, "직전 100.2% 웃돈 103.5% 증가");
  assert.deepEqual(out.notes.map((n) => [n.key, n.action]), [["pushNote", "fixed"]]);
  const f = fixFlowExpect(a.x.flows[0]!, a.source).flow;
  assert.equal(f.figureNote, "직전 100.2% 상회");
  assert.deepEqual(f.reasons, ["직전 100.2%를 웃돈 반도체 수출", "반도체 호조"]);

  const b = exports_("한국 12월 수출, 100.2% 웃돌면 반도체 기대");
  assert.equal(applyReview(b.x, expectProblems(b.x, b.source), b.e).insight.pushNote, undefined);
  const g = fixFlowExpect(b.x.flows[0]!, b.source).flow;
  assert.ok(!g.figureNote);
  assert.deepEqual(g.reasons, ["반도체 호조"]);

  const c = exports_("1월 1일(금) 한국 12월 수출 (시장 예상 100.2% 증가, 직전 98.0% 증가)");
  assert.deepEqual(expectProblems(c.x, c.source), []);
  assert.equal(fixFlowExpect(c.x.flows[0]!, c.source).flow, c.x.flows[0]);
});

test("알림 본문은 근거가 일부만 없어도(ground) 고침이 없으면 뺀다. 화면의 다른 칸은 그대로 둔다", () => {
  const { x, e } = exports_("");
  const p = (key: string) => ({ key, kind: "ground" as const, problem: "근거 없음: 100.2%를 시장 예상이라고 한 점", fix: "" });
  const out = applyReview(x, [p("pushNote"), p("f1.fact")], e);
  assert.deepEqual(out.notes.map((n) => [n.key, n.action]), [["pushNote", "dropped"], ["f1.fact", "kept"]]);
  assert.equal(out.insight.push, x.push);
});

test("가짜 시장 예상 규칙은 브리핑을 만든 직후와 시트 항목을 붙인 뒤 모두 거친다", () => {
  const made = readFileSync(new URL("../server/briefing-review.ts", import.meta.url), "utf8");
  assert.match(made, /function fixByRules\([^]*?expectProblems\([^]*?fixFlowExpect\(/);
  const code = readFileSync(new URL("../server/briefing-insight.ts", import.meta.url), "utf8");
  assert.match(code.slice(code.indexOf("async function reviewDetails(")).slice(0, 2200), /fixFlowExpect\(/);
  // 결과 줄에 일정 제목 뒷마디(기준 숫자)를 넘기지 않는다
  assert.match(code.slice(code.indexOf("async function recentResults(")).slice(0, 1800), /\$\{title\}: 결과 \$\{r\.headline\} \(\$\{eventBasis\(e, r\)\}\)/);
});
