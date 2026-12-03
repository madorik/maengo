import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gainsBetween, riseOffsets, abilityType, abilityTypeLine, applyRaw, isWorkday, mondayOf, nextTier, nextTierLine, shownDelta, startScores, TIERS, seasonByKey, seasonDaysLeft, seasonOf, STAMP_LINES, stampLine, tierOf, tierUpLine, weeklyRaw, type AbilityScores } from '../abilities';

test('오를 때: 70까지는 그대로, 넘는 부분은 절반, 100에서 멈춘다', () => {
  assert.equal(applyRaw(30, 2), 2);
  assert.equal(applyRaw(69, 2), 1.5);
  assert.equal(applyRaw(80, 2), 1);
  assert.equal(applyRaw(99.5, 2), 0.5);
});

test('한 주 상한: 남은 만큼만 오른다', () => {
  assert.equal(applyRaw(30, 2, 1), 1);
  assert.equal(applyRaw(30, 2, 0), 0);
});

test('깎일 때: 10 밑으로는 안 내려간다', () => {
  assert.equal(applyRaw(30, -3), -3);
  assert.equal(applyRaw(11, -3), -1);
  assert.equal(applyRaw(10, -6), 0);
});

test('보이는 바뀐 점수는 0이 아니면 적어도 1', () => {
  assert.equal(shownDelta(0.2), 1);
  assert.equal(shownDelta(-0.4), -1);
  assert.equal(shownDelta(0), 0);
  assert.equal(shownDelta(4.6), 5);
});

test('월요일 정산: 기준에 못 미치면 깎고, 첫 주는 깎지 않는다', () => {
  const none = { listen: 0, read: 0, analyze: 0, topics: 0, picks: 0, quizzes: 2 };
  assert.deepEqual(weeklyRaw(none), { listen: -6, read: -5, analyze: -4, insight: -5, foresee: -3 });
  assert.deepEqual(weeklyRaw({ listen: 20, read: 3, analyze: 1, topics: 5, picks: 1, quizzes: 2 }), { insight: 5 });
  assert.deepEqual(weeklyRaw({ listen: 10, read: 1, analyze: 0, topics: 3, picks: 0, quizzes: 0 }), { listen: -3, read: -2, analyze: -4 });
  assert.deepEqual(weeklyRaw(none, true), {});
});

const with_ = (o: Partial<AbilityScores>): AbilityScores => ({ ...startScores(), ...o });

test('유형 이름', () => {
  assert.equal(abilityType(startScores(), false), '자라나는 새싹');
  assert.equal(abilityType(with_({ listen: 86, foresee: 78, read: 70, insight: 70, endure: 60, analyze: 52 }), true), '귀 밝은 예언가형');
  assert.equal(abilityType(with_({ endure: 75 }), true), '개근 장인형');
  assert.equal(abilityType({ listen: 80, read: 75, analyze: 72, insight: 78, foresee: 85, endure: 90 }, true), '빈틈없는 만능형');
  assert.equal(abilityType({ listen: 95, read: 92, analyze: 90, insight: 91, foresee: 93, endure: 99 }, true), '출퇴근 경제 고수형');
  assert.equal(abilityTypeLine(with_({ listen: 86, foresee: 78 }), true), '출퇴근길에 브리핑을 꾸준히 듣고 이번 주 일정 결과도 잘 맞혀요. 청취력과 예지력이 가장 높아요.');
});

test('등급: 몇 가지 능력이 몇 점을 넘었나로 정한다', () => {
  assert.equal(tierOf(startScores()).label, '그린 맹고');
  assert.equal(tierOf({ listen: 40, read: 36, analyze: 34, insight: 35, foresee: 36, endure: 40 }).label, '라이트 맹고');
  assert.equal(tierOf({ listen: 70, read: 46, analyze: 54, insight: 50, foresee: 54, endure: 70 }).label, '리치 맹고');
  assert.equal(tierOf({ listen: 90, read: 62, analyze: 74, insight: 70, foresee: 63, endure: 90 }).label, '프라임 맹고');
  // 한 능력만 높아서는 못 오른다
  assert.equal(tierOf({ ...startScores(), listen: 100, endure: 100 }).label, '라이트 맹고');
  // 맨 위는 예지력까지
  assert.equal(tierOf({ listen: 95, read: 90, analyze: 90, insight: 90, foresee: 78, endure: 95 }).label, '프라임 맹고');
  assert.equal(tierOf({ listen: 95, read: 90, analyze: 90, insight: 90, foresee: 82, endure: 95 }).label, '골드 맹고');
  assert.deepEqual({ ...nextTier({ listen: 70, read: 46, analyze: 54, insight: 50, foresee: 54, endure: 70 })!, progress: 0 }, { tier: TIERS[3], have: 2, count: 5, min: 60, stampDays: 0, progress: 0 });
  assert.equal(nextTierLine(nextTier({ listen: 70, read: 46, analyze: 54, insight: 50, foresee: 54, endure: 70 })!), '60점 넘은 능력 2/5');
  assert.equal(nextTier({ listen: 95, read: 90, analyze: 90, insight: 90, foresee: 82, endure: 95 }), null);
  assert.equal(tierUpLine(TIERS[0], TIERS[1]), '라이트 맹고로 익었어요!');
  assert.equal(tierUpLine(TIERS[3], TIERS[4]), '골드 맹고로 익었어요!');
});

test('시즌: 첫 시즌은 2027년 3월 31일까지, 그 뒤 분기마다', () => {
  assert.deepEqual(seasonOf('2026-12-02'), { key: '2027-Q1', number: 1, start: '2026-12-01', end: '2027-03-31', label: '시즌 1', endLabel: '3월 31일' });
  assert.equal(seasonOf('2027-03-31').key, '2027-Q1');
  assert.deepEqual(seasonOf('2027-04-01'), { key: '2027-Q2', number: 2, start: '2027-04-01', end: '2027-06-30', label: '시즌 2', endLabel: '6월 30일' });
  assert.equal(seasonOf('2028-02-10').label, '시즌 5');
  assert.equal(seasonDaysLeft('2027-03-31'), 1);
  assert.equal(seasonByKey('2027-Q1')!.start, '2026-12-01');
  assert.equal(seasonByKey('2027-Q3')!.end, '2027-09-30');
  assert.equal(seasonByKey('x'), null);
  assert.equal(seasonDaysLeft('2026-12-31'), 91);
});

test('라이트 맹고는 이틀 들어도 된다', () => {
  assert.equal(tierOf(startScores(), 1).label, '그린 맹고');
  assert.equal(tierOf(startScores(), 2).label, '라이트 맹고');
  assert.equal(nextTierLine(nextTier(startScores(), 1)!), '내일도 들으면 돼요');
  assert.equal(nextTierLine(nextTier(startScores(), 0)!), '이틀 들으면 돼요');
  assert.equal(nextTier(startScores(), 2)!.tier.label, '리치 맹고');
});

test('도장 응원 말: 같은 날은 같고 열흘이면 모두 한 번씩', () => {
  assert.equal(stampLine('am', '2026-12-03'), stampLine('am', '2026-12-03'));
  const seen = new Set(Array.from({ length: 10 }, (_, i) => stampLine('pm', `2026-12-${String(i + 1).padStart(2, '0')}`)));
  assert.equal(seen.size, STAMP_LINES.pm.length);
  assert.notEqual(stampLine('am', '2026-12-03'), stampLine('am', '2026-12-04'));
});

test('오른 점수: 보이는 점수가 바뀐 것만, 옆으로 나눈 자리', () => {
  const s = startScores();
  assert.deepEqual(gainsBetween(s, { ...s, endure: s.endure + 2, listen: s.listen + 0.2 }), [{ ability: 'endure', delta: 2 }]);
  assert.deepEqual(gainsBetween({ ...s, listen: 30.4 }, { ...s, listen: 30.6, read: s.read + 1 }), [{ ability: 'listen', delta: 1 }, { ability: 'read', delta: 1 }]);
  assert.deepEqual(gainsBetween({ ...s, foresee: 30 }, { ...s, foresee: 24 }), []);
  assert.deepEqual(riseOffsets(1), [0]);
  assert.deepEqual(riseOffsets(2), [-58, 58]);
  assert.deepEqual(riseOffsets(3), [-100, 0, 100]);
});

test('다음 등급까지 진행률(경험치 막대)', () => {
  const s = startScores();
  assert.equal(nextTier(s, 0)!.progress, 0);
  assert.equal(nextTier(s, 1)!.progress, 0.5);
  assert.equal(nextTier({ ...s, listen: 35 }, 0)!.progress, 0.5);
  assert.equal(nextTier({ ...s, listen: 40 }, 0)!.tier.label, '리치 맹고');
  // 리치(세 능력 50): 45·40·30 → (0.75 + 0.5 + 0) / 3
  assert.equal(Math.round(nextTier({ ...s, listen: 40, endure: 45 }, 0)!.progress * 100), 42);
});

test('주와 평일', () => {
  assert.equal(mondayOf('2026-12-02'), '2026-11-30');
  assert.equal(mondayOf('2026-12-06'), '2026-11-30');
  assert.equal(mondayOf('2026-11-30'), '2026-11-30');
  assert.equal(isWorkday('2026-12-02'), true);
  assert.equal(isWorkday('2026-12-05'), false);
  assert.equal(isWorkday('2026-12-25'), false);
});
