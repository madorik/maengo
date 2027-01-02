import assert from "node:assert/strict";
import { test } from "node:test";
import { applyScriptReview, echoes, periodFixes, rateProblems, scriptProblemsOf, SCRIPT_REVIEW_SYSTEM, scriptReviewPrompt, scriptSentences } from "../script-review";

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

test("금리 방향: 자료에 방향이 없으면 공식 최근 방향으로, AI 고침도 반대면 비운다", () => {
  // 12-26 퇴근길 앵커에 실제로 나간 문장
  const p = ["날짜입니다.", "물가가 다시 오르면 금리 인하 경로를 제약할 수 있는데요.", "지금까지 퇴근길 경제 브리핑이었습니다."];
  const src = "미국 물가가 3.4% 올랐습니다.";
  assert.deepEqual(rateProblems(p, src), []);
  assert.deepEqual(rateProblems(p, src, [], { us: "up", kr: "up" }).map((x) => [x.key, x.fix]), [["2-1", ""]]);
  const ai = [{ key: "2-1", kind: "direction" as const, problem: "방향", fix: "금리 인하 시점이 늦어질 수 있습니다." }];
  assert.deepEqual(rateProblems(p, src, ai, { us: "up", kr: "up" }).map((x) => x.fix), [""]);
});

test("고친 문장이 앞 문장의 되풀이면 넣지 않고 뺀다", () => {
  const first = "주유소 휘발유 가격은 32주 연속 하락했습니다.";
  assert.ok(echoes("이번 주에도 주유소 휘발유 가격 하락세가 이어졌습니다.", [first]));
  assert.ok(!echoes("정유사 공급가격도 함께 내렸습니다.", [first]));
  assert.ok(!echoes("서울 휘발유 가격은 1,850원입니다.", [first]));
  const paragraphs = ["12월 27일 일요일 오후 경제 브리핑입니다. 자영업자 대출 잔액이 늘었습니다.", `${first} 국제유가가 시차를 두고 반영된 결과입니다.`, "한편 전기차 가격은 내렸습니다. 판매는 늘었습니다. 업체 사이의 할인 경쟁이 이어진 데다 새로 나온 차가 싼값에 팔리면서 평균 구입 가격도 낮아졌다는 설명입니다.", "한국은행은 대출금리가 오르면 자영업자의 이자 부담이 커질 수 있다고 밝혔습니다. 여러 금융기관에서 빚을 진 다중채무자의 비중이 절반을 넘어, 취약한 차주의 상환 여건을 살펴야 한다는 지적도 나옵니다. 저소득 자영업자의 연체율은 최근 몇 해 사이 가장 높은 수준까지 올랐습니다.", "지금까지 오후 경제 브리핑이었습니다."];
  const source = paragraphs.join(" ");
  const r = applyScriptReview(paragraphs, [{ key: "2-2", kind: "fact", problem: "까닭이라 단정할 수 없음", fix: "이번 주에도 주유소 휘발유 가격 하락세가 이어졌습니다." }], source);
  assert.equal(r.notes[0]!.action, "dropped", JSON.stringify(r.notes));
  assert.equal(r.paragraphs[1], first);
});

test("숫자의 조건에서 크기가 빠진 문장은 자료의 크기를 넣는다(2026-12-27 일요일 오후 연습)", () => {
  const src = `${source} 금리가 0.25%p 오르면 자영업자의 연간 이자 부담은 1조 9천억 원 늘어난다.`;
  const given = [...script.slice(0, 3), "자영업자 대출 금리가 오를 경우 연간 이자 부담이 1조 9천억 원 늘어날 것으로 한국은행이 추산했습니다.", ...script.slice(3)];
  const out = periodFixes(given, [], src);
  assert.equal(out.paragraphs[3], "자영업자 대출 금리가 0.25%포인트 오를 경우 연간 이자 부담이 1조 9천억 원 늘어날 것으로 한국은행이 추산했습니다.");
  assert.equal(out.notes.length, 1);
  assert.deepEqual(periodFixes(script, [], src), { paragraphs: script, notes: [] });
});

test("해가 자료와 다른 것에 붙은 문장은 자료의 해로 고친다(2026-12-27)", () => {
  const src = `${source} 한국은행은 2029년 경제전망을 앞당겨 2027년 8월에 공개한다.`;
  const given = [...script.slice(0, 3), "한국은행은 2027년 경제전망을 기존 계획보다 앞당겨 공개하기로 했습니다.", ...script.slice(3)];
  const out = periodFixes(given, [], src);
  assert.equal(out.paragraphs[3], "한국은행은 2029년 경제전망을 기존 계획보다 앞당겨 공개하기로 했습니다.");
  assert.match(out.notes[0]!.problem, /해가 자료와 다른/);
});

test("검수가 서버가 확인한 오늘 국내 증시 포인트를 예측이라고 지우지 않게 한다(2026-12-29)", () => {
  assert.match(SCRIPT_REVIEW_SYSTEM, /'오늘 국내 증시'에 적힌 포인트·지켜볼 것은/);
});

test("앵커 원고도 예상이 아닌 숫자를 시장 예상이라고 한 문장을 고치거나 뺀다(2027-01-02)", () => {
  const say = "한국의 12월 수출은 103.5% 늘어 시장 예상치인 100.2%를 웃돌았습니다.";
  const given = [...script.slice(0, 3), `${say} 반도체 수출이 크게 늘어난 영향이라는 분석입니다.`, ...script.slice(3)];
  const src = `${source} 한국 12월 수출 103.5% 증가.`;
  const fixed = periodFixes(given, [], `${src} (시장 예상 없음, 직전 11월 100.2% 증가)`);
  assert.match(fixed.paragraphs[3]!, /^한국의 12월 수출은 103\.5% 늘어 직전 100\.2%를 웃돌았습니다\./);
  const cut = periodFixes(given, [], `${src} 한국 12월 수출, 100.2% 웃돌면 반도체 기대`);
  assert.equal(cut.paragraphs[3], "반도체 수출이 크게 늘어난 영향이라는 분석입니다.");
  assert.deepEqual(cut.notes.map((n) => n.action), ["dropped"]);
});
