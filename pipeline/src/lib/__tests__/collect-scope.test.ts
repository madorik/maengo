import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { faceOf } from '@maengo/core/feed';
import { SOURCES } from '../../sources';

// 2026-12-27 사용자 '경제, 주식, 비트코인 외에는 기사 수집 안해야지'

test('출처는 경제·증권·코인·세계·IT뿐이다: 과학·건강·사회·정치·생활·연예·부동산을 다시 넣지 않는다', () => {
  for (const s of SOURCES) {
    assert.ok(faceOf(s) !== 'other' || s.section === 'world' || s.section === 'it-science', `${s.name}: 경제 밖 출처`);
    assert.doesNotMatch(s.name, /과학|의학|바이오|건강|사회|정치|연예|스포츠|부동산|문화/, s.name);
  }
});

test('수집은 제목 거르기를 지난 글만 넣는다', () => {
  const code = readFileSync(new URL('../../jobs/collect.ts', import.meta.url), 'utf8');
  assert.match(code, /fresh\.filter\(\(entry\) => wanted\(s, entry\.title\)\)/);
  assert.match(code, /source\.custom \|\| source\.kind !== 'rss' \|\| inScope\(title, FACES\.get\(source\.url\) \?\? 'other'\)/);
  // 이미 받아 둔 글도 브리핑 후보에서 같은 기준으로 뺀다
  assert.match(readFileSync(new URL('../../deliveries.ts', import.meta.url), 'utf8'), /const unfit = [^\n]*offTopic\(c\.title\)/);
});
