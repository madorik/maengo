import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { askNowText, askSchedule } from "../ask-now";

const at = (s: string) => new Date(`${s}+09:00`);

test("맹고 AI는 오늘 날짜와 장이 여는지 안다(2026-12-27 점검: '오늘은 2026년 7월 20일이에요'라고 답했다)", () => {
  const sun = askNowText(at("2026-12-27T13:37:00"));
  assert.match(sun, /오늘: 2026년 12월 27일\(일\) 오후 1시 37분/);
  assert.match(sun, /쉬는 날\(주말\), 다음 거래일은 2026년 12월 28일\(월\)/);
  assert.match(askNowText(at("2026-12-31T00:05:00")), /12월 31일\(목\) 오전 12시 5분[\s\S]*쉬는 날\(연말 휴장\), 다음 거래일은 2027년 1월 4일\(월\)/);
  assert.match(askNowText(at("2027-01-04T09:00:00")), /오전 9시,[\s\S]*오늘은 거래일/);
});

test("다음 금리 결정과 두 주 안 일정: 해를 넘기고, 지난 것은 뺀다", () => {
  const list = askSchedule("2026-12-27");
  assert.ok(list.includes("2027년 1월 14일(목) 한국은행 금통위 기준금리 결정"));
  assert.ok(list.includes("2027년 1월 28일(목) 새벽 4시 미국 FOMC 금리 결정"));
  assert.ok(list.some((x) => /12월 30일\(수\) 오전 8시 한국 11월 산업활동동향/.test(x)));
  assert.ok(list.some((x) => /1월 4일\(월\) 새해 첫 거래일/.test(x)));
  assert.equal(new Set(list).size, list.length);
  // 여름 시각이면 새벽 3시, 결정이 막 나온 날(한국 새벽)은 그날까지 보인다
  assert.ok(askSchedule("2027-03-10").includes("2027년 3월 18일(목) 새벽 3시 미국 FOMC 금리 결정"));
  assert.ok(askSchedule("2027-01-28").includes("2027년 1월 28일(목) 새벽 4시 미국 FOMC 금리 결정"));
  assert.ok(!askSchedule("2027-01-29").some((x) => x.startsWith("2027년 1월 28일")));
});

test("시장 숫자는 언제 값인지와 함께, 금리는 방향까지", () => {
  const text = askNowText(at("2026-12-27T13:37:00"), [{ key: "kospi", points: [{ date: "2026-12-23", value: 5223.4 }, { date: "2026-12-24", value: 5246.43 }] }], { us: "up", kr: "up" });
  assert.match(text, /코스피 5,246\.43\(12월 24일 마감, 직전 거래일보다 0\.4% 올랐어요\)/);
  assert.match(text, /한국은행: 가장 최근에 바꾼 방향은 인상/);
  // 답하는 쪽이 이 칸을 빠뜨리지 않게
  assert.match(readFileSync(join(import.meta.dirname, "../server/ask.ts"), "utf8"), /askNow\(\)/);
});
