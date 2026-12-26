import assert from "node:assert/strict";
import { test } from "node:test";
import { showFolded } from "../player/fold";

test("접어 둔 듣기 막대: 안내 중이거나 브리핑 알림으로 들어오면 편다, 다시 접으면 접힌 채로", () => {
  const base = { folded: true, touring: false, fromPush: false, refolded: false };
  assert.equal(showFolded(base), true);
  assert.equal(showFolded({ ...base, folded: false }), false);
  assert.equal(showFolded({ ...base, touring: true }), false);
  assert.equal(showFolded({ ...base, fromPush: true }), false);
  assert.equal(showFolded({ ...base, fromPush: true, refolded: true }), true);
});
