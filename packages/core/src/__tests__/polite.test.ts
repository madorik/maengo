import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEEP_PATHS_SYSTEM, DEEP_SYSTEM } from '../deep';
import { marketDays } from '../market-days';
import { AHEAD_SYSTEM, OUTLOOK_SYSTEM, outlookStyleIssues } from '../outlook';
import { outlookTone } from '../outlook-review';
import { RESULT_SYSTEM, resultPushBody, type OutlookResult } from '../result';
import { SAID_RULE } from '../said';
import { briefEnd, plainEnd } from '../util/josa';
import { isPolite, politeEnd, politeMarked, politeText, politeThen, tiePercent } from '../util/polite';

// 2026-12-27 사용자 '일정 설명해주는 부분은 입니다 체로 바꾸는게 좋겠는데?'
test('합쇼체: 개조식·해요체·평어 끝을 바꾸고, 모르는 끝은 null', () => {
  const cases: [string, string][] = [
    ['반도체는 금리 부담에 먼저 눌릴 여지', '반도체는 금리 부담에 먼저 눌릴 여지가 있습니다'],
    ['하루 반등에 그칠 가능성.', '하루 반등에 그칠 가능성이 있습니다'],
    ['연말 배당을 받으려는 자금이 몰리는 날', '연말 배당을 받으려는 자금이 몰리는 날입니다'],
    ['전망이 서로 엇갈림', '전망이 서로 엇갈립니다'],
    ['방향은 가늠하기 어려움', '방향은 가늠하기 어렵습니다'],
    ['외국인 매도가 이어지는 흐름', '외국인 매도가 이어지는 흐름입니다'],
    ['투자심리가 위축되는 쪽에 무게', '투자심리가 위축되는 쪽에 무게가 실립니다'],
    ['추가 확인 필요', '추가 확인 필요합니다'],
    ['부담이 커질 수 있어요.', '부담이 커질 수 있습니다'],
    ['수출이 두 달째 늘었다', '수출이 두 달째 늘었습니다'],
    ['이미 합쇼체입니다.', '이미 합쇼체입니다'],
  ];
  for (const [from, to] of cases) assert.equal(politeEnd(from), to, from);
  assert.equal(politeEnd('추가 인상 우려 완화', 'now'), '추가 인상 우려가 완화됩니다');
  // 나온 값인지 예상인지 끝만 보고 모르면 두지 않는다
  assert.equal(politeEnd('3분기 성장률 연율 4.3% 증가', 'now'), null);
  assert.equal(politeEnd('3분기 성장률 연율 4.3% 증가'), null);
});

test('합쇼체: 한 문장이라도 못 바꾸면 글째 그대로(두 말투가 섞이지 않게)', () => {
  assert.equal(politeText('하루 반등에 그칠 가능성. 3분기 성장률 4.3% 증가.'), '하루 반등에 그칠 가능성. 3분기 성장률 4.3% 증가.');
  assert.equal(politeText('반도체에 되돌릴 여지. 하루 반등에 그칠 가능성'), '반도체에 되돌릴 여지가 있습니다. 하루 반등에 그칠 가능성이 있습니다.');
  assert.ok(isPolite('부담이 큽니다. 하루에 그칠 수 있습니다.'));
  assert.ok(!isPolite('부담이 큽니다. 하루에 그칠 가능성.'));
  assert.deepEqual(politeMarked('부담이 커질 수 있어요. 하루에 그쳐요.', '커질 수 있어요').mark, '커질 수 있습니다');
});

test("'결과에 따라'는 오른다·내린다로 끝맺지 않는다", () => {
  assert.equal(politeThen('반도체주가 먼저 오릅니다. 하루 반응에 그칠 수 있습니다.'), '반도체주가 먼저 오를 수 있습니다. 하루 반응에 그칠 수 있습니다.');
  assert.equal(politeThen('건설주가 약세입니다. 하루에 그칠 가능성'), '건설주가 약세를 보일 수 있습니다. 하루에 그칠 가능성이 있습니다.');
});

test('말투를 바꿔도 갈래의 방향 읽기는 같다(신호 검사가 헛짚지 않게)', () => {
  for (const s of ['물가 부담 확대로 금리 인하 기대가 약해질 여지', '금리 부담 완화로 반도체가 먼저 되돌릴 여지', '많이 오른 증권주부터 차익 매물이 나올 가능성', '수출 회복 기대가 커질 가능성', '추가 인상 우려 완화']) {
    assert.equal(outlookTone(politeThen(s)), outlookTone(s), s);
  }
});

test("합쇼체로 늘려 쓴 빈말도 다시 쓰게 한다('경기를 가를 발표입니다')", () => {
  const of = (teaser: string) => outlookStyleIssues({ headline: '', events: [{ date: '2026-12-31', title: '한국 소비자물가, 장바구니 부담', teaser, detail: '', tags: [], ids: [], source: 'calendar' }] }).join('\n');
  assert.match(of('석유류가 오르고 있습니다. 금리 향방을 가를 발표입니다.'), /어느 일정에나/);
  assert.match(of('석유류가 오르고 있습니다. 결과 확인이 필요합니다.'), /어느 일정에나/);
  assert.match(of('석유류가 다시 오름세'), /합니다/);
  assert.equal(of('석유류가 두 달째 올라 장바구니 물가를 끌어올리고 있습니다.'), '');
});

test('일정 설명 글은 모두 합쇼체로 쓰게 하고, 코드가 쓰는 증시 날짜 글도 합쇼체다', () => {
  for (const [name, p] of [['이번 주 일정', OUTLOOK_SYSTEM], ['딥리서치', DEEP_SYSTEM], ['딥리서치 갈래만', DEEP_PATHS_SYSTEM], ['관심사', AHEAD_SYSTEM], ['결과', RESULT_SYSTEM]] as const) assert.ok(p.includes(SAID_RULE), name);
  let n = 0;
  for (const start of ['2026-03-09', '2026-06-08', '2026-12-28', '2027-01-04', '2027-02-08', '2027-03-08']) {
    for (const d of marketDays(start)) for (const t of d.text) (n++, assert.ok(isPolite(t), `${d.title}: ${t}`));
  }
  assert.ok(n > 10, `${n}줄`);
  const note = readFileSync(new URL('../../../../apps/web/components/report/ahead/EventParts.tsx', import.meta.url), 'utf8');
  assert.match(note, /등락입니다\./);
});

test('% 뒤 조사가 다음 줄로 떨어지지 않게 붙인다', () => {
  assert.equal(tiePercent('전체 수출의 51.8%를 차지했습니다. 2.8% 아래입니다.'), '전체 수출의 51.8%\u2060를 차지했습니다. 2.8% 아래입니다.');
});

test('알림 본문은 합쇼체 설명을 그대로 옮기지 않고 평어로', () => {
  const r = (meaning: string) => resultPushBody({ headline: '미국 물가 0.3% 상승, 예상보다 높게', call: '예상보다 높게 나왔어요', meaning } as OutlookResult);
  for (const m of ['금리 인하 기대가 뒤로 밀릴 수 있습니다.', '금리를 더 올릴 부담이 줄어듭니다.', '추가 인상 부담이 큽니다.', '물가가 꺾였다는 신호입니다.', '연준의 판단이 어려워졌습니다.', '추가 확인이 필요합니다.']) {
    const b = r(m);
    assert.ok(b.length > 5 && !/(?:니다|요)[.]?$/.test(b), `${m} → ${b}`);
  }
  assert.equal(r('금리 인하 기대가 뒤로 밀릴 수 있습니다.'), '금리 인하 기대가 뒤로 밀릴 수 있다');
});

test('합쇼체 움직씨·그림씨를 평어와 개조식으로 되돌린다', () => {
  const plain: [string, string][] = [['부담이 큽니다', '부담이 크다'], ['방향이 다릅니다', '방향이 다르다'], ['값이 오릅니다', '값이 오른다'], ['확인이 필요합니다', '확인이 필요하다'], ['예산을 공급합니다', '예산을 공급한다'], ['표결을 통과합니다', '표결을 통과한다'], ['가늠하기 힘듭니다', '가늠하기 힘들다'], ['먼저 움직입니다', '먼저 움직인다'], ['기준이 아닙니다', '기준이 아니다']];
  for (const [from, to] of plain) assert.equal(plainEnd(from), to, from);
  const brief: [string, string][] = [['소비 부담이 줄어듭니다', '소비 부담 줄어듦'], ['먼저 움직입니다', '먼저 움직임'], ['변동 폭이 큽니다', '변동 폭이 큼'], ['값이 오릅니다', '값이 오름']];
  for (const [from, to] of brief) assert.equal(briefEnd(from), to, from);
  assert.equal(briefEnd('그 값은 저도 압니다'), null);
});
