import assert from "node:assert/strict";
import { test } from "node:test";
import { getAppHeadline, PEEK_FALLBACK, peekOf, peekRange } from "../briefing-peek";

const at = (iso: string) => new Date(`${iso}+09:00`);
const flow = (title: string) => ({ title, text: "", ids: [], claim: `${title} 설명`, figure: { value: "1", label: "수" } });
const insight = () => ({
  headline: "큰 제목",
  flows: [flow("가"), flow("나"), flow("다"), flow("라"), flow("마")],
  lead: { flow: 1, fact: "근거 한 줄" },
  preview: PEEK_FALLBACK.preview,
  overnight: PEEK_FALLBACK.overnight,
}) as unknown as NonNullable<Parameters<typeof peekOf>[1]>;

test("아침 7시 10분 전에는 오늘 출근길을 미리 보이지 않는다", () => {
  assert.deepEqual(peekRange(at("2026-12-30T07:09:59")), { from: "2026-12-17", to: "2026-12-29" });
  assert.deepEqual(peekRange(at("2026-12-30T07:10:00")), { from: "2026-12-17", to: "2026-12-30" });
  // 밤 12시를 넘긴 새벽도 어제까지
  assert.equal(peekRange(at("2027-01-01T00:30:00")).to, "2026-12-31");
});

test("세 칸(상승·하락 비율·밤사이 미국 증시·오늘 움직일 포인트)을 그대로 옮긴다", () => {
  const p = peekOf("2026-12-30", insight());
  assert.ok(p);
  assert.deepEqual(p.odds, { up: 37, down: 63 });
  assert.equal(p.overnight.title, "밤사이 미국 증시");
  assert.equal(p.overnight.quotes.length, 6);
  assert.equal(p.preview.points?.length, 2);
  assert.equal(p.fact, "근거 한 줄");
});

test("이슈는 큰 제목이 짚은 것을 빼고 셋까지", () => {
  assert.deepEqual(peekOf("2026-12-30", insight())?.issues.map((f) => f.title), ["가", "다", "라"]);
  // 짚은 이슈를 모르면 첫 이슈를 큰 제목으로 본다
  assert.deepEqual(peekOf("2026-12-30", { ...insight(), lead: undefined })?.issues.map((f) => f.title), ["나", "다", "라"]);
});

test("비율이나 밤사이 숫자가 없는 브리핑은 쓰지 않는다", () => {
  const i = insight();
  assert.equal(peekOf("2026-12-30", null), null);
  assert.equal(peekOf("2026-12-30", { ...i, headline: "" }), null);
  assert.equal(peekOf("2026-12-30", { ...i, preview: undefined }), null);
  assert.equal(peekOf("2026-12-30", { ...i, preview: { ...i.preview!, odds: undefined } }), null);
  assert.equal(peekOf("2026-12-30", { ...i, overnight: { ...i.overnight!, quotes: [] } }), null);
});

test("오늘 것이 아니면 '오늘 브리핑'이라고 하지 않는다", () => {
  const now = at("2026-12-30T09:00:00");
  assert.deepEqual(getAppHeadline(true, "2026-12-30", now), ["가입했어요!", "오늘 브리핑이 앱에 있어요"]);
  assert.deepEqual(getAppHeadline(true, "2026-12-29", now), ["가입했어요!", "브리핑은 앱에 있어요"]);
  assert.equal(getAppHeadline(false, "2026-12-30", now).join(" ").includes("가입"), false);
});

test("못 읽었을 때 보이는 예도 세 칸을 다 갖춘다", () => {
  assert.equal(PEEK_FALLBACK.odds.up + PEEK_FALLBACK.odds.down, 100);
  assert.deepEqual(PEEK_FALLBACK.preview.odds, PEEK_FALLBACK.odds);
  assert.ok(PEEK_FALLBACK.overnight.quotes.length >= 3);
  assert.ok((PEEK_FALLBACK.preview.points?.length ?? 0) >= 1);
  assert.ok(PEEK_FALLBACK.issues.length >= 2);
});
