import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withDecided } from '../decided';
import { actsOf, carryNoteOf, changeOf, developments, isFlash, mayChange, missedCandidates, spineCandidates, staleBy, storedCarry, withoutHousing, type EarlierStory, type LineupCandidate } from '../feed';

// 2026-12-28 첫 평일 점검: 06:35 '트럼프, 수출통제법 서명 않겠다'를 받고도 07:10 출근길에 넣지 못했고, 12-24 무역휴전 연장은 그날 두 브리핑에 모두 없었다. 실제 제목으로 본다

type C = LineupCandidate & { centroid: number[] };
/** 기준 방향에서 cos만큼 떨어진 단위 벡터(둘째 축은 사건마다 다르게) */
const at = (cos: number, axis = 1): number[] => {
  const v = [cos, 0, 0, 0];
  v[axis] = Math.sqrt(1 - cos * cos);
  return v;
};
const cand = (id: number, title: string, ageHours: number, centroid: number[], over: Partial<C> = {}): C => ({ id, title, ageHours, size: 1, sourceWeight: 1, lang: 'ko', quality: 1, views: null, hnPoints: null, isVideo: false, impact: null, topics: [], centroid, ...over }) as unknown as C;
const FLASH = '[속보] 트럼프 "대중 반도체 수출통제법 서명 않겠다…미중관계 타격"';

test('결정 말: 됨·할 참·안 됨·까닭으로 든 것을 가른다', () => {
  assert.equal(actsOf(FLASH).get('서명'), 'no');
  assert.equal(actsOf('트럼프 대중 반도체 수출통제법 서명 방침').get('서명'), 'plan');
  assert.equal(actsOf('中, 트럼프 반도체 수출통제법 서명에 반발').get('서명'), 'cited');
  assert.equal(actsOf('트럼프, 칩통제법 서명해도 거부해도 부담').get('서명'), 'plan');
  assert.equal(actsOf('인상적인 실적, 합의문 공개').size, 0, '다른 낱말의 앞머리는 결정 말이 아니다');
});

test('바뀐 것인지: 뒤집힘과 다음 단계, 까닭으로 든 것과 그대로인 것은 아니다', () => {
  const how = (a: string, b: string) => changeOf(a, b)?.how ?? null;
  assert.equal(how(FLASH, '중국, 트럼프 반도체 수출통제법 서명 방침에 대응 경고'), 'reversed');
  assert.equal(how('이란, 호르무즈 봉쇄 해제', '이란, 호르무즈 봉쇄'), 'reversed');
  assert.equal(how('일본은행 기준금리 1.25%로 인상', '일본은행 기준금리 인상 검토'), 'advanced');
  assert.equal(how('中, 트럼프 반도체 수출통제법 서명에 반발', '트럼프 대중 반도체 수출통제법 서명 방침'), null);
  assert.equal(how('미중 무역휴전 6개월 연장에 뉴욕증시 상승', '미중, 무역휴전 6개월 연장 합의'), null);
});

test('견줄 제목: 속보여도 풀이·전망·증시와 먼 소식은 사건을 바꾸지 못한다', () => {
  assert.ok(isFlash(FLASH) && mayChange(FLASH));
  assert.equal(mayChange('트럼프는 왜 반도체 수출통제법에 서명하지 않나'), false);
  assert.equal(mayChange('일산대교 통행료 무료화 합의'), false);
  assert.equal(mayChange(null), false);
});

const told: EarlierStory = { id: 900, title: '중국, 트럼프 반도체 수출통제법 서명 방침에 대응 경고', centroid: at(1), ageHours: 45, told: 'past' };
const none = { outletsOf: () => 1, exclude: new Set<number>() };

test('바뀐 소식: 언론사 한 곳·약한 분류여도 뒤집힌 속보는 고르고, 틀린 말이 된 앞 묶음은 뺀다', () => {
  const old = cand(2, '트럼프 "칩통제법 서명" 中 "단호대응"', 60, at(0.9), { size: 17 });
  const flash = cand(1, FLASH, 0.6, at(0.875));
  const [d, ...more] = developments([flash, old], [told], none);
  assert.equal(d?.item.id, 1);
  assert.deepEqual([d!.change.act, d!.change.how, d!.same, d!.before.told], ['서명', 'reversed', true, 'past']);
  assert.equal(more.length, 0);
  assert.deepEqual(staleBy(d!, [flash, old, cand(3, '삼성전자, 반도체 수출 계약에 서명', 30, at(0.2))]), [2]);
});

test('바뀐 소식: 먼 사건·오래된 소식·이미 같은 말을 전한 것은 고르지 않는다', () => {
  assert.equal(developments([cand(1, FLASH, 0.6, at(0.5))], [told], none).length, 0, '다른 사건');
  assert.equal(developments([cand(1, FLASH, 20, at(0.875))], [told], none).length, 0, '16시간 넘음');
  const said: EarlierStory = { ...told, id: 901, title: '트럼프, 반도체 수출통제법 서명 거부', ageHours: 5, told: 'today' };
  assert.equal(developments([cand(1, FLASH, 0.6, at(0.875))], [said, told], none).length, 0, '오늘 아침 이미 전함');
  assert.equal(developments([cand(1, FLASH, 0.6, at(0.875))], [told], { ...none, exclude: new Set([1]) }).length, 0);
});

test('바뀐 소식: 같은 바뀜은 하나로, 언론사가 많은 묶음이 대표', () => {
  const flash = cand(1, FLASH, 1, at(0.875));
  const full = cand(2, '트럼프, 대중 반도체 수출통제법 서명 거부…법은 1월 1일 발효', 0.5, at(0.88), { size: 6 });
  const out = developments([flash, full], [told], { outletsOf: (id) => (id === 2 ? 6 : 1), exclude: new Set() });
  assert.deepEqual(out.map((d) => [d.item.id, d.twins.map((t) => t.id)]), [[2, [1]]]);
});

test('놓친 소식: 전날 저녁~정오에 여러 언론사가 다룬 증시 소식만. 지수 마감·코인·오후 소식은 아니다', () => {
  const truce = cand(1, '[속보] 中 "美와 무역휴전 내년 7월까지 6개월 연장 합의"', 11, at(1), { size: 9 });
  const pool = [truce, cand(2, '뉴욕증시 상승 마감, 다우 0.86% 올라', 11, at(1), { size: 9 }), cand(3, '비트코인 5만 달러 돌파', 11, at(1), { size: 9 }), cand(4, '미국, 중국산 수입품 관세 인상 발표', 2, at(1), { size: 9 }), cand(5, '미국, 중국산 수입품 관세 인상 예고', 30, at(1), { size: 9 })];
  assert.deepEqual(missedCandidates(pool, { outletsOf: () => 6, exclude: new Set() }).map((c) => c.id), [1]);
  assert.equal(missedCandidates(pool, { outletsOf: () => 1, exclude: new Set() }).length, 0, '언론사 한 곳');
  assert.equal(missedCandidates(pool, { outletsOf: () => 6, exclude: new Set([1]) }).length, 0, '이미 전함');
});

test('공통 목록에 적은 표시를 그대로 읽는다', () => {
  for (const n of [{ kind: 'missed' }, { kind: 'changed' }, { kind: 'changed', before: '서명 방침', told: 'today' }] as const) assert.deepEqual(carryNoteOf({ c: 1, t: 'economy', ...storedCarry(n) }), n);
  assert.equal(carryNoteOf({ c: 1, t: 'economy' }), null);
  assert.deepEqual(storedCarry(undefined), {});
});

test('퇴근길 첫 자리: 숫자 한 줄짜리 시세 글보다 마감 기사', () => {
  const eco = [{ topicId: 'stock', relevance: 0.9 }];
  const stub = cand(1, '[코스닥] 3.30p(0.45%) 내린 737.23(장종료)', 1, at(1), { topics: eco });
  const story = cand(2, '코스피 이틀 연속 올랐지만 상승폭 반납, 외국인 순매도에 마감', 1.2, at(1), { topics: eco });
  const kr = spineCandidates([stub, story], 'pm', { date: '2026-12-24', now: new Date('2026-12-24T17:10:00+09:00'), marketOpen: true, exclude: new Set() }).find((x) => x.kind === 'kr-close');
  assert.equal(kr?.picks[0]?.id, 2);
});

test("이미 정해진 일을 '기대'로 쓴 글: 자료가 된 일로 말할 때만 고친다", () => {
  const src = '이날 뉴욕증시는 전날 발표된 미·중 무역휴전 6개월 연장에 따른 낙관론이 이어졌다.';
  assert.equal(withDecided('미·중 무역휴전 연장 기대와 기술주 매수세가 지수 상승을 뒷받침.', src), '미·중 무역휴전 연장과 기술주 매수세가 지수 상승을 뒷받침.');
  assert.equal(withDecided('무역휴전 연장 기대감에 상승', '미·중 무역 휴전이 6개월 연장된 데 따른 낙관론'), '무역휴전 연장에 상승');
  assert.equal(withDecided('휴전 합의 기대로 유가 하락', '양측이 휴전에 합의했다'), '휴전 합의로 유가 하락');
  for (const [t, s] of [
    ['무역휴전 연장 기대에 상승', '미중 무역휴전 연장 가능성에 상승'],
    ['추가 연장 기대에 상승', src],
    ['무역휴전 연장 기대가 커졌다', src],
    ['연준 금리 인하 기대에 상승', '유럽중앙은행이 금리를 인하했다'],
  ] as const) assert.equal(withDecided(t, s), t);
});

test('지표 소식에 낀 집값 문장은 AI에 넘기지 않는다(12-24 소비심리: 사실 줄이 세 번에 두 번 집값 전망지수였다)', () => {
  const x = {
    title: '소비심리 3개월째 하락, 집값 상승 기대도 큰 폭 후퇴',
    short: '12월 소비자심리지수 102.0으로 1.1포인트 하락해 8개월 만에 최저. 주택가격전망지수는 12포인트 내린 106, 취업기회전망지수는 3포인트 하락한 80.',
    body: ['소비자심리지수(CCSI)는 102.0으로 전월보다 1.1포인트 내렸어요. 3개월 연속 하락했어요.', '1년 뒤 집값 전망을 나타내는 주택가격전망지수는 12포인트 떨어진 106이에요. 서울 아파트값 내림세가 확대된 영향이에요.'],
  };
  const y = withoutHousing(x);
  assert.equal(y.title, '소비심리 3개월째 하락');
  assert.equal(y.short, '12월 소비자심리지수 102.0으로 1.1포인트 하락해 8개월 만에 최저. 취업기회전망지수는 3포인트 하락한 80.');
  assert.deepEqual(y.body, [x.body[0]]);
  const same = { title: '코스피 5,246.43 마감, 기관 1조 5,442억 원 순매수', short: '코스피 0.44% 상승, 코스닥은 0.45% 하락.', body: ['코스피가 5,246.43으로 마감했어요.'] };
  assert.deepEqual(withoutHousing(same), same, '집값 말이 없으면 그대로');
  const house = { title: '집값 상승 기대 9개월 만에 최대폭 하락, 소비심리도 후퇴', short: '주택가격전망지수 106.', body: ['집값 전망이 내렸어요.'] };
  assert.deepEqual(withoutHousing(house), house, '제목부터 집값이면 그대로(고르기가 거른다)');
});
