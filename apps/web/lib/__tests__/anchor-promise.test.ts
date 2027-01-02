import assert from "node:assert/strict";
import { test } from "node:test";
import type { Outlook } from "@maengo/core/outlook";
import { keptNote, keptOf, missesKept, promiseOf, usualPromise, withKept, withPromise } from "../anchor-promise";

// 예고하고 이어 말하기(2027-01-02). 날짜와 글은 운영 원고·일정 기록에서 옮겼다

type Week = Pick<Outlook, "events" | "results">;
const ev = (date: string, title: string, key = false) => ({ date, title, source: "calendar", ...(key ? { key } : {}) });
const week = (events: unknown[], results: Record<string, unknown> = {}) => [{ events, results }] as unknown as Week[];
const YEAR_END = [ev("2027-01-01", "한국 12월 수출, 100.2% 웃돌면 반도체 기대", true), ev("2026-12-31", "미국 FOMC 의사록, 더 올리자는 말 많으면 반도체 부담"), ev("2026-12-31", "한국 12월 소비자물가, 대출 부담 커질까"), ev("2026-12-30", "한국 11월 산업활동, 생산 반등하면 경기 기대")];
const CLOSE_PM = "지금까지 퇴근길 경제 브리핑이었습니다.";

test("다음 브리핑 전에 나오는 이번 주 일정만 약속한다", () => {
  const w = week(YEAR_END);
  // 저녁: 내일 새벽 의사록은 아침 브리핑 전, 오전 8시 물가는 뒤라 약속하지 않는다
  assert.deepEqual(promiseOf("2026-12-30", "pm", w, []), { name: "미국 FOMC 의사록", date: "2026-12-31", when: "내일 새벽" });
  assert.equal(promiseOf("2026-12-30", "am", w, [])?.name, "한국 산업활동");
  assert.equal(promiseOf("2026-12-31", "am", w, [])?.name, "한국 소비자물가");
  assert.equal(promiseOf("2026-12-29", "pm", w, []), null);
  // 일정에 없으면 결과를 찾지 않으니 약속하지 않는다. 이미 결과가 나온 것도
  assert.equal(promiseOf("2026-12-31", "am", week([]), []), null);
  assert.equal(promiseOf("2026-12-31", "am", week(YEAR_END, { "2": { headline: "한국 12월 소비자물가 2.9% 상승", at: "2026-12-30T23:05:01Z" } }), []), null);
});

test("같은 때 여럿이면 승부처, 그다음 큰 것 하나. 두 나라의 같은 지표는 섞이지 않는다", () => {
  const us = [{ id: 53, date: "2026-12-23" }, { id: 54, date: "2026-12-23" }, { id: 10, date: "2027-01-13" }];
  assert.equal(promiseOf("2026-12-23", "pm", week([ev("2026-12-23", "미국 GDP·PCE, 성장과 물가에 출렁일 증시")]), us)?.name, "미국 개인소비지출 물가");
  assert.deepEqual(promiseOf("2027-01-13", "pm", week([ev("2027-01-13", "미국 12월 소비자물가, 3% 넘으면 금리 부담")]), us), { name: "미국 소비자물가", date: "2027-01-13", when: "오늘 밤 10시 30분" });
  assert.equal(promiseOf("2027-01-13", "pm", week([ev("2027-01-13", "한국 12월 소비자물가, 대출 부담")]), us), null);
});

test("맺음말 바로 앞에 붙인다: 바로 앞 문장이 그 일정이면 짧게, 아니면 이름까지", () => {
  const next = { name: "미국 FOMC 의사록", date: "2026-12-31", when: "내일 새벽" };
  assert.deepEqual(withPromise(["코스피가 내렸습니다.", "내일 새벽에는 미국 FOMC 의사록이 공개됩니다.", CLOSE_PM], "2026-12-30", "pm", next), [
    "코스피가 내렸습니다.",
    "내일 새벽에는 미국 FOMC 의사록이 공개됩니다. 내용은 내일 아침 7시 10분에 전해 드리겠습니다.",
    CLOSE_PM,
  ]);
  // 다른 일정이 뒤에 오면 이름을 붙인다
  assert.equal(
    withPromise(["내일 새벽에는 미국 FOMC 의사록이 공개됩니다. 내일 오전 8시에는 한국의 12월 소비자물가가 발표됩니다.", CLOSE_PM], "2026-12-30", "pm", next).at(-1),
    `미국 FOMC 의사록 내용은 내일 아침 7시 10분에 전해 드리겠습니다. ${CLOSE_PM}`,
  );
  // 원고가 한 번도 안 말했으면 언제 나오는지까지. 맺음말이 앞 문장과 한 문단이어도 같다
  assert.deepEqual(withPromise([`코스피가 내렸습니다. ${CLOSE_PM}`], "2026-12-30", "pm", next), ["코스피가 내렸습니다.", `내일 새벽에 나오는 미국 FOMC 의사록 내용은 내일 아침 7시 10분에 전해 드리겠습니다. ${CLOSE_PM}`]);
  // AI가 스스로 약속한 말은 뺀다
  assert.ok(!withPromise(["코스피가 내렸습니다. 자세한 내용은 다음 브리핑에서 전해 드리겠습니다.", CLOSE_PM], "2026-12-30", "pm", next).join(" ").includes("다음 브리핑에서"));
});

test("일정이 없는 날은 늘 답이 있는 것만, 쉬는 날은 말하지 않는다", () => {
  assert.match(usualPromise("2026-12-29", "am")!, /^오늘 국내 증시가 .*오후 5시 10분에 전해 드리겠습니다\.$/);
  assert.match(usualPromise("2026-12-29", "pm")!, /^밤사이 뉴욕 증시가 .*내일 아침 7시 10분에/);
  // 금요일 밤 뉴욕 장은 토요일 아침에, 일요일 저녁은 월요일 국내 증시를
  assert.match(usualPromise("2027-01-08", "pm")!, /뉴욕/);
  assert.match(usualPromise("2026-12-27", "pm")!, /^내일 국내 증시를 앞두고/);
  // 토요일(내일도 쉼)·신정·성탄절 밤(뉴욕 휴장)
  for (const [d, s] of [["2026-12-26", "pm"], ["2026-12-26", "am"], ["2027-01-01", "am"], ["2027-01-01", "pm"], ["2026-12-25", "pm"]] as const) assert.equal(usualPromise(d, s), null, `${d} ${s}`);
  assert.deepEqual(withPromise(["가나다 소식입니다.", "지금까지 오전 경제 브리핑이었습니다."], "2026-12-26", "am", null), ["가나다 소식입니다.", "지금까지 오전 경제 브리핑이었습니다."]);
});

const RESULT = { headline: "한국 12월 소비자물가 2.9% 상승", at: "2026-12-30T23:05:01Z", meaning: "금리를 더 올릴 걱정도 커질 수 있습니다." };
const PM = Date.parse("2026-12-31T17:10:00+09:00");

test("약속한 일정의 결과를 다음 원고 자료로 넘긴다. 없거나 틀렸다고 나온 결과는 넘기지 않는다", () => {
  const promise = { name: "한국 소비자물가", date: "2026-12-31" };
  assert.deepEqual(keptOf(promise, "pm", week(YEAR_END, { "2": RESULT }), PM), { name: "한국 소비자물가", when: "오늘 아침", result: RESULT.headline, meaning: RESULT.meaning });
  assert.equal(keptOf(promise, "pm", week(YEAR_END), PM), null);
  // 브리핑 시각 뒤에 나온 결과
  assert.equal(keptOf(promise, "pm", week(YEAR_END, { "2": { ...RESULT, at: "2026-12-31T09:00:00Z" } }), PM), null);
  assert.equal(keptOf(promise, "pm", week(YEAR_END, { "2": { ...RESULT, review: { notes: [{ key: "headline", action: "kept" }] } } }), PM), null);
});

test("예고했던 결과라고 짚는 말이 없으면 끼우고, 결과가 없으면 빠졌다고 알린다", () => {
  const kept = { name: "한국 소비자물가", when: "오늘 아침", result: RESULT.headline };
  // 12-31 퇴근길 원고: 아침에 예고한 물가가 통째로 없었다
  const lost = ["환율이 올랐습니다.", "내일 오전 9시에는 한국의 12월 수출입 동향이 나옵니다.", CLOSE_PM];
  assert.ok(missesKept(lost, kept));
  assert.deepEqual(withKept(lost, kept), lost);
  assert.match(keptNote(kept), /한국 소비자물가/);
  const told = ["환율이 올랐습니다.", "12월 소비자물가는 2.9% 올랐습니다. 금리 부담이 커질 수 있습니다."];
  assert.ok(!missesKept(told, kept));
  assert.equal(withKept(told, kept)[1], "12월 소비자물가는 2.9% 올랐습니다. 오늘 아침 예고해 드린 결과입니다. 금리 부담이 커질 수 있습니다.");
  // 이름을 줄여 말해도 숫자가 같으면 전한 것, 미국 물가나 앞으로 나올 물가는 아니다
  assert.ok(!missesKept(["지난달 물가가 2.9% 올랐습니다."], kept));
  assert.ok(missesKept(["미국 소비자물가는 2.7% 올랐습니다.", "한국 소비자물가는 내일 발표됩니다."], kept));
  // 이미 짚었으면 그대로
  const said = ["오늘 아침 예고해 드린 한국 소비자물가 결과가 나왔습니다. 소비자물가는 2.9% 올랐습니다."];
  assert.deepEqual(withKept(said, kept), said);
  assert.deepEqual(withKept(told, undefined), told);
});
