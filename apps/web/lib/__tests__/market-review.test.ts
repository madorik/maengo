import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMarketReview, cleanDetail, marketTargets, plainEnd, type MarketDetail } from "../market-review";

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
  assert.deepEqual(cleanDetail(detail, source), detail);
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
