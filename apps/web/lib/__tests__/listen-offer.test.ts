import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenOfferKind, type ListenOfferInput } from '../listen-offer';

const base: ListenOfferInput = {
  onToday: true,
  docked: true,
  lastAsked: null,
  briefing: '2026-12-14:am',
  fromPush: false,
  tourAhead: false,
  anchor: 'idle',
  anchorPosMs: 0,
  todayPlaying: false,
  pickedToday: false,
  listenedItem: false,
  heard: false,
  freeUsedElsewhere: false,
};

test('아직 안 들은 브리핑이면 처음 듣기를 묻는다', () => {
  assert.equal(listenOfferKind(base), 'new');
});

test('브리핑마다 이 기기에서 한 번: 같은 브리핑은 다시 안 묻고, 다음 브리핑은 묻는다', () => {
  assert.equal(listenOfferKind({ ...base, lastAsked: '2026-12-14:am' }), null);
  assert.equal(listenOfferKind({ ...base, lastAsked: '2026-12-14:am', briefing: '2026-12-14:pm' }), 'new');
});

test('떠 있는 동안은 3초 뒤 남긴 물음으로 거두지 않는다(답하기 전에 사라지지 않게)', () => {
  assert.equal(listenOfferKind({ ...base, lastAsked: '2026-12-14:am', shown: true }), 'new');
  // 떠 있어도 듣기 시작하면 거둔다
  assert.equal(listenOfferKind({ ...base, lastAsked: '2026-12-14:am', shown: true, anchor: 'playing' }), null);
});

test('서버 답을 받기 전이거나 이미 들었으면 안 묻는다', () => {
  assert.equal(listenOfferKind({ ...base, heard: null }), null);
  assert.equal(listenOfferKind({ ...base, heard: true }), null);
  assert.equal(listenOfferKind({ ...base, listenedItem: true }), null);
  assert.equal(listenOfferKind({ ...base, pickedToday: true }), null);
  assert.equal(listenOfferKind({ ...base, anchor: 'done' }), null);
});

test('듣는 중·알림으로 들어옴·기능 안내 전·오늘 화면 밖·막대 없음은 안 묻는다', () => {
  assert.equal(listenOfferKind({ ...base, anchor: 'playing' }), null);
  assert.equal(listenOfferKind({ ...base, anchor: 'loading' }), null);
  assert.equal(listenOfferKind({ ...base, todayPlaying: true }), null);
  assert.equal(listenOfferKind({ ...base, fromPush: true }), null);
  assert.equal(listenOfferKind({ ...base, tourAhead: true }), null);
  assert.equal(listenOfferKind({ ...base, onToday: false }), null);
  assert.equal(listenOfferKind({ ...base, docked: false }), null);
});

test('Free가 그날 무료 브리핑을 다른 때 이미 들었으면 안 묻는다(누르면 결제 안내로 이어진다)', () => {
  assert.equal(listenOfferKind({ ...base, freeUsedElsewhere: true }), null);
});

test('앵커를 듣다 멈췄으면 서버가 들음으로 셌어도 이어 듣기를 묻는다', () => {
  assert.equal(listenOfferKind({ ...base, anchor: 'paused', anchorPosMs: 42_000, heard: true }), 'resume');
  assert.equal(listenOfferKind({ ...base, anchor: 'paused', anchorPosMs: 0 }), 'new');
});
