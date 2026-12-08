import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { ANALYTICS_EVENTS, EVENT_PARAMS, screenOf, track } from "../analytics";

type Pushed = Record<string, unknown>;
const g = globalThis as unknown as { window?: { dataLayer?: Pushed[]; setTimeout: typeof setTimeout } };

beforeEach(() => {
  g.window = { dataLayer: [], setTimeout };
});
afterEach(() => {
  delete g.window;
});

test("이벤트마다 앞 이벤트 값을 비운다(GTM 데이터 영역 변수는 앞 값을 기억한다)", () => {
  track("listen_start", { mode: "anchor", slot: "am" });
  track("ask", { category: "economy", action: "open" });
  const [first, second] = g.window!.dataLayer!;
  assert.equal(first!.mode, "anchor");
  assert.equal(second!.event, "ask");
  assert.equal(second!.action, "open");
  // 키가 있고 값이 undefined여야 GTM 데이터 모델에서 지워진다
  assert.ok("mode" in second! && second!.mode === undefined);
  assert.ok("slot" in second! && second!.slot === undefined);
});

test("사용자 값(user_id·plan·platform)은 비우지 않는다", () => {
  track("identify", { user_id: "abc", plan: "free", platform: "ios" });
  track("listen_start", { mode: "today" });
  const second = g.window!.dataLayer![1]!;
  assert.ok(!("user_id" in second));
  assert.ok(!("plan" in second));
  assert.ok(!("platform" in second));
});

test("화면 이름은 주소 첫 마디", () => {
  assert.equal(screenOf("/today"), "today");
  assert.equal(screenOf("/article/123"), "article");
  assert.equal(screenOf("/"), "home");
  assert.equal(screenOf(""), "home");
});

// GTM 트리거 정규식·태그 매개변수에 없는 이벤트·값은 GA4로 가지 않는다(2026-12-08 점검에서 일곱 이벤트·여섯 값이 그랬다).
// 저장소 맨 위 gtm-import.json이 코드와 같은지 본다. 이 파일을 고쳤으면 GTM에 병합 가져오기 → 게시까지 한다(ANALYTICS.md)
test("gtm-import.json이 코드의 이벤트·값을 모두 받는다", () => {
  const gtm = JSON.parse(readFileSync(new URL("../../../../gtm-import.json", import.meta.url), "utf8")) as {
    containerVersion: {
      trigger: { customEventFilter: { parameter: { key: string; value: string }[] }[] }[];
      tag: { type: string; parameter: { key: string; list?: { map: { key: string; value: string }[] }[] }[] }[];
      variable: { name: string }[];
    };
  };
  const cv = gtm.containerVersion;
  const regex = cv.trigger[0]!.customEventFilter[0]!.parameter.find((p) => p.key === "arg1")!.value;
  assert.deepEqual(regex.replace(/^\^\(|\)\$$/g, "").split("|").sort(), [...ANALYTICS_EVENTS].sort());
  const table = cv.tag.find((t) => t.type === "gaawe")!.parameter.find((p) => p.key === "eventSettingsTable")!.list!;
  const sent = table.map((row) => row.map.find((m) => m.key === "parameter")!.value);
  assert.deepEqual(sent.sort(), ["user_id", ...EVENT_PARAMS].sort());
  const vars = new Set(cv.variable.map((v) => v.name));
  for (const p of [...EVENT_PARAMS, "user_id", "plan", "platform"]) assert.ok(vars.has(`dlv - ${p}`), `dlv - ${p}`);
});
