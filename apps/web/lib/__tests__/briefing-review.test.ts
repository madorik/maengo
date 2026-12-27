import assert from "node:assert/strict";
import { test } from "node:test";
import { indexPeriod, type IndexPeriod } from "@maengo/core/index-period";
import { applyReview, fixFlowPeriods, periodProblems, shortPeriodPush, problemsOf, reviewPrompt, reviewSummary, reviewTargets, type ReviewEnv } from "../briefing-review";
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
