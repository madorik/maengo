import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMarketReview, cleanDetail, dropMarketProblems, marketProblems, marketReviewPrompt, marketTargets, plainEnd, type MarketDetail, type MarketFacts, cleanDetailText, tidyDetail } from "../market-review";

const source =
  "코스피 5,173.41, 전일보다 −2.21% (하락) 미국 하원이 반도체 수출통제법을 찬성 331표로 가결했다. 삼성전자는 3.61%, SK하이닉스는 5.21% 내렸다. 외국인은 1조1천357억원을 순매도했다. 자동차주는 올랐다.";
const detail: MarketDetail = {
  lead: "미국 하원의 반도체 수출통제법 가결에 국내 반도체주가 급락하며 코스피 하락 마감",
  points: [
    { title: "반도체주 급락", text: "수출통제법 가결 소식에 삼성전자 3.61%, SK하이닉스 5.21% 하락" },
    { title: "외국인 순매도", text: "외국인이 1조1천357억원을 순매도하며 지수 하락 폭 확대" },
  ],
  counter: "자동차주는 상승해 지수 하락 폭을 일부 줄인 점",
};
const opts = { source, sign: -1, streak: "" };
const why = "수출통제법 가결에 하락";
const problem = (key: string, kind: string, fix: string) => ({ key, kind, problem: "틀림", evidence: "", fix });

test("분석: 기사에 있는 숫자만 있으면 그대로 통과", () => {
  // 금액 표기만 칸 숫자와 같게 맞춘다
  assert.deepEqual(cleanDetail(detail, source), tidyDetail(detail));
  // 다듬은 표기를 AI가 그대로 옮겨도 있는 숫자다
  assert.deepEqual(cleanDetail(tidyDetail(detail), source), tidyDetail(detail));
});

test("분석: 기사에 없는 숫자·앞날·권유가 든 까닭은 빠지고, 하나도 안 남으면 없음", () => {
  const bad = (text: string) => cleanDetail({ ...detail, points: [detail.points[0], { title: "외국인 순매도", text }] }, source)?.points.length;
  assert.equal(bad("외국인이 9조8천765억원을 순매도하며 지수 하락 폭 확대"), 1);
  assert.equal(bad("외국인 순매도로 코스피가 더 내릴 것이라는 관측에 투자심리 위축"), 1);
  assert.equal(bad("외국인이 순매도하면서 지수가 크게 내렸습니다"), 1);
  assert.equal(cleanDetail({ ...detail, points: [] }, source), null);
  assert.equal(cleanDetail(null, source), null);
});

test("재검토 대상에는 까닭 한 줄과 분석의 모든 칸이 든다", () => {
  assert.deepEqual(marketTargets(why, detail).map((t) => t.key), ["why", "lead", "p1.title", "p1.text", "p2.title", "p2.text", "counter"]);
  assert.deepEqual(marketTargets(why, null).map((t) => t.key), ["why"]);
});

test("재검토: 규칙을 넘는 고침은 넣고, 못 고친 사실 오류는 그 까닭을 뺀다", () => {
  const out = applyMarketReview(why, detail, { problems: [problem("lead", "fact", "미국 하원의 수출통제법 가결 소식에 반도체주가 내리며 코스피 하락 마감"), problem("p2.text", "number", "")] }, opts);
  assert.match(out.detail!.lead, /^미국 하원의 수출통제법 가결 소식에/);
  assert.deepEqual(out.detail!.points.map((p) => p.title), ["반도체주 급락"]);
  assert.deepEqual(out.notes.map((n) => n.action), ["fixed", "dropped"]);
});

test("재검토: 고침이 새 숫자를 지어내면 받지 않는다", () => {
  const out = applyMarketReview(why, detail, { problems: [problem("p1.text", "number", "수출통제법 가결 소식에 삼성전자 7.77%, SK하이닉스 5.21% 하락")] }, opts);
  assert.equal(out.detail!.points.length, 1);
  assert.equal(out.notes[0]!.action, "dropped");
});

test("재검토: 뜻만 어색한 곳은 못 고치면 그대로, 첫 글이 틀리면 분석을 통째로, 까닭이 틀리면 둘 다 뺀다", () => {
  assert.deepEqual(applyMarketReview(why, detail, { problems: [problem("counter", "wording", "")] }, opts).detail, detail);
  assert.equal(applyMarketReview(why, detail, { problems: [problem("lead", "fact", "")] }, opts).detail, null);
  const none = applyMarketReview(why, detail, { problems: [problem("why", "fact", "수출통제법 가결에 급등")] }, opts);
  assert.deepEqual([none.why, none.detail], ["", null]);
});

test("재검토: 모르는 칸이나 깨진 답은 무시", () => {
  assert.deepEqual(applyMarketReview(why, detail, { problems: [problem("p9.text", "fact", ""), {}] }, opts).detail, detail);
  assert.deepEqual(applyMarketReview(why, detail, null, opts), { why, detail, notes: [] });
});

test("말끝: '다'로 끝난 문장은 개조식으로", () => {
  assert.equal(plainEnd("코스피가 5000선을 되찾았다. 코스닥은 하락했다."), "코스피가 5000선을 되찾았음. 코스닥은 하락");
  assert.equal(plainEnd("유가 급등이 함께 나타난 하루였다."), "유가 급등이 함께 나타난 하루");
  assert.equal(plainEnd("반도체주 강세에 상승 마감"), "반도체주 강세에 상승 마감");
});

// 2026-12-27 '정합성 검증하고 분석 논리가 타당해야해': 12-21~24 운영 글로 굳힌 규칙
const facts = (over: Partial<MarketFacts> = {}): MarketFacts => ({ keys: ["kospi"], sign: -1, size: 2.21, tape: ["코스피 5,173.41(-2.21%)", "코스닥 744.27(-0.39%)"], streaks: ["사흘째"], periods: [], ...over });
const one = (over: Partial<MarketDetail>): MarketDetail => ({ ...detail, ...over });
const keysOf = (p: { key: string }[]) => p.map((x) => x.key);

test("정합성: 시장 숫자와 맞는 분석은 걸리지 않는다", () => {
  assert.deepEqual(marketProblems(why, detail, facts()), []);
  assert.deepEqual(marketProblems("반도체주 반발 매수에 상승", one({ lead: "S&P500과 다우는 각각 0.82%, 0.65% 올라 상승 마감" }), facts({ keys: ["sp500", "dow"], sign: 1, size: 0.82, tape: ["S&P500 7,378.44(+0.82%)", "다우 50,120.11(+0.65%)"], streaks: [""] })), []);
});

test("정합성: 등락률·연속 일수가 서버 숫자와 다르면 짚는다", () => {
  assert.deepEqual(keysOf(marketProblems(why, one({ lead: "수출통제법 가결에 코스피 3.4% 하락 마감" }), facts())), ["lead"]);
  assert.deepEqual(keysOf(marketProblems(why, one({ lead: "수출통제법 가결에 이틀째 하락한 코스피" }), facts())), ["lead"]);
  assert.deepEqual(marketProblems(why, one({ lead: "수출통제법 가결에 사흘 연속 하락한 코스피" }), facts()), []);
  // 외국인·금리의 연속 일수는 지수 이야기가 아니다
  assert.deepEqual(marketProblems(why, one({ counter: "미국 10년물 금리가 6거래일째 상승한 점도 부담" }), facts()), []);
});

test("논리: 내린 날의 까닭이 상승을 막았다는 말이면 짚는다(12-21 원/달러)", () => {
  const f = facts({ keys: ["usdkrw"], size: 0.4, streaks: [] });
  const wrong = one({ points: [{ title: "달러 약세", text: "달러 약세가 환율 상승을 제한한 요인" }, detail.points[1]!] });
  assert.deepEqual(marketProblems(why, wrong, f).map((p) => `${p.key} ${p.kind}`), ["p1.text logic"]);
  // '달러 강세를 누르며'는 환율이 내린 까닭으로 맞다
  assert.deepEqual(marketProblems(why, one({ points: [{ title: "당국 경계", text: "당국 개입 경계가 달러 강세를 누르며 환율 하락" }] }), f), []);
  const up = one({ points: [{ title: "기관 매수", text: "기관 매수가 하락을 일부 제한" }] });
  assert.deepEqual(marketProblems(why, up, facts({ sign: 1 })).map((p) => p.kind), ["logic"]);
});

test("논리: 제자리 도는 까닭과 거의 안 움직인 날의 큰 말은 AI에게 알리기만 한다", () => {
  const circular = marketProblems("반도체주 반등에 상승", null, facts({ keys: ["sox"], sign: 1, size: 1.75, streaks: [""] }));
  assert.deepEqual(circular.map((p) => [p.key, p.must]), [["why", false]]);
  assert.deepEqual(marketProblems("수출통제 우려 완화에 상승", null, facts({ keys: ["sox"], sign: 1, size: 1.75 })), []);
  const flat = marketProblems("물가 우려 커져 상승", null, facts({ keys: ["us10y"], sign: 1, size: 0.04, streaks: [] }));
  assert.deepEqual(flat.map((p) => [p.key, p.must]), [["why", false]]);
  assert.match(marketReviewPrompt("숫자", "기사", marketTargets("반도체주 반등에 상승", null), { found: circular, others: ["나스닥 상승: 알파벳 강세"] }), /알파벳 강세/);
});

test("AI가 놓친 어긋남은 마지막에 규칙으로 뺀다", () => {
  const wrong = one({ points: [detail.points[0]!, { title: "외국인 순매도", text: "외국인 순매도에 코스닥 3.9% 하락" }] });
  const out = dropMarketProblems(why, wrong, facts(), opts);
  assert.deepEqual(out.detail!.points.map((p) => p.title), ["반도체주 급락"]);
  assert.deepEqual(out.notes.map((n) => n.action), ["dropped"]);
  assert.deepEqual(dropMarketProblems(why, detail, facts(), opts).notes, []);
});

test("금리 방향: 기사·공식 방향과 반대인 까닭은 짚고, 방향 없는 말로 바꾸거나 그 까닭을 뺀다", () => {
  const f = facts({ source: "미국 물가가 예상보다 높게 나왔다. 연준 이야기에 나스닥이 내렸다.", rates: { us: "up", kr: "up" } });
  const d: MarketDetail = { ...detail, points: [{ title: "물가 부담", text: "미국 물가가 예상을 웃돌며 금리 인하 기대 약화" }, detail.points[1]!] };
  const found = marketProblems(why, d, f);
  assert.deepEqual(found.map((p) => p.key), ["p1.text"]);
  assert.match(found[0]!.problem, /인상 쪽인데 인하/);
  assert.equal(dropMarketProblems(why, d, f, opts).detail!.points[0]!.text, "미국 물가가 예상을 웃돌며 금리 부담 지속");
  assert.deepEqual(marketProblems(why, { ...d, points: [{ title: "물가 부담", text: "추가 금리 인상 우려에 기술주 하락" }] }, f), []);
});

test("말투: 기사를 옮겼다는 말은 AI에게 고치라고 알린다(뺄 만큼은 아님), 보도가 소식인 글은 둔다", () => {
  const talk = (text: string) => marketProblems(why, one({ points: [{ title: "매도 우위", text }] }), facts()).map((p) => `${p.kind} ${p.must}`);
  for (const t of ["기사는 두 투자 주체의 순매도를 하락 배경으로 제시하며 매도 우위에 주목", "되사려는 매수세가 반등을 이끈 것으로 기사 설명", "기사에서는 법안 반대가 주가 하단을 받쳤다고 설명"]) assert.deepEqual(talk(t), ["wording false"], t);
  assert.deepEqual(talk("앤트로픽이 엔비디아 칩을 사려고 대규모 대출을 추진한다는 보도가 나오며 매수 확대"), []);
});

test("금액 표기: 새 분석과 저장된 분석 모두 칸 숫자와 같게", () => {
  const source = "기관은 1조273억원을 순매수하고 개인은 457억원을 순매도했다";
  assert.equal(cleanDetailText("기관은 1조273억원을 순매수하고 개인은 457억원을 순매도", "text", source), "기관은 1조 273억 원을 순매수하고 개인은 457억 원을 순매도");
  assert.equal(tidyDetail({ lead: "기관 1조273억원 순매수", points: [{ title: "기관 457억원 순매도", text: "678억원" }], counter: "" }).points[0]!.title, "기관 457억 원 순매도");
});

test("해가 기사와 다른 것에 붙은 칸은 기사의 해로 고치고, 두 까닭을 같은 글로 고치지 않는다(2026-12-27)", () => {
  const src = `${source} 한국은행은 2029년 경제전망을 앞당겨 2027년 8월에 공개한다.`;
  const d = one({ counter: "한국은행이 2027년 경제전망을 앞당겨 공개하기로 해 정책 불확실성은 완화" });
  const f = facts({ source: src });
  assert.deepEqual(marketProblems(why, d, f).map((p) => [p.key, p.kind]), [["counter", "number"]]);
  assert.match(dropMarketProblems(why, d, f, { ...opts, source: src }).detail!.counter, /^한국은행이 2029년 경제전망을/);
  const same = "외국인이 1조1천357억원을 순매도하며 지수가 크게 하락";
  const out = applyMarketReview(why, detail, { problems: [problem("p1.text", "logic", same), problem("p2.text", "logic", same)] }, opts);
  assert.equal(out.detail!.points.length, 1);
});
