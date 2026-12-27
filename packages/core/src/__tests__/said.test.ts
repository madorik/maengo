import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indicatorOf } from '../event-facts';
import { reachText } from '../event-record';
import { mergeBetter, outlookStyleIssues, type OutlookEvent } from '../outlook';
import { BRANCH_RULE } from '../issue-watch';
import { badFix, OUTLOOK_REVIEW_SYSTEM, outlookTone } from '../outlook-review';
import { dropCondition, plainSaid, SAID_RULE, stiffIssues, WRITTEN_WORDS } from '../said';

// 2026-12-27 사용자 '아 문장 너무 어색하다. 원고처럼 작성해줄수없어?' — 그날 운영에 나가 있던 글(왼쪽)과 원고처럼 다시 쓴 글(오른쪽)
const PAIRS: [string, string][] = [
  ['수출 호조로 실적 눈높이가 높아져 반도체주가 먼저 반응할 수 있습니다. 석 달 새 35% 밀려 되돌릴 여지는 있지만, 과거 코스피 방향은 엇갈려 시장 전체로 번지지는 않을 수 있습니다.',
    '수출이 또 두 배 넘게 늘었다는 뜻이라, 반도체주가 가장 먼저 힘을 받을 수 있습니다. 석 달 동안 35% 떨어져 반등할 힘도 남아 있지만, 이렇게 수출이 잘 나온 달에도 코스피는 오를 때와 내릴 때가 엇갈렸습니다.'],
  ['금리에 민감한 반도체가 부담을 덜며 먼저 숨을 돌릴 여지가 있습니다. 1월 8일 고용보고서가 이어져 반응은 그 발표 전까지로 제한될 수 있습니다.',
    '금리가 더 오를 수 있다는 걱정에 반도체주와 인터넷주가 먼저 흔들릴 수 있습니다. 다만 그동안 금리가 오른 뒤에도 반도체주는 대체로 올랐던 만큼, 시장 전체가 크게 밀릴 가능성은 작아 보입니다.'],
  ['금리 부담 완화 기대에 건설주가 먼저 숨을 돌릴 수 있습니다. 최근 한 달 23% 오르며 반가운 물가도 일부 반영돼 추가 반등은 제한될 수 있습니다.',
    '금리 걱정을 한결 덜게 된 건설주에는 반가운 소식입니다. 다만 한 달 사이 이미 23% 올라서, 여기서 더 크게 오르기는 쉽지 않아 보입니다.'],
];
test('소리 내어 읽으면 걸리는 글은 짚고, 원고처럼 쓴 글은 둔다', () => {
  for (const [stiff, said] of PAIRS) {
    assert.ok(stiffIssues(stiff, { path: true }).length >= 2, stiff);
    assert.deepEqual(stiffIssues(said, { path: true }), [], said);
  }
});

test('같은 끝맺음이 잇달아 나오거나, 문장이 길거나, 바로 위 조건을 되풀이하면 짚는다', () => {
  assert.match(stiffIssues('반도체주가 흔들릴 수 있습니다. 인터넷주도 함께 밀릴 수 있습니다.').join(), /잇달아/);
  assert.deepEqual(stiffIssues('반도체주가 흔들릴 수 있습니다. 인터넷주도 함께 밀리기 쉽습니다.'), []);
  assert.match(stiffIssues(`${'물가가 오르고 대출 이자까지 늘면서 '.repeat(5)}지갑이 닫히고 있습니다.`).join(), /길다/);
  assert.match(stiffIssues('물가가 예상보다 높게 나오면, 건설주가 눌리기 쉽습니다.', { path: true }).join(), /바로 위/);
  assert.deepEqual(stiffIssues('물가가 예상보다 높게 나오면, 건설주가 눌리기 쉽습니다.'), []); // 갈래가 아니면 괜찮다
});

test('지표가 증시에 닿는 길(AI가 말버릇을 배우는 자료 글)에도 보고서 말을 두지 않는다', () => {
  const titles = ['미국 소비자물가', '미국 고용보고서', 'FOMC 의사록', '한국은행 금통위 금리 결정', '일본은행 금리 결정', '유럽중앙은행 금리 결정', '한국 소비자물가', '한국 산업활동', '한국 수출', '한국 GDP'];
  let n = 0;
  for (const t of titles) {
    const text = reachText(indicatorOf(t));
    if (!text) continue;
    n++;
    assert.deepEqual(stiffIssues(text).filter((x) => !/길다/.test(x)), [], t);
    assert.doesNotMatch(text, /숨을 돌|눌림|닿음|뒤따름|커짐|약함/, t);
  }
  assert.ok(n >= 8, `${n}개`);
});

test('바로 위에 보이는 조건을 되풀이한 첫마디는 코드가 뺀다', () => {
  assert.equal(dropCondition('물가가 2.8% 아래로 나오면 금리가 더 오를 걱정이 줄어, 건설회사에는 반가운 소식입니다. 다만 이미 많이 올랐습니다.', '2.8%보다 낮으면'), '금리가 더 오를 걱정이 줄어, 건설회사에는 반가운 소식입니다. 다만 이미 많이 올랐습니다.');
  assert.equal(dropCondition('연준이 더 올리자는 쪽으로 기울면, 먼 훗날의 이익을 보고 사는 반도체주부터 흔들리기 쉽습니다.', '더 올리자는 뜻이 강하면'), '먼 훗날의 이익을 보고 사는 반도체주부터 흔들리기 쉽습니다.');
  assert.equal(dropCondition('생산이 두 달째 줄면 회사들이 덜 팔 것이라는 걱정에 자동차주가 흔들리기 쉽습니다.', '두 달째 줄면'), '회사들이 덜 팔 것이라는 걱정에 자동차주가 흔들리기 쉽습니다.');
  // 조건이 아니라 그 결과를 말하는 마디, 이름씨 '반면', 남는 글이 너무 짧은 것은 둔다
  for (const [t, w] of [['금리가 더 오를 걱정이 줄면, 앞날의 이익을 보고 사는 반도체주에는 반가운 소식입니다.', '멈추자는 뜻이 강하면'], ['반면 건설주에는 반가운 소식입니다. 이자 걱정이 줄기 때문입니다.', '2.8%보다 낮으면'], ['물가가 2.8%를 웃돌면 부담입니다. 건설주부터 눌리기 쉽습니다.', '2.8%보다 높으면'], ['근원 PCE가 월간 0.2% 전망을 웃돌면 금리 걱정이 다시 살아나, 반도체주가 흔들리기 쉽습니다.', '물가가 예상 웃돌면']]) assert.equal(dropCondition(t!, w!), t);
});

test("승부처가 아닌 일정은 첫 문장만 보이니, 첫 문장이 그 발표 이야기여야 한다", () => {
  const hit = (title: string, teaser: string) => outlookStyleIssues({ headline: '', events: [ev([], teaser, title)] }).some((x) => /첫 문장만/.test(x));
  assert.ok(hit('한국 11월 산업활동, 생산 반등하면 경기 기대', '정부는 반도체가 잘 팔린 덕분에 내년 경제가 3.9% 성장할 것으로 내다봤습니다. 10월 생산은 줄었습니다.'));
  assert.ok(hit('한국 12월 소비자물가, 대출 부담 커질까', '소비심리가 석 달째 나빠졌습니다. 물가까지 뛰면 걱정이 커집니다.'));
  assert.ok(!hit('한국 11월 산업활동, 생산 반등하면 경기 기대', '10월에 뒷걸음쳤던 공장 생산이 11월에는 다시 늘었는지 알 수 있습니다.'));
  assert.ok(!hit('한국 12월 소비자물가, 대출 부담 커질까', '농산물값이 다섯 달째 내린 덕분에 물가 오름폭도 조금씩 줄어 왔습니다.'));
});

const ev = (paths: [string, string][], teaser = '석유류가 다시 오르고 있습니다. 장바구니 물가도 함께 뛰고 있습니다.', title = '한국 소비자물가, 장바구니 부담'): OutlookEvent => ({
  date: '2026-12-31', title, teaser, detail: '', tags: [], ids: [], source: 'calendar', paths: paths.map(([when, then]) => ({ when, then })),
});
test("한 주 글이 모두 '~라는 뜻이라'로 시작하면 다르게 시작하라고 한다", () => {
  const two = (n: number) => Array.from({ length: n }, (_, i) => ev([[`${i + 2}%보다 높으면`, '물가가 다시 뛰고 있다는 뜻이라, 건설주부터 눌리기 쉽습니다. 다만 하루 흔들림에 그칠 가능성이 큽니다.']], undefined, `일정 ${i}, 부담`));
  const hit = (n: number) => outlookStyleIssues({ headline: '', events: two(n) }).filter((x) => /뜻이라/.test(x)).length;
  assert.equal(hit(3), 0);
  assert.equal(hit(5), 2);
});

test('다시 쓴 글이 말만 매끄럽고 내용이 비었으면 처음 글을 둔다', () => {
  const first = ev([['높으면', '금리 걱정에 대출이 많은 건설주부터 눌릴 여지가 있습니다. 한 달 사이 23% 올라 매물도 나오기 쉽습니다.'], ['낮으면', '금리 걱정을 덜게 된 건설주에는 반가운 소식입니다. 다만 이미 많이 올라서 크게 오르기는 쉽지 않아 보입니다.']]);
  const hollow = ev([['높으면', '물가 부담이 이어집니다. 금리 하락 기대가 약해집니다.'], ['낮으면', '물가 걱정이 줄어듭니다. 금리 부담이 줄어듭니다.']]);
  assert.equal(mergeBetter({ headline: '', events: [first] }, { headline: '', events: [hollow] }).events[0]!.paths![0]!.then, first.paths![0]!.then);
});

test("'수출이 잘됐다는 소식'을 기대가 식었다로 읽지 않는다(연습에서 청신호가 적신호로 뒤집혔다)", () => {
  assert.equal(outlookTone('반도체가 잘 팔렸다는 소식에, 회사들이 더 벌 것이라는 기대가 커질 수 있습니다.'), 'good');
  assert.equal(outlookTone('회사들이 더 벌 것이라는 기대가 식을 수 있습니다.'), 'bad');
});

test('재검토가 말투를 고친다며 더 굳은 글로 바꾸면 받지 않는다', () => {
  const before = '금리 걱정을 덜게 된 건설주에는 반가운 소식입니다. 다만 한 달 사이 이미 23% 올라서, 더 크게 오르기는 쉽지 않아 보입니다.';
  const fix = '금리 부담 완화로 건설주의 실적 눈높이가 높아질 여지가 있습니다. 다만 한 달 23% 올라 추가 반등은 제한될 수 있습니다.';
  assert.match(badFix({ key: 'e1.p1.then', kind: 'wording', problem: '말이 어색함', fix }, before)!, /굳은/);
});

test('재검토도 같은 말투로 고친다', () => {
  assert.ok(OUTLOOK_REVIEW_SYSTEM.includes(SAID_RULE));
});

test("'결과에 따라'의 글말은 쉬운 말로 바꾼다(12-26·27 브리핑에 나간 글)", () => {
  const pairs: [string, string][] = [
    ['석 달 새 35% 빠진 반도체주에 되돌릴 여지. 한 달 새 10% 올라 반등 폭은 제한될 가능성.', '석 달 새 35% 빠진 반도체주가 반등할 가능성. 한 달 새 10% 올라 반등 폭은 크지 않을 가능성.'],
    ['앞날의 이익 비중이 큰 반도체주가 먼저 눌릴 가능성. 석 달 새 35% 빠진 뒤라 추가 하락은 제한될 여지.', '앞날의 이익 비중이 큰 반도체주가 먼저 눌릴 가능성. 석 달 새 35% 빠진 뒤라 추가 하락은 크지 않을 가능성.'],
    ['눌렸던 인터넷·건설주가 먼저 숨을 돌릴 여지. 이미 끝난 회의의 기록이라 하루 반응에 그칠 여지.', '눌렸던 인터넷·건설주가 먼저 숨을 돌릴 가능성. 이미 끝난 회의의 기록이라 하루 반응에 그칠 가능성.'],
    ['한 달 새 23% 올라 차익 매물도 나오기 쉬운 자리.', '한 달 새 23% 올라 차익 매물도 나오기 쉬움.'],
    ['반도체는 석 달 새 35% 하락해 되돌림 여지도 남은 자리.', '반도체는 석 달 새 35% 하락해 반등 가능성도 있음.'],
    ['가격 인상에도 수요 유지, 물가 압력 이어질 여지', '가격 인상에도 수요 유지, 물가 압력 이어질 가능성'],
    ['금리에 민감한 반도체·인터넷주가 먼저 눌릴 가능성', '금리에 크게 흔들리는 반도체·인터넷주가 먼저 눌릴 가능성'],
    ['이틀 뒤 고용 발표까지 제한적일 가능성.', '이틀 뒤 고용 발표까지 크지 않을 가능성.'],
  ];
  for (const [was, now] of pairs) {
    assert.equal(plainSaid(was), now);
    assert.equal(plainSaid(now), now);
  }
  // 사실을 말한 글은 건드리지 않는다
  for (const t of ['해석의 여지 있음', '정책 여지 축소', '1월부터 외국인 거래가 제한될 가능성', '정책 여력이 줄어든 상황', '대중 반도체 수출 제한 확대']) assert.equal(plainSaid(t), t);
});

test('쓰지 않는 말 목록은 하나다: 일정 말투 규칙에도 그대로 들어 있다', () => {
  assert.ok(SAID_RULE.includes(WRITTEN_WORDS));
  assert.ok(BRANCH_RULE.includes(WRITTEN_WORDS));
});

test('브리핑 갈래도 바로 위 조건을 되풀이한 첫마디를 뺀다(12-27 연습)', () => {
  assert.equal(dropCondition('추가 인상 의견이 많으면 반도체주가 먼저 눌릴 가능성. 석 달 새 35% 내려 추가 하락은 줄어들 수 있음', '추가 인상 의견이 많으면', 10), '반도체주가 먼저 눌릴 가능성. 석 달 새 35% 내려 추가 하락은 줄어들 수 있음');
});
