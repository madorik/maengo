import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groundSummary, quoted, runTrust, summaryItems, trustOf, trustPrompt, trustScore } from '../trust';
import { scriptGround } from '../briefing-script';

const SOURCE = '코인베이스는 문제가 된 버그는 이미 수정했으며 공격자를 추적하고 유출 자금을 회수하기 위한 조치를 진행하고 있다고 덧붙였다. 전국 휘발유 평균 가격은 L당 1천810.8원으로 전주보다 22.7원 내렸다. 국내 증시는 28일 다시 문을 연다. 내년 2월부터 실거래를 한다.';
const check = (key: string, says: string, quotes: string[], extra: object = {}) => ({ key, says, quotes, gap: '', fix: '', ...extra });

test('옮긴 구절이 정말 자료에 있는지 본다(띄어쓰기·문장부호는 안 본다, 지어낸 구절은 거짓)', () => {
  assert.ok(quoted('전국 휘발유 평균가격은 L당 1천810.8원', SOURCE));
  assert.ok(quoted('유출 자금을 회수하기 위한 조치를 진행하고 있다', SOURCE));
  assert.ok(!quoted('유출 자금을 모두 회수해 고객에게 돌려줬다', SOURCE));
  assert.ok(!quoted('전국 휘발유 평균 가격은 L당 1천910.8원으로 전주보다 32.7원 올랐다', SOURCE));
  assert.ok(!quoted('28일', SOURCE.replace('28일', '29일')));
});

test('점수는 확인된 문장 ÷ 전체 문장, AI가 맞다고 해도 구절이나 숫자가 자료에 없으면 확인된 것이 아니다', () => {
  const items = [
    { key: '1-1', text: '전국 휘발유값은 약 1,811원으로 내렸습니다.' },
    { key: '1-2', text: '회사는 유출 자금을 회수하고 있습니다.' },
    { key: '1-3', text: '휘발유값은 45.2원 내렸습니다.' },
    { key: '1-4', text: '국내 증시는 12월 28일 다시 문을 엽니다.' },
    { key: '1-5', text: '2027년 2월부터 실거래를 합니다.' },
    { key: '1-6', text: '고객에게 돌려줬습니다.' },
  ];
  const t = trustOf(items, { checks: [
    check('1-1', 'same', ['전국 휘발유 평균 가격은 L당 1천810.8원으로 전주보다 22.7원 내렸다']),
    check('1-2', 'part', ['유출 자금을 회수하기 위한 조치를 진행하고 있다고 덧붙였다'], { gap: '이미 회수 중이라고 함', fix: '회사는 유출 자금을 회수하기 위한 조치를 진행하고 있습니다.' }),
    check('1-3', 'same', ['전주보다 22.7원 내렸다']),
    check('1-4', 'same', ['국내 증시는 28일 다시 문을 연다']),
    check('1-5', 'same', ['내년 2월부터 실거래를 한다']),
    check('1-6', 'same', ['유출 자금을 모두 고객에게 돌려줬다고 밝혔다']),
  ] }, SOURCE);
  assert.equal(t.confirmed, 3);
  assert.equal(trustScore(t), 50);
  assert.deepEqual(t.open.map((o) => [o.key, o.says, o.fix]), [
    ['1-2', 'part', '회사는 유출 자금을 회수하기 위한 조치를 진행하고 있습니다.'],
    ['1-3', undefined, undefined],
    ['1-6', undefined, undefined],
  ]);
});

test('고침에 자료에 없는 숫자를 보태면 받지 않고, 답이 절반도 안 오면 못 잰 것이다', () => {
  const items = [{ key: '1', text: '휘발유값이 올랐습니다.' }];
  const t = trustOf(items, { checks: [check('1', 'part', ['전주보다 22.7원 내렸다'], { gap: '방향', fix: '휘발유값이 99원 내렸습니다.' })] }, SOURCE);
  assert.equal(t.open[0]!.fix, undefined);
  const none = trustOf([...items, { key: '2', text: '나.' }, { key: '3', text: '다.' }], { checks: [check('1', 'same', ['22.7원 내렸다'])] }, SOURCE);
  assert.equal(none.total, 0);
  assert.ok(none.error);
  assert.equal(trustScore(none), null);
  assert.match(trustPrompt(items, SOURCE, '오늘은 일요일'), /\[오늘\][\s\S]*오늘은 일요일[\s\S]*\[자료\][\s\S]*\[글\]\n1 휘발유값이/);
});

test('소식 요약: 근거가 일부뿐인 문장은 원문대로 고치고, 없는 문장은 빼고, 코드만 의심한 문장은 둔다', () => {
  const given = { title: '코인베이스 해킹', short: '버그 악용 해킹. 유출 자금 전액 회수.', body: ['버그를 수정했어요. 유출 자금을 회수하고 있어요.', '투자에 유의해야 해요. 휘발유값이 내렸어요.'] };
  const items = summaryItems(given);
  assert.deepEqual(items.map((i) => i.key), ['제목', '요약 1', '요약 2', '본문 1-1', '본문 1-2', '본문 2-1', '본문 2-2']);
  const open = [
    { key: '요약 2', text: items[2]!.text, why: '없음', says: 'none' as const },
    { key: '본문 1-2', text: items[4]!.text, why: '회수 중 아님', says: 'part' as const, fix: '유출 자금을 회수하기 위한 조치를 하고 있어요.' },
    { key: '본문 2-1', text: items[5]!.text, why: '없음', says: 'none' as const },
    { key: '본문 2-2', text: items[6]!.text, why: '옮긴 구절이 자료에 없음' },
  ];
  const out = groundSummary(given, { total: 7, confirmed: 3, open });
  assert.equal(out.summary.short, '버그 악용 해킹.');
  assert.deepEqual(out.summary.body, ['버그를 수정했어요. 유출 자금을 회수하기 위한 조치를 하고 있어요.', '휘발유값이 내렸어요.']);
  assert.deepEqual(out.trust.open.map((o) => o.action), ['dropped', 'fixed', 'dropped', 'kept']);
});

test('소식 요약: 제목은 빼지 않고, 말투가 바뀐 고침은 받지 않고, 본문을 비우지 않는다', () => {
  const given = { title: '코인베이스 해킹', short: '버그 악용 해킹.', body: ['버그를 수정했어요. 전액 회수했어요.'] };
  const open = [
    { key: '제목', text: given.title, why: 'ㄱ', says: 'part' as const },
    { key: '요약 1', text: given.short, why: 'ㄴ', says: 'none' as const },
    { key: '본문 1-2', text: '전액 회수했어요.', why: 'ㄷ', says: 'part' as const, fix: '회수 조치를 진행하고 있다.' },
  ];
  const out = groundSummary(given, { total: 4, confirmed: 1, open });
  assert.deepEqual(out.summary, given);
  assert.deepEqual(out.trust.open.map((o) => o.action), ['kept', 'kept', 'kept']);
});

test('원고와 견줄 자료에는 AI가 쓴 이슈 줄과 쓰지 않는 말을 넣지 않는다', () => {
  const g = scriptGround({ dateLabel: '12월 27일 일요일', slotLabel: '오후', headline: '큰 제목 글', issues: [{ title: '이슈 제목', claim: '핵심 글', fact: '사실 글', reasons: ['근거 글'], watch: [{ text: '의사록 공개', date: '2026-12-31' }, { text: '날짜 없는 것' }] }], avoid: ['틀린 까닭'], week: '코스피 +1.86%', items: [{ title: '소식 제목', short: '짧은 글', body: ['본문 글'] }] });
  for (const no of ['큰 제목 글', '이슈 제목', '핵심 글', '사실 글', '근거 글', '틀린 까닭', '날짜 없는 것']) assert.ok(!g.includes(no), no);
  for (const yes of ['코스피 +1.86%', '소식 제목: 짧은 글 본문 글', '2026-12-31 의사록 공개']) assert.ok(g.includes(yes), yes);
});

test('의심된 문장만 한 번 더 확인한다: 근거를 찾으면 확인된 것으로, 고침도 근거가 있는 것만', async () => {
  const items = [
    { key: '1-1', text: '코인베이스는 버그를 수정했습니다.' },
    { key: '1-2', text: '회사는 유출 자금을 회수하고 있습니다.' },
    { key: '1-3', text: '휘발유값은 정부 지원에 힘입어 내렸습니다.' },
  ];
  const seen: string[] = [];
  const first = { checks: [
    check('1-1', 'part', ['문제가 된 버그는 이미 수정했으며'], { gap: '괜한 의심' }),
    check('1-2', 'part', ['유출 자금을 회수하기 위한 조치를 진행하고 있다'], { gap: '조치 중', fix: '회사는 유출 자금 회수 조치를 진행하고 있습니다.' }),
    check('1-3', 'part', ['전주보다 22.7원 내렸다'], { gap: '까닭 없음', fix: '휘발유값은 세금 인하에 힘입어 내렸습니다.' }),
  ] };
  const second = { checks: [
    check('1-1가', 'same', ['문제가 된 버그는 이미 수정했으며']),
    check('1-2가', 'part', ['유출 자금을 회수하기 위한 조치를 진행하고 있다']),
    check('1-2나', 'same', ['유출 자금을 회수하기 위한 조치를 진행하고 있다']),
    check('1-3가', 'none', []),
    check('1-3나', 'part', ['전주보다 22.7원 내렸다']),
  ] };
  const t = await runTrust(items, SOURCE, '', async (user) => (seen.push(user), seen.length === 1 ? first : second));
  assert.equal(t.confirmed, 1);
  assert.deepEqual(t.open.map((o) => [o.key, o.fix]), [['1-2', '회사는 유출 자금 회수 조치를 진행하고 있습니다.'], ['1-3', undefined]]);
  assert.match(seen[1]!, /1-2가 \(앞 문장: 코인베이스는 버그를 수정했습니다\.\) 회사는 유출 자금을 회수하고 있습니다\./);
  // 두 번째를 못 하면 점수만 남기고 글은 건드리지 않는다(says가 없으면 아무 데서도 고치지 않는다)
  let n = 0;
  const half = await runTrust(items, SOURCE, '', async () => { if (n++) throw new Error('시간 초과'); return first; });
  assert.equal(half.total, 3);
  assert.ok(half.open.length && half.open.every((o) => !o.says && !o.fix));
  // 첫 번째도 못 하면 못 잰 것
  assert.equal((await runTrust(items, SOURCE, '', () => Promise.reject(new Error('키 없음')))).error, '키 없음');
});

test('마감 지수는 적는 꼴이 달라도 같은 숫자다(2026-12-28 다우·나스닥 마감 값이 헛걸렸다)', () => {
  const src = '다우존스30 산업평균지수는 전 거래일보다 432.69포인트(0.86%) 오른 50,539.15에 마감했다. 나스닥 지수는 158.19포인트(0.63%) 상승한 25,187.15에 거래를 마쳤다. 일제히 상승 마감했다.';
  const one = (text: string, quote: string) => trustOf([{ key: '1', text }], { checks: [check('1', 'same', [quote])] }, src).open;
  assert.deepEqual(one('다우지수는 0.86% 오른 5만 539.15로 마감했어요.', '오른 50,539.15에 마감했다'), []);
  assert.deepEqual(one('나스닥은 0.63% 상승한 2만 5,187.15로 거래를 마쳤어요.', '상승한 25,187.15에 거래를 마쳤다'), []);
  assert.deepEqual(one('뉴욕증시 3대 지수가 모두 상승 마감했어요.', '일제히 상승 마감했다'), []);
  assert.equal(one('다우지수는 5만 1,539.15로 마감했어요.', '오른 50,539.15에 마감했다').length, 1, '틀린 숫자는 그대로 잡는다');
});
