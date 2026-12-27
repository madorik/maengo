import assert from "node:assert/strict";
import { test } from "node:test";
import { applyScriptReview, rateProblems, scriptProblemsOf, scriptReviewPrompt, scriptSentences } from "../script-review";

const source = "날짜: 12월 24일 목요일, 출근길\n이슈 1: 뉴욕증시 상승\n나스닥 1.14% 상승. 미국에 상장된 한국 증시 ETF(+2.19%). 전 거래일(12월 23일) 코스피 기관 순매수 9,596억 원. 11월 물가 3.8% 상승, 예상 3.7%.";
const script = [
  "12월 24일 목요일 출근길 경제 브리핑입니다. 미국의 11월 소비자 물가가 3.8% 올라 시장 예상을 웃돌았고, 물가 부담이 쉽게 가라앉지 않고 있다는 평가가 나옵니다.",
  "뉴욕증시는 반도체주 반등에 힘입어 일제히 상승했고, 나스닥은 1.14% 올랐습니다. 전날 크게 내렸던 대형 기술주가 다시 오르면서 투자 심리도 한결 나아졌다는 분석입니다.",
  "우리 증시와 가까운 지표는 엇갈렸습니다. 미국에 상장된 한국 증시 ETF는 2.19% 올랐고, 전 거래일 코스피에서는 기관이 큰 규모로 순매수했습니다.",
  "한편 대형 기술주의 흐름이 이어질지는 다음에 나올 물가 지표에 달려 있다는 관측도 나옵니다. 시장은 물가가 다시 예상을 웃돌지를 눈여겨보고 있습니다.",
  "지금까지 출근길 경제 브리핑이었습니다.",
];
const problem = (key: string, fix: string, kind = "direction") => ({ key, kind, evidence: "", problem: "틀림", fix });

test("문장 번호: 날짜 문장과 맺음 문장은 재검토하지 않는다", () => {
  assert.deepEqual([...scriptSentences(script).keys()], ["1-2", "2-1", "2-2", "3-1", "3-2", "4-1", "4-2"]);
  assert.match(scriptReviewPrompt(script, source, "오늘은 12월 24일"), /^\[오늘\][^\n]*\n오늘은 12월 24일\n\n\[자료\]/);
});

test("AI 답: 모르는 문장·종류·되풀이는 버린다", () => {
  const got = scriptProblemsOf({ problems: [problem("3-1", ""), problem("3-1", "또"), problem("9-9", ""), problem("1-1", ""), problem("2-1", "", "style")] }, script);
  assert.deepEqual(got.map((p) => p.key), ["3-1"]);
  assert.deepEqual(scriptProblemsOf(null, script), []);
});

test("고침은 문장만 바꾸고 나머지는 그대로", () => {
  const fix = "우리 증시와 가까운 지표는 모두 오름세였습니다.";
  const out = applyScriptReview(script, scriptProblemsOf({ problems: [problem("3-1", fix)] }, script), source);
  assert.equal(out.paragraphs[2], `${fix} ${script[2]!.split(". ")[1]}`);
  assert.deepEqual([out.paragraphs[0], out.paragraphs[1], out.paragraphs[3], out.paragraphs[4]], [script[0], script[1], script[3], script[4]]);
  assert.equal(out.notes[0]!.action, "fixed");
});

test("고침에 자료에 없는 숫자·해요체·권유가 있거나 고침이 없으면 그 문장을 뺀다", () => {
  for (const fix of ["", "우리 증시와 가까운 지표는 5.5% 올랐습니다.", "우리 증시와 가까운 지표는 모두 올랐어요."]) {
    const out = applyScriptReview(script, scriptProblemsOf({ problems: [problem("3-1", fix)] }, script), source);
    assert.equal(out.notes[0]!.action, "dropped", fix);
    assert.ok(!out.paragraphs[2]!.includes("엇갈렸습니다"));
  }
});

test("빼면 원고가 너무 짧아지는 문장은 그대로 두고 기록한다", () => {
  const out = applyScriptReview(script, scriptProblemsOf({ problems: [problem("1-2", ""), problem("2-1", ""), problem("2-2", ""), problem("3-2", ""), problem("4-1", "")] }, script), source);
  assert.ok(out.notes.some((n) => n.action === "kept"));
  assert.ok(out.paragraphs.length >= 3 && out.paragraphs.join("").length >= 300);
});

test("짚은 곳이 없으면 원고 그대로", () => {
  assert.deepEqual(applyScriptReview(script, [], source), { paragraphs: script, notes: [] });
});

test("금리 방향: 자료에 한쪽만 있는데 반대로 말한 문장은 AI가 놓쳐도 짚는다", () => {
  const p = ["날짜입니다.", "시장은 내년 1월 추가 금리 인하 가능성을 반영했습니다.", "지금까지 출근길 경제 브리핑이었습니다."];
  assert.deepEqual(rateProblems(p, "시장은 내년 1월 추가 금리 인상 가능성을 반영했어요.").map((x) => x.key), ["2-1"]);
  // 자료가 둘 다 말하거나 아무 말도 없으면 짚지 않는다
  assert.deepEqual(rateProblems(p, "금리 인상 뒤 금리 인하를 기대했어요."), []);
  assert.deepEqual(rateProblems(p, "물가가 올랐어요."), []);
});

test("문장을 빼면 그 문장에 기대는 다음 문장도 같이 뺀다", () => {
  const p = [...script];
  p[2] = "미국에 상장된 한국 증시 ETF는 2.19% 올랐습니다. 이는 국내 증시에 대한 기대가 살아난 영향이라는 풀이가 나옵니다. 한편 전 거래일 코스피에서는 기관이 큰 규모로 순매수했습니다.";
  const out = applyScriptReview(p, scriptProblemsOf({ problems: [problem("3-1", "", "fact")] }, p), source);
  assert.equal(out.paragraphs[2], "한편 전 거래일 코스피에서는 기관이 큰 규모로 순매수했습니다.");
  assert.match(out.notes[0]!.problem, /기대는 다음 문장도 뺌/);
});

test("가리키는 이름이 없는 문장(referent)도 짚을 수 있다", () => {
  assert.deepEqual(scriptProblemsOf({ problems: [problem("3-1", "", "referent")] }, script).map((x) => x.kind), ["referent"]);
});
