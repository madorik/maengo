import { test } from "node:test";
import assert from "node:assert/strict";
import { trustActions, trustProblems, trustTargets } from "../briefing-review";
import { applyScriptReview, scriptTrustProblems } from "../script-review";
import { trustNotice } from "../trust-notice";

test("관리자 종: 점수·확인 안 된 문장·이레 평균", () => {
  const script = { total: 20, confirmed: 19, open: [{ key: "3-2", text: "두 일은 이어져 있습니다.", why: "까닭 없음", action: "dropped" as const }] };
  const cells = { total: 10, confirmed: 10, open: [] };
  const n = trustNotice(cells, script, [{ trust: script, cells }, { trust: { total: 10, confirmed: 5, open: [] } }, null], "오늘 출근길");
  assert.equal(n!.title, "오늘 출근길 신뢰 점수: 이슈 글 100점, 앵커 원고 95점");
  assert.equal(n!.detail, "30문장 중 29문장의 근거를 소식에서 확인했어요. 확인 안 된 것: 앵커 원고 '두 일은 이어져 있습니다.' 까닭 없음(뺌). 최근 이레 평균 85점.");
  assert.match(trustNotice(undefined, { total: 0, confirmed: 0, open: [], error: "시간 초과" }, [], "오늘 출근길")!.title, /앵커 원고 못 잼/);
  assert.equal(trustNotice(undefined, undefined, [], "오늘 출근길"), null);
});

test("이슈 글: 재검토가 이미 짚은 칸은 빼고, 근거가 일부뿐이면 빼지 않는 종류로", () => {
  const trust = { total: 4, confirmed: 1, open: [
    { key: "headline", text: "가", why: "ㄱ", says: "part" as const, fix: "나" },
    { key: "f1.fact", text: "다", why: "ㄴ", says: "none" as const },
    { key: "f1.claim", text: "라", why: "숫자", },
  ] };
  assert.deepEqual(trustProblems(trust, []), [
    { key: "headline", kind: "ground", problem: "근거 없음: ㄱ", fix: "나" },
    { key: "f1.fact", kind: "fact", problem: "근거 없음: ㄴ", fix: "" },
  ]);
  assert.deepEqual(trustProblems(trust, [{ key: "headline", kind: "fact", problem: "", fix: "" }]).map((p) => p.key), ["f1.fact"]);
  assert.deepEqual(trustActions(trust, [{ key: "headline", action: "fixed" }]).open.map((o) => o.action), ["fixed", "kept", "kept"]);
  assert.deepEqual(trustTargets([{ key: "f1.figure", text: "종가", label: "" }, { key: "f1.effect", text: "풀이", label: "" }, { key: "push", text: "글", label: "" }]), [{ key: "push", text: "글" }]);
});

test("원고: 근거 없는 문장은 고침으로 바꾸고 고칠 수 없으면 뺀다", () => {
  const source = "코인베이스는 버그를 수정했고 회수 조치를 진행하고 있다. 코스피는 1.9% 올랐다. 한국은행은 금리를 동결했다. 휘발유값은 내렸다. 배당 기준일은 12월 말이다.";
  const p = [
    "12월 27일 일요일 오후 경제 브리핑입니다. 코스피는 이번 주 1.9% 오르며 한 주를 마쳤습니다. 한국은행은 기준금리를 동결했습니다.",
    "코인베이스는 버그를 수정했습니다. 유출 자금은 모두 회수했습니다. 고객 피해는 없다고 밝혔습니다.",
    "휘발유값은 내렸습니다. 정부가 세금을 낮춘 결과입니다. 가계에는 도움이 되는 흐름입니다.",
    "배당 기준일은 12월 말입니다. 지금까지 오후 경제 브리핑이었습니다.",
  ];
  const problems = scriptTrustProblems({ total: 9, confirmed: 7, open: [
    { key: "2-2", text: "", why: "회수 안 됨", says: "part", fix: "유출 자금은 회수 조치를 진행하고 있습니다." },
    { key: "3-2", text: "", why: "까닭 없음", says: "none" },
    { key: "4-1", text: "", why: "옮긴 구절이 자료에 없음" },
  ] });
  assert.deepEqual(problems.map((x) => x.key), ["2-2", "3-2"]);
  const out = applyScriptReview(p, problems, source);
  assert.deepEqual(out.notes.map((n) => n.key), ["원고 2-2", "원고 3-2"]);
  if (out.notes[0]!.action === "fixed") assert.match(out.paragraphs.join(" "), /회수 조치를 진행하고 있습니다/);
});

test("앞일을 열어 두고 맺는 제목은 근거가 없다고 바꾸지 않는다", () => {
  const open = (key: string, text: string) => ({ key, text, why: "자료에 없음", says: "part" as const, fix: "목요일 의사록 공개, 금리 논의 담겨" });
  const t = { total: 3, confirmed: 0, open: [open("headline", "목요일 FOMC 의사록 공개, 금리 부담 더 커질지 갈림길"), open("push", "코스닥 한 주 0.8% 하락"), open("f1.claim", "물가가 변수")] };
  assert.deepEqual(trustProblems(t, []).map((p) => p.key), ["push", "f1.claim"]);
});

test("원고: 사실 문장이 빠져 맺는 말만 남은 문단은 같이 뺀다", () => {
  const p = [
    "12월 27일 일요일 오후 경제 브리핑입니다. 연준은 12월 회의록을 31일 공개합니다.",
    "한국은행은 물가가 목표 수준을 웃돌고 성장세는 견조할 것으로 내다봤습니다. 금융중개지원대출 한도는 30조 원으로 유지할 계획입니다.",
    "자영업자 대출 가운데 다중채무자 대출이 58.6%를 차지해 취약한 구조라는 분석입니다. 금리 흐름이 자영업자의 이자 부담에 미치는 영향도 주목됩니다.",
    "전국 주유소 휘발유값은 32주째 내렸지만 국제유가는 한 주간 상승했습니다. 정부가 석유 최고가격을 적용하고 있는 가운데 국제 가격의 움직임도 국내 기름값에 영향을 줄 수 있습니다.",
    "이번 주 코스피는 약 1.9% 올랐지만 코스닥은 약 1.3% 내렸습니다. 배당 기준일이 12월 말인 회사는 내일 산 주식까지 올해 결산배당을 받습니다.",
    "목요일 오전에는 12월 소비자물가가 나오며 국내 증시는 연말 휴장합니다. 지금까지 오후 경제 브리핑이었습니다.",
  ];
  const source = `${p.join(" ")} 1.86% 1.30%`;
  const out = applyScriptReview(p, [{ key: "3-1", kind: "fact", problem: "근거 없음", fix: "" }], source);
  assert.equal(out.paragraphs.length, 5);
  assert.ok(!out.paragraphs.join(" ").includes("이자 부담에 미치는 영향도"));
  assert.deepEqual(out.notes.map((n) => [n.key, n.action]), [["원고 3-1", "dropped"], ["원고 3", "dropped"]]);
  // 숫자나 다른 사실이 남아 있으면 그대로
  const keep = applyScriptReview(p, [{ key: "5-1", kind: "fact", problem: "근거 없음", fix: "" }], source);
  assert.equal(keep.paragraphs.length, 6);
});
