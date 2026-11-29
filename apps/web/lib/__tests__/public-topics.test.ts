import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOPIC_GROUPS } from '@maengo/core/topics';
import { inFocus } from '@maengo/core/sections';
import { detailsLine, PUBLIC_TOPICS, publicTopicBySlug, RETIRED_TOPIC_SLUGS, topicsPath } from '../public-topics';

test('공개 분야는 경제·부동산 안의 관심 분야만(2026-11-29)이고 주소가 겹치지 않는다', () => {
  assert.deepEqual(
    PUBLIC_TOPICS.map((t) => t.id),
    TOPIC_GROUPS.filter((t) => inFocus(t.id)).map((t) => t.id),
  );
  assert.deepEqual(PUBLIC_TOPICS.map((t) => t.id), ['stock', 'coin']);
  assert.equal(new Set(PUBLIC_TOPICS.map((t) => t.slug)).size, PUBLIC_TOPICS.length);
});

test('내린 분야(AI·반도체·로봇·Tech) 주소는 따로 알고, 뉴스 분야는 열지 않는다', () => {
  assert.deepEqual([...RETIRED_TOPIC_SLUGS].sort(), ['ai', 'chip-robot', 'tech']);
  assert.equal(publicTopicBySlug('tech'), undefined);
  assert.equal(publicTopicBySlug('ai'), undefined);
  assert.equal(publicTopicBySlug('politics'), undefined);
  assert.equal(publicTopicBySlug('stock')?.id, 'stock');
  assert.equal(topicsPath('stock'), '/topics/stock');
});

test('세부 관심사 줄은 max개까지 쓰고 남으면 "등"을 붙인다', () => {
  const stock = publicTopicBySlug('stock')!;
  assert.ok(stock.details.length > 3);
  assert.equal(detailsLine(stock, 2), `${stock.details[0]}, ${stock.details[1]} 등`);
  assert.equal(detailsLine(stock), stock.details.join(', '));
});
