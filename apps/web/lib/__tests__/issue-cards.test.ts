import assert from "node:assert/strict";
import { test } from "node:test";
import { assignCards, dropSameIssues } from "../issue-cards";

// 2026-12-27 서비스 점검: 같은 기사(번호 7)에서 나온 두 이슈가 다시 만들 때 같은 카드로 덮여 두 번 보였다(887개 가운데 39건)
const flows = [
  { title: "S&P 500 한 주 1.8% 반등", ids: [7, 9], claim: "연말 랠리 기대에 반등" },
  { title: "근원 PCE 물가 3.4%", ids: [7], claim: "물가 부담 지속" },
  { title: "반도체 수출 30% 증가", ids: [3], claim: "수출 호조" },
];

test("저장된 카드 하나는 제목이 가장 비슷한 이슈 하나에만 준다", () => {
  const cards = new Map([[7, { title: "근원 PCE 물가 3.4% 상승" }], [3, { title: "12월 반도체 수출 30% 증가" }]]);
  assert.deepEqual(assignCards(flows, cards).map((c) => c?.title), [undefined, "근원 PCE 물가 3.4% 상승", "12월 반도체 수출 30% 증가"]);
  // 제목이 하나도 안 비슷해도 하나에만(앞의 것)
  assert.deepEqual(assignCards(flows, new Map([[7, { title: "가나다라" }]])).map(Boolean), [true, false, false]);
  assert.deepEqual(assignCards([{ title: "번호 없음", ids: [] }], cards), [undefined]);
});

test("같은 이슈가 둘이면 뒤의 것을 빼고, 큰 제목이 짚은 차례를 맞춘다", () => {
  const twin = { ...flows[0]!, ids: [9] };
  const got = dropSameIssues({ flows: [flows[0]!, twin, flows[2]!], lead: { flow: 2, fact: "x" } });
  assert.deepEqual(got.flows.map((f) => f.title), ["S&P 500 한 주 1.8% 반등", "반도체 수출 30% 증가"]);
  assert.deepEqual(got.lead, { flow: 1, fact: "x" });
  // 뺀 이슈를 짚고 있었으면 남은 짝을 짚는다
  assert.equal(dropSameIssues({ flows: [flows[0]!, twin, flows[2]!], lead: { flow: 1 } }).lead?.flow, 0);
  // 핵심 한 줄만 같아도 같은 이슈, 한 줄이 비면 제목으로만
  assert.equal(dropSameIssues({ flows: [flows[0]!, { title: "다른 제목", claim: "연말 랠리 기대에 반등" }] }).flows.length, 1);
  assert.equal(dropSameIssues({ flows: [{ title: "가" }, { title: "나" }] }).flows.length, 2);
  const same = { flows };
  assert.equal(dropSameIssues(same), same);
});
