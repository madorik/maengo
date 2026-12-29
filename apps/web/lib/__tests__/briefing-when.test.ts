import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FRESH_SCRIPT, OPENED_KEY } from "../briefing-open";
import { arrivedText, briefingKey, briefingName, clockText, dayWord, whenState } from "../briefing-when";

const at = (s: string) => new Date(`${s}+09:00`);
const base = { slot: "am" as const, nextAt: null, due: false, busy: false, opened: "seen" as const, failed: false, now: at("2026-12-29T08:20:00") };

describe("언제 것인지 부르는 말", () => {
  it("오늘·어제, 더 지난 날은 날짜로", () => {
    const now = at("2026-12-29T06:30:00");
    assert.equal(dayWord("2026-12-29", now), "오늘");
    assert.equal(dayWord("2026-12-28", now), "어제");
    assert.equal(dayWord("2026-12-26", now), "12월 26일");
    assert.equal(dayWord("2026-12-31", at("2027-01-01T00:10:00")), "어제");
  });
  it("쉬는 날은 오전·오후", () => {
    assert.equal(briefingName("2026-12-29", "am", at("2026-12-29T08:00:00")), "오늘 출근길");
    assert.equal(briefingName("2026-12-28", "pm", at("2026-12-29T06:30:00")), "어제 퇴근길");
    assert.equal(briefingName("2026-12-27", "pm", at("2026-12-28T06:30:00")), "어제 오후");
  });
  it("키는 글자 차례가 시간 차례", () => {
    const keys = [briefingKey({ date: "2026-12-28", slot: "pm" }), briefingKey({ date: "2026-12-29", slot: "am" }), briefingKey({ date: "2026-12-29", slot: "pm" })];
    assert.deepEqual([...keys].sort(), keys);
    assert.equal(briefingKey({ date: "2026-12-29" }), "2026-12-29|am");
  });
  it("시각은 오전 7:10 꼴", () => {
    assert.equal(clockText(at("2026-12-29T07:10:00").getTime()), "오전 7:10");
    assert.equal(clockText(at("2026-12-29T17:10:00").getTime()), "오후 5:10");
    assert.equal(clockText(at("2026-12-29T00:05:00").getTime()), "오전 12:05");
    assert.equal(clockText(at("2026-12-29T12:00:00").getTime()), "오후 12:00");
  });
});

describe("머리 오른쪽에 보일 것", () => {
  it("처음 열면 새로 도착, 다시 열면 체크와 온 시각", () => {
    assert.deepEqual(whenState({ ...base, opened: "new" }), { kind: "new", text: "새로 도착" });
    assert.deepEqual(whenState(base), { kind: "seen", text: "오전 7:10 도착", checked: true });
    assert.equal(whenState({ ...base, slot: "pm", now: at("2026-12-29T18:00:00") })?.text, "오후 5:10 도착");
  });
  it("묻는 동안만 확인 중, 못 물었으면 체크 없이 시각만", () => {
    assert.deepEqual(whenState({ ...base, busy: true }), { kind: "busy", text: "확인 중" });
    assert.deepEqual(whenState({ ...base, failed: true }), { kind: "seen", text: "오전 7:10 도착", checked: false });
  });
  it("어제 것이면 다음 브리핑 시각, 그 시각이 지났으면 받는 중", () => {
    const nextAt = at("2026-12-29T07:10:00").getTime();
    assert.deepEqual(whenState({ ...base, nextAt }), { kind: "wait", text: "새 브리핑은 오전 7:10" });
    // 어제 것을 새로 도착·확인 중이라 하지 않는다
    assert.equal(whenState({ ...base, nextAt, opened: "new", busy: true })?.kind, "wait");
    assert.deepEqual(whenState({ ...base, nextAt, due: true }), { kind: "busy", text: "새 브리핑 받는 중" });
    // 끊긴 채 아침에 열면 받는 중이라 하지 않는다. 아직 7:10 전이면 끊겨도 다음 브리핑 시각
    assert.deepEqual(whenState({ ...base, nextAt, due: true, failed: true }), { kind: "off", text: "인터넷 연결 안 됨" });
    assert.equal(whenState({ ...base, nextAt, failed: true })?.kind, "wait");
  });
  it("처음 여는지 아직 모르면 비워 둔다(서버가 그린 첫 그림)", () => {
    assert.equal(whenState({ ...base, opened: null }), null);
  });
  it("그 시각에 받지 않은 사람에겐 시각을 말하지 않는다", () => {
    // 낮 2시에 가입해 퇴근길 자리에 먼저 받았다: 아직 오지 않은 17:10을 말하지 않는다
    assert.equal(arrivedText("pm", "2026-12-29T14:00:00+09:00", at("2026-12-29T14:05:00")), "오늘 도착");
    // 9시에 가입한 사람의 출근길
    assert.equal(arrivedText("am", "2026-12-29T09:00:00+09:00", at("2026-12-29T09:05:00")), "오늘 도착");
    assert.equal(arrivedText("am", "2026-12-28T09:00:00+09:00", at("2026-12-29T09:05:00")), "오전 7:10 도착");
  });
});

describe("첫 그림 전에 도는 머리 스크립트", () => {
  /** head: 0.9초 뒤에 머리가 와 있는지. 안 주면 그때까지 가지 않는다 */
  const run = (now: string, opened: string | null, path = "/maengo/today", ua = "Mozilla/5.0", head?: boolean) => {
    const attrs: Record<string, string> = {};
    const timers: { fn: () => void; ms: number }[] = [];
    const RealDate = Date;
    class FakeDate extends RealDate {
      static now() {
        return at(now).getTime();
      }
    }
    new Function("document", "location", "localStorage", "navigator", "Date", "setTimeout", FRESH_SCRIPT)(
      { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v), removeAttribute: (k: string) => delete attrs[k], hasAttribute: (k: string) => k in attrs }, querySelector: () => (head ? {} : null) },
      { pathname: path },
      { getItem: (k: string) => (k === OPENED_KEY ? opened : null) },
      { userAgent: ua },
      FakeDate,
      (fn: () => void, ms: number) => timers.push({ fn, ms }),
    );
    if (head !== undefined) for (const t of timers.filter((t) => t.ms === 900)) t.fn();
    return attrs;
  };
  it("0.9초가 지나도 머리가 안 왔으면 내려오는 움직임을 뺀다(대체 머리가 보였다 사라지고 다시 내려와 깜박였다)", () => {
    assert.deepEqual(run("2026-12-29T07:10:00", null, "/maengo/today", "Mozilla/5.0", false), { "data-fresh": "am", "data-late": "1" });
    assert.deepEqual(run("2026-12-29T07:10:00", null, "/maengo/today", "Mozilla/5.0", true), { "data-fresh": "am" });
    // 앱의 로딩 화면이 덮고 있는 동안은 세지 않는다
    assert.equal(run("2026-12-29T07:10:00", null, "/maengo/today", "MaengoApp/1.4.5", false)["data-late"], undefined);
  });
  it("이 기기에서 처음 여는 브리핑이면 표시", () => {
    assert.deepEqual(run("2026-12-29T07:10:00", "2026-12-28|pm"), { "data-fresh": "am" });
    assert.deepEqual(run("2026-12-29T17:10:00", "2026-12-29|am"), { "data-fresh": "pm" });
    assert.deepEqual(run("2026-12-29T09:00:00", null, "/maengo/today", "Mozilla/5.0 MaengoApp/1.4.5"), { "data-fresh": "am", "data-cover": "1" });
  });
  it("이미 연 브리핑·다른 화면이면 아무것도 안 한다, 아침 브리핑 전이면 기다림", () => {
    assert.deepEqual(run("2026-12-29T09:00:00", "2026-12-29|am"), {});
    assert.deepEqual(run("2026-12-29T09:00:00", null, "/maengo/report"), {});
    assert.deepEqual(run("2026-12-29T07:09:00", "2026-12-28|pm"), { "data-fresh": "wait" });
  });
});

describe("어제 것에 '오늘'이라 적지 않는다", () => {
  // 2026-12-29: 아침 7:10 전엔 어제 퇴근길이 보이는데 칸 이름은 '오늘 장 마감'·'오늘의 이슈 분석'·'오늘 소식' 그대로였다
  for (const file of ["MarketClose.tsx", "TodayList.tsx", "BriefingInsight.tsx", "issue/IssueBoard.tsx"])
    it(`${file} 칸 제목`, () => {
      const src = readFileSync(join(import.meta.dirname, "../../components/today", file), "utf8");
      const titles = src.match(/<h2[\s\S]*?<\/h2>/g) ?? [];
      assert.ok(titles.length > 0);
      for (const h2 of titles) assert.doesNotMatch(h2, /오늘/);
    });
});

describe("어제 것은 어디서나 어제라고 한다", () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, "../../components", file), "utf8");
  it("듣기를 권하는 카드도 아침 브리핑 전이면 '어제 퇴근길 브리핑'", () => {
    assert.match(read("listen/ListenOffer.tsx"), /old \? briefingName\(/);
  });
  it("머리 첫 줄은 사진 위에 얹지 않는다(시세판 같은 사진 위에선 '새로 도착'이 안 읽혔다)", () => {
    for (const tag of read("today/BriefingInsight.tsx").match(/<BriefingWhen[^>]*>/g) ?? []) assert.doesNotMatch(tag, /absolute/);
  });
});

describe("켜 둔 채 날이 바뀌거나 끊겼을 때", () => {
  const read = (file: string) => readFileSync(join(import.meta.dirname, "../..", file), "utf8");
  it("화면을 새로 받기 전에 늘 먼저 묻는다: 끊긴 채 router.refresh()를 부르면 보던 브리핑까지 사라지고 연결 오류 화면만 남는다", () => {
    for (const file of ["components/providers/TodayProvider.tsx", "components/today/TodayList.tsx", "components/today/BriefingInsight.tsx", "components/today/BriefingWhen.tsx"])
      assert.doesNotMatch(read(file), /router\.refresh\(/, file);
    const src = read("components/providers/useFreshness.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.equal(src.split("router.refresh()").length, 2, "새로 받는 곳은 하나");
    for (const s of [src, read("components/app/FreshOnShow.tsx").replace(/\/\/.*/g, "")]) assert.ok(s.indexOf("api/feed/latest") > 0 && s.indexOf("api/feed/latest") < s.indexOf("router.refresh()"));
  });
  it("그날만 맞는 칸은 날이 지나면 뺀다", () => {
    const page = read("app/(app)/(main)/today/page.tsx");
    const inside = [...page.matchAll(/<SameDay>([\s\S]*?)<\/SameDay>/g)].map((m) => m[1]).join();
    for (const c of ["<TodayAgenda", "<MarketToday", "<MarketOvernight", "<MarketPoints"]) assert.ok(inside.includes(c), c);
  });
});
