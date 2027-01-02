import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { interrupted, onOtherPlaying, SOUND, takesMedia, tellPlaying } from "../sounds";

const code = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

test("한 번에 한 소리만: 다른 쪽이 소리를 내면 멈추고, 내 것이면 그대로(2027-01-02)", () => {
  const target = new EventTarget();
  Object.assign(globalThis, { window: target });
  const heard: [string, number][] = [];
  const offs = (["today", "anchor", "deep", "urgent"] as const).map((k) => onOtherPlaying(SOUND[k], (who) => heard.push([k, who])));
  tellPlaying(SOUND.anchor);
  assert.deepEqual(heard, [["today", -2], ["deep", -2], ["urgent", -2]]);
  heard.length = 0;
  // 글 하나 듣기는 소식 번호를 보낸다
  tellPlaying(1234);
  assert.equal(heard.length, 4);
  offs.forEach((off) => off());
  heard.length = 0;
  tellPlaying(SOUND.deep);
  assert.deepEqual(heard, []);
  // 소식 번호와 겹치지 않는다
  assert.ok(Object.values(SOUND).every((n) => n < 0) && new Set(Object.values(SOUND)).size === Object.keys(SOUND).length);
});

test("소리를 내는 곳은 모두 알리고 듣는다: 하나라도 빠지면 두 소리가 겹친다", () => {
  for (const [path, who] of [
    ["components/providers/PlayerProvider.tsx", "today"],
    ["components/providers/AnchorProvider.tsx", "anchor"],
    ["components/report/DeepListen.tsx", "deep"],
    ["components/app/UrgentToast.tsx", "urgent"],
  ] as const) {
    assert.match(code(path), new RegExp(`tellPlaying\\(SOUND\\.${who}\\)`), path);
    assert.match(code(path), new RegExp(`onOtherPlaying\\(SOUND\\.${who},`), path);
    // 안드로이드는 이 자리가 없으면 화면을 끄는 순간 소리가 멈춘다
    assert.match(code(path), /showMedia\(/, path);
  }
  assert.match(code("components/settings/ListenPrefs.tsx"), /tellPlaying\(SOUND\.sample\)/);
});

test("멈춘 쪽은 막 소리를 내기 시작한 쪽의 잠금 화면 자리를 빼앗지 않는다", () => {
  assert.equal(takesMedia(null, "anchor", false), true);
  assert.equal(takesMedia("anchor", "anchor", false), true);
  assert.equal(takesMedia("anchor", "player", true), true);
  assert.equal(takesMedia("player", "anchor", false), false);
});

test("불러오는 중에 멈춘 것은 실패가 아니다", () => {
  assert.equal(interrupted(new DOMException("멈춤", "AbortError")), true);
  assert.equal(interrupted(new DOMException("막힘", "NotAllowedError")), false);
  assert.equal(interrupted(null), false);
});
