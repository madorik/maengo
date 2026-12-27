import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDetailReview, detailTargets, distinctReasons, repeatedCounter, restatesClaim, withoutRepeats } from "../detail-review";

const advicePlain = (t: string) => /사세요|팔아/.test(t);
const SOURCE = "미 10년물 국채금리가 한 주간 5.25bp 올랐다. 2년물 금리는 4.23bp 상승했다. 물가 둔화 기대에 장기물 매수도 늘었다. 2년물 4.8533%";
const flow = (over: Record<string, unknown> = {}) =>
  ({
    title: "미 10년물 금리 주간 상승",
    text: "미 장기물 금리 주간 상승, 30년물이 더 크게 올라",
    claim: "미 장기물 금리 주간 상승, 30년물이 더 크게 올라",
    ids: [1],
    tag: "",
    kind: "market",
    reasons: ["미 10년물 국채금리 한 주간 5.25bp 상승", "2년물 금리는 4.23bp 상승"],
    counter: "2년물 금리 주간 상승 폭은 4.23bp",
    numbers: [{ label: "미 2년물 금리", value: "4.8533%", note: "주간 4.23bp 상승" }],
    branches: [
      { when: "물가가 높으면", then: "빚이 많은 건설주가 먼저 눌릴 가능성. 이미 많이 빠져 더 밀릴 폭은 제한될 여지." },
      { when: "물가가 낮으면", then: "인터넷주가 먼저 숨을 돌릴 여지. 이틀 뒤 고용 발표까지 제한적일 가능성." },
    ],
    ...over,
  }) as never;
const env = { source: () => SOURCE, advises: advicePlain };
const ask = (key: string, kind: string, fix: string) => ({ problems: [{ key, kind, evidence: "", problem: "시험", fix }] });

test("핵심 한 줄이나 근거를 되풀이한 반대 신호를 찾는다(12-24·27에 나간 글)", () => {
  const f = (claim: string, counter: string, reasons: string[] = []) => flow({ claim, counter, reasons });
  assert.equal(repeatedCounter(f("전셋값은 전국 1.7%, 서울 3.7% 상승 전망", "전셋값은 전국 1.7%, 서울 3.7% 상승 전망")), true);
  assert.equal(repeatedCounter(f("물가 둔화 전망에도 2027년 금리 인상 관측", "물가 상승 폭 둔화 전망에도 2027년 금리 인상 관측")), true);
  assert.equal(repeatedCounter(f("기관 매수액 중 2조 9,041억 원이 삼성전자·SK하이닉스에 집중", "같은 기간 외국인은 코스피 7조3,800억 원 순매도", ["기관은 12월 14~24일 9거래일 연속 코스피 순매수"])), false);
  assert.equal(repeatedCounter(f("하루 반등에도 6월 장중 고점보다 약 45% 낮은 수준", "외국인 13거래일 연속 순매도, 누적 13조 6,857억 원")), false);
  // 낱말은 거의 같아도 방향이 반대면 진짜 반대 신호다
  assert.equal(repeatedCounter(f("삼성전자 4분기 영업이익 증가 전망", "삼성전자 4분기 영업이익 감소 전망도")), false);
});

test("반대 신호가 아니면 소식의 반대 사실로 바꾸거나 뺀다", () => {
  const fixed = applyDetailReview([flow()], ask("f1.counter", "logic", "물가 둔화 기대에 장기물 매수 증가"), env);
  assert.equal(fixed.flows[0]?.counter, "물가 둔화 기대에 장기물 매수 증가");
  assert.equal(fixed.notes[0]?.action, "fixed");
  assert.equal(applyDetailReview([flow()], ask("f1.counter", "logic", ""), env).flows[0]?.counter, undefined);
  // 고침이 소식에 없는 숫자를 쓰거나 다시 되풀이면 뺀다
  assert.equal(applyDetailReview([flow()], ask("f1.counter", "logic", "30년물 금리 9.99bp 하락"), env).flows[0]?.counter, undefined);
  assert.equal(applyDetailReview([flow()], ask("f1.counter", "logic", "미 10년물 국채금리 한 주간 5.25bp 상승"), env).flows[0]?.counter, undefined);
});

test("줄 차례가 밀리지 않고, 뜻만 어색한 줄은 못 고치면 그대로", () => {
  const two = applyDetailReview([flow()], { problems: [...ask("f1.r1", "fact", "").problems, ...ask("f1.r2", "wording", "2년물 금리 4.23bp 상승").problems] }, env).flows[0]!;
  assert.deepEqual(two.reasons, ["2년물 금리 4.23bp 상승"]);
  const kept = applyDetailReview([flow()], ask("f1.r1", "wording", ""), env);
  assert.equal(kept.flows[0]?.reasons?.length, 2);
  assert.equal(kept.notes[0]?.action, "kept");
  assert.deepEqual(applyDetailReview([flow()], ask("f1.n1", "number", "미 2년물 금리 | 4.8533% | 한 주간 4.23bp 상승"), env).flows[0]?.numbers, [{ label: "미 2년물 금리", value: "4.8533%", note: "한 주간 4.23bp 상승" }]);
  assert.equal(applyDetailReview([flow()], ask("f1.n1", "number", ""), env).flows[0]?.numbers, undefined);
});

test("갈래 하나를 못 고치면 결과에 따라를 통째로 뺀다", () => {
  assert.equal(applyDetailReview([flow()], ask("f1.b1", "logic", ""), env).flows[0]?.branches, undefined);
  const ok = applyDetailReview([flow()], ask("f1.b1", "logic", "물가가 높으면 → 빚이 많은 건설주가 먼저 눌릴 가능성. 금리 발표까지 부담이 이어질 여지."), env).flows[0]?.branches;
  assert.equal(ok?.[0]?.then, "빚이 많은 건설주가 먼저 눌릴 가능성. 금리 발표까지 부담이 이어질 여지.");
  assert.equal(ok?.length, 2);
  // 조건 칸도 거른다: 소식에 없는 숫자·권유가 든 조건은 넣지 않는다(2026-12-27 검토)
  assert.equal(applyDetailReview([flow()], ask("f1.b1", "logic", "물가가 9.9% 넘으면 → 빚이 많은 건설주가 먼저 눌릴 가능성. 금리 발표까지 부담이 이어질 여지."), env).flows[0]?.branches, undefined);
  assert.equal(applyDetailReview([flow()], ask("f1.b1", "logic", "지금 당장 반도체주를 사세요 하는 상황이면 → 빚이 많은 건설주가 먼저 눌릴 가능성. 금리 발표까지 부담이 이어질 여지."), env).flows[0]?.branches, undefined);
  // 모르는 칸·종류는 무시
  assert.equal(applyDetailReview([flow()], ask("f1.title", "fact", "바꾼 제목"), env).notes.length, 0);
  assert.equal(detailTargets([flow()], [0]).length, 6);
});

test("되풀이한 근거는 하나만 남기고, 고친 근거가 옆 근거와 같아지면 뺀다(12-19 연습)", () => {
  const same = ["미국 수출 통제·중국 수요 부진·데이터센터 규제를 부담으로 지목", "회사는 수출 통제·중국 수요 부진·데이터센터 규제를 부담으로 지목"];
  assert.deepEqual(distinctReasons(flow({ claim: "마이크론 급락", reasons: same })), same.slice(0, 1));
  // 핵심 한 줄을 옮긴 근거도 뺀다. 모두 되풀이면 하나는 남긴다
  assert.deepEqual(distinctReasons(flow({ claim: "연준·ECB·일본은행 추가 인상 가능성 시사", reasons: ["연준·ECB·일본은행 모두 추가 인상 가능성 시사", "근원 물가 3.4%"] })), ["근원 물가 3.4%"]);
  // 공사 일정은 근거가 아니다(2026-12-27 '완공이 왜들어가')
  assert.deepEqual(distinctReasons(flow({ claim: "AI 데이터센터 투자 10조 원으로 확대", reasons: ["2027년 3월 착공, 2029년 완공·서비스 개시 목표", "태양광 발전시설 함께 조성"] })), ["태양광 발전시설 함께 조성"]);
  assert.equal(distinctReasons(flow({ claim: "핵심 한 줄 그대로인 근거", reasons: ["핵심 한 줄 그대로인 근거"] })).length, 1);
  // 숫자가 다른 두 줄은 그대로
  assert.equal(distinctReasons(flow({ claim: "금리 상승", reasons: ["국고채 3년물 3.46%, 0.01%p 하락", "국고채 30년물 3.862%, 0.04%p 상승"] })).length, 2);
  const out = applyDetailReview([flow()], ask("f1.r1", "logic", "2년물 금리는 4.23bp 상승"), env);
  assert.deepEqual(out.flows[0]!.reasons, ["2년물 금리는 4.23bp 상승"]);
  assert.equal(out.notes[0]!.action, "dropped");
});

test("재검토가 엔화와 우리 수출주의 맞는 방향을 거꾸로 바꾸지 못한다(12-17 연습)", () => {
  const branches = [
    { when: "기준금리 1.5%로 인상이면", then: "엔화 강세가 일본과 경쟁하는 자동차·기계 수출주에 도움 될 여지. 엔화 차입 자금 회귀가 지수 전반의 부담을 키울 가능성." },
    { when: "기준금리 1.25% 동결이면", then: "엔화 약세가 이어지면 일본과 겨루는 자동차·기계 수출주에 부담 가능성. 차입 자금 회귀 우려가 덜해 지수 부담은 제한될 여지." },
  ];
  const given = [flow({ branches })];
  for (const fix of ["금리를 올리면 → 엔화 강세가 일본 자동차·기계 수출주에 부담으로 작용할 가능성. 자금 회수가 지수 부담으로 번지면 반등 폭은 제한될 여지.", ""]) {
    const out = applyDetailReview(given, ask("f1.b1", "logic", fix), { ...env, source: () => `${SOURCE} 1.5% 1.25%` });
    assert.deepEqual(out.flows[0]!.branches, branches);
    assert.equal(out.notes.length, 0);
  }
});

test("근거가 집값 줄이면 다른 근거가 있을 때 뺀다", () => {
  assert.deepEqual(distinctReasons({ claim: "내수 업종 매출 기대 약화", reasons: ["소비자심리지수 102.0, 8개월 만에 최저", "주택가격전망지수 12포인트 하락"] }), ["소비자심리지수 102.0, 8개월 만에 최저"]);
  assert.deepEqual(distinctReasons({ claim: "내수 업종 매출 기대 약화", reasons: ["주택가격전망지수 12포인트 하락"] }), ["주택가격전망지수 12포인트 하락"]);
});

// 2026-12-27 일요일 오후 '자영업 대출 이자 민감': 재검토가 근거 둘을 한 번에 같은 문장으로 고쳤는데 둘 다 고치기 전 글하고만 견줘 '근거 1'과 '근거 2'가 똑같이 나갔다
test("재검토 한 번에 두 근거를 같은 글로 고치면 하나만 넣는다", () => {
  const same = "다중채무자 대출은 643조 6천억 원으로 전체의 58.6% 차지";
  const loan = flow({ title: "자영업 대출 이자 민감", claim: "빚이 많은 자영업자의 이자 부담 확대", reasons: ["자영업자 대출 1,097조 4천억 원, 1년 전보다 증가", "소득 하위 30% 연체율 2.15%"], counter: "" });
  const src = { ...env, source: () => `${same}. 자영업자 대출 1,097조 4천억 원. 소득 하위 30% 연체율 2.15%.` };
  const both = { problems: [...ask("f1.r1", "logic", same).problems, ...ask("f1.r2", "logic", same).problems] };
  const out = applyDetailReview([loan], both, src);
  assert.deepEqual(out.flows[0]!.reasons, [same]);
  assert.deepEqual(out.notes.map((n) => n.action), ["fixed", "dropped"]);
  // 짚은 차례가 거꾸로여도 같다
  assert.deepEqual(applyDetailReview([loan], { problems: [...both.problems].reverse() }, src).flows[0]!.reasons, [same]);
  // 반대 신호도 이번에 고친 근거와 견준다
  const counter = applyDetailReview([flow({ counter: "30년물 금리 상승" })], { problems: [...ask("f1.r1", "logic", "물가 둔화 기대에 장기물 매수 증가").problems, ...ask("f1.counter", "logic", "물가 둔화 기대에 장기물 매수 증가").problems] }, env);
  assert.equal(counter.flows[0]!.counter, undefined);
  assert.deepEqual(counter.flows[0]!.reasons, ["물가 둔화 기대에 장기물 매수 증가", "2년물 금리는 4.23bp 상승"]);
});

test("고친 근거가 그대로 둔 반대 신호·옆 근거와 같아지면 하나만 남긴다", () => {
  const kept = applyDetailReview([flow({ counter: "물가 둔화 기대에 장기물 매수 증가" })], ask("f1.r1", "logic", "물가 둔화 기대에 장기물 매수 증가"), env).flows[0]!;
  assert.equal(kept.reasons!.includes("물가 둔화 기대에 장기물 매수 증가"), true);
  assert.equal(kept.counter, undefined);
  const tidy = withoutRepeats(
    flow({
      numbers: [{ label: "미 2년물 금리", value: "4.8533%", note: "" }, { label: "미 2년물 금리", value: "4.8533%", note: "주간 상승" }, { label: "미 10년물 금리", value: "4.91%", note: "" }],
      checklist: [{ state: "wait", text: "1월 28일 PCE 확인" }, { state: "must", text: "1월 28일 PCE 확인" }],
    }),
  );
  assert.equal(tidy.numbers!.length, 2);
  assert.equal(tidy.checklist!.length, 1);
});

test("핵심 한 줄을 다시 말한 근거를 가려내, 재검토가 바꾸게 하고 끝까지 못 바꾸면 뺀다(12-27 자영업 대출)", () => {
  const claim = "다중채무자 대출이 전체의 58.6% 차지";
  const same = "다중채무자 대출은 643조 6천억 원으로 전체의 58.6% 차지";
  assert.equal(restatesClaim(same, claim), true);
  assert.equal(restatesClaim("확인서 미제출 시 거래·출금 일시 제한 가능", "거주지 확인서 미제출 시 거래·출금 제한 가능"), true);
  // 앞 값이나 견줄 값을 더 알려 주면 되풀이가 아니다
  assert.equal(restatesClaim("15일 2조 8천억 원이던 순매도액, 18일 2천680억 원으로 축소", "18일 순매도는 2천680억 원으로 축소"), false);
  assert.equal(restatesClaim("하반기 일평균 거래대금 6조4,810억 원, 상반기 13조6,396억 원에서 절반 넘게 감소", "하반기 일평균 거래대금, 상반기보다 절반 넘게 감소"), false);
  const loan = flow({ title: "자영업 대출 이자 민감", claim, reasons: [same], counter: "" });
  // 재검토 앞에서는 표시만 하고 남겨 둔다
  assert.deepEqual(withoutRepeats(loan).reasons, [same]);
  assert.match(detailTargets([loan], [0])[0]!.label, /되풀이함/);
  // 끝까지 그대로면 뺀다. 시트에 다른 항목이 없으면 남긴다
  assert.equal(withoutRepeats(loan, true).reasons, undefined);
  assert.deepEqual(withoutRepeats(flow({ claim, reasons: [same], counter: "", numbers: undefined, branches: undefined }), true).reasons, [same]);
  // 다른 근거가 있으면 되풀이한 것만 뺀다
  assert.deepEqual(withoutRepeats(flow({ claim, reasons: [same, "소득 하위 30% 연체율 2.15%"] })).reasons, ["소득 하위 30% 연체율 2.15%"]);
  // 고침이 또 핵심 한 줄이면 받지 않는다
  const src = { ...env, source: () => `${same}. 소득 하위 30% 연체율 2.15%.` };
  assert.equal(applyDetailReview([loan], ask("f1.r1", "logic", `전체의 58.6%가 다중채무자 대출`), src).notes[0]!.action, "dropped");
  assert.deepEqual(applyDetailReview([loan], ask("f1.r1", "logic", "소득 하위 30% 연체율 2.15%"), src).flows[0]!.reasons, ["소득 하위 30% 연체율 2.15%"]);
  // 핵심 한 줄이 비면 제목과 견준다
  assert.deepEqual(distinctReasons({ title: "휘발유값 32주째 하락", reasons: ["전국 휘발유값 32주 연속 하락", "서울 휘발유값도 L당 20.6원 하락"] }), ["서울 휘발유값도 L당 20.6원 하락"]);
});
