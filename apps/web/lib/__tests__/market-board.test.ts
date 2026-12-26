import assert from "node:assert/strict";
import test from "node:test";
import { bigDays, chartGeo, cleanTag, cleanWhy, headText, moveText, noteFor, sharedWhy, streakText, valueText, whenText, type MarketNote } from "../market-board";
import type { Quote } from "../market-tape";

const q = (p: Partial<Quote>): Quote => ({ value: 5246.43, pct: 0.44, change: 22.99, day: "2026-12-24", time: "15:30", closed: true, ...p });
const note = (day: string, pct: number, p: Partial<MarketNote> = {}): MarketNote => ({ day, key: "kospi", value: 5000, pct, change: 1, why: `${day} 까닭`, tag: "까닭", sources: [], ...p });

test("까닭 한 줄: 방향·연속 일수·숫자가 실제와 맞아야 쓴다", () => {
  const src = "미중 무역휴전 연장 소식에…코스피 이틀 연속 상승 기관 1.4조 순매수";
  assert.equal(cleanWhy("미중 무역휴전 연장에 이틀째 상승.", 1, "이틀째", src), "미중 무역휴전 연장에 이틀째 상승");
  assert.equal(cleanWhy("미중 무역휴전 연장에 이틀째 상승", -1, "이틀째", src), "");
  assert.equal(cleanWhy("미중 무역휴전 연장에 사흘째 상승", 1, "이틀째", src), "");
  assert.equal(cleanWhy("무역휴전 연장에 상승", 0, "", src), "");
  assert.equal(cleanWhy("무역휴전 연장에 상승", null, "", src), "무역휴전 연장에 상승");
  assert.equal(cleanWhy("기관 1.4조 순매수에 상승", 1, "", src), "기관 1.4조 원 순매수에 상승");
  assert.equal(cleanWhy("기관 2.7조 순매수에 상승", 1, "", src), "");
  assert.equal(cleanWhy("무역휴전 연장에 추가 상승 전망", 1, "", src), "");
  assert.equal(cleanWhy("무역휴전 연장에 상승했어요", 1, "", src), "");
});

test("그래프 이름표는 근거 제목에 있는 짧은 낱말만", () => {
  assert.equal(cleanTag("무역휴전", "미중 무역 휴전 연장"), "무역휴전");
  assert.equal(cleanTag("관세 폭탄", "미중 무역 휴전 연장"), "");
  assert.equal(cleanTag("미중무역휴전연장합의", "미중 무역휴전 연장 합의"), "");
});

test("크게 움직인 날: 큰 순으로 골라 최근부터, Free에게는 지난 날 까닭을 보내지 않는다", () => {
  const notes = [note("2026-12-24", 1.5), note("2026-12-22", -2.21), note("2026-12-21", 2.72), note("2026-12-18", -0.06), note("2026-12-17", 2.26, { why: "" })];
  const free = bigDays(notes, "kospi", "2026-12-24", false);
  assert.deepEqual(free.map((d) => [d.day, d.locked, d.why, d.tag]), [
    ["2026-12-24", false, "2026-12-24 까닭", "까닭"],
    ["2026-12-22", true, "", ""],
    ["2026-12-21", true, "", ""],
  ]);
  assert.ok(bigDays(notes, "kospi", "2026-12-24", true).every((d) => !d.locked && d.why));
});

test("지금 값에 붙이는 까닭: 지수는 마감한 그날만, 환율은 방향이 같을 때만", () => {
  const notes = [note("2026-12-24", 0.44), note("2026-12-24", -0.26, { key: "usdkrw", change: -3.5 })];
  assert.ok(noteFor(notes, "kospi", q({})));
  assert.equal(noteFor(notes, "kospi", q({ day: "2026-12-28", closed: false })), null);
  assert.equal(noteFor(notes, "usdkrw", q({ day: "2026-12-26", pct: 0.13, change: 1.7 })), null);
  assert.ok(noteFor(notes, "usdkrw", q({ day: "2026-12-26", pct: -0.13, change: -1.7 })));
});

test("값·등락·때·제목 글", () => {
  assert.equal(valueText("usdkrw", 1335.4), "1,335.4원");
  assert.equal(valueText("us10y", 5.028), "5.03%");
  assert.equal(moveText("us10y", { pct: 0.34, change: 0.017 }), "+0.02%p");
  assert.equal(moveText("us10y", { pct: 0, change: -0.0004 }), "");
  assert.equal(moveText("usdkrw", { pct: -0.26, change: -3.5 }), "−3.5원");
  assert.equal(moveText("wti", { pct: 0, change: null }), "");
  assert.equal(whenText("kospi", q({})), "12/24 목 마감");
  assert.equal(whenText("kospi", q({ day: "2026-12-28", time: "10:20", closed: false })), "12/28 월 10:20 장중");
  assert.equal(headText("kospi", q({}), "무역휴전 연장에 이틀째 상승"), "코스피, 무역휴전 연장에 이틀째 상승");
  assert.equal(headText("kospi", q({ pct: -1.2, closed: false }), ""), "코스피, 장중 1.20% 하락");
});

test("연속 일수는 종가로 센다", () => {
  const c = [100, 101, 99, 100, 102].map((close, i) => ({ day: `2026-12-2${i}`, close }));
  assert.equal(streakText(c, "2026-12-24"), "이틀째");
  assert.equal(streakText(c, "2026-12-22"), "");
  assert.equal(streakText(c, "2026-12-29"), "");
});

test("그래프: 이름표가 선과 겹치지 않고 눈금 안에 든다", () => {
  const vals = [4697, 4711, 4915, 5221, 5284, 5348, 5518, 5241, 5223, 5328, 5260, 5351, 5064, 5131, 5010, 5039, 5153, 5150, 5290, 5173, 5223, 5246];
  const closes = vals.map((close, i) => ({ day: `2026-12-${String(i + 1).padStart(2, "0")}`, close }));
  const big = [
    { day: "2026-12-20", pct: -2.21, why: "", tag: "수출통제법", locked: false },
    { day: "2026-12-19", pct: 2.72, why: "", tag: "", locked: false },
  ];
  const g = chartGeo(closes, big)!;
  assert.equal(g.marks.length, 2);
  const pts = g.points.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
  for (const m of g.marks) {
    const near = pts.filter(([x]) => x <= m.tx && x >= m.tx - 95);
    assert.ok(near.every(([, y]) => (m.up ? y > m.ty : y < m.ty - 9)), m.text);
  }
  assert.ok(pts.every(([, y]) => y >= g.ticks[2]!.y - 0.1 && y <= g.ticks[0]!.y + 0.1));
  assert.equal(g.marks.find((m) => m.up)!.text, "12/19 +2.72%");
  assert.equal(chartGeo(closes.slice(0, 3), big), null);
});

test("같은 까닭은 한 번만", () => {
  const r = sharedWhy([{ why: "휴전 연장에 상승" }, { why: "휴전 연장에 상승" }, { why: "수출규제에 하락" }, { why: "" }]);
  assert.equal(r.shared, "휴전 연장에 상승");
  assert.deepEqual(r.rows.map((x) => x.why), ["", "", "수출규제에 하락", ""]);
  assert.equal(sharedWhy([{ why: "가" }, { why: "나" }]).shared, "");
});
