import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '../../../..');

test('서버 노드 판은 하나로 고정한다(2026-12-27 점검: ">=22"라 운영이 시험해 보지 않은 26판으로 저절로 올라가 있었다)', () => {
  const pin = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { engines: { node: string } }).engines.node;
  const major = /^(\d+)\.x$/.exec(pin)?.[1];
  assert.ok(major, `package.json engines.node는 '24.x'처럼 큰 판을 하나로 적는다(지금 '${pin}')`);
  for (const f of readdirSync(join(root, '.github/workflows'))) for (const m of readFileSync(join(root, '.github/workflows', f), 'utf8').matchAll(/node-version:\s*(\d+)/g)) assert.equal(m[1], major, f);
});

test('요청 본문이 null이어도 서버 오류가 나지 않게, 빈 객체로만 막지 않는다(2026-12-27 점검: 두 자리가 null을 받고 500)', () => {
  const api = join(root, 'apps/web/app/api');
  const files = readdirSync(api, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('route.ts'));
  assert.ok(files.length > 20);
  const bad = files.filter((f) => /\.json\(\)\.catch\(\(\) => \(\{\s*\}\)\)(?!\)?\s*\?\?)/.test(readFileSync(join(api, f), 'utf8')));
  assert.deepEqual(bad, [], "(await req.json().catch(() => null)) ?? {} 로 적는다");
});

test('이슈 분석은 두 번 다 같은 표기로 바꾼 소식을 쓴다(2026-12-27 연습: 두 번째만 저장된 소식을 그대로 써서 근거 줄에 "5.25bp"가 남았다)', () => {
  const src = readFileSync(join(root, 'apps/web/lib/server/briefing-insight.ts'), 'utf8');
  for (const name of ['function briefingItems(', 'function fillDetails(']) {
    const at = src.indexOf(name);
    assert.ok(at > 0, name);
    assert.match(src.slice(at, at + 900), /plainItem\(i, /, name);
  }
});
