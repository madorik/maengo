import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { neutralRate, rateClash, rateNowLine, rateWays } from '../rate-way';

// 2026-12-27: 연준은 12-10에, 한국은행은 11월에 올렸는데 12-22부터 브리핑 다섯 개에 '금리 인하 기대·시점'이 나갔다. 운영에 실제로 나간 글로 시험한다
const NOW = { us: 'up', kr: 'up' } as const;
const FED_UP = '연준은 내년에 금리를 두 차례 더 올릴 것으로 전망된다.';

test('기준금리 방향 읽기: 은행·시장 금리와 가격 인상은 세지 않는다', () => {
  assert.deepEqual(rateWays('금리 인하 시점이 늦춰질 수 있음'), { up: false, down: true });
  assert.deepEqual(rateWays('연준이 금리를 두 차례 더 올릴 전망'), { up: true, down: false });
  assert.deepEqual(rateWays('금리 인상이냐 인하냐 갈림길'), { up: true, down: true });
  // 기사에서 가장 흔한 꼴
  for (const t of ['태국 중앙은행이 금리를 내렸다', '기준금리를 0.25%포인트 인하했다', '기준금리를 연 1.00%로 낮췄다']) assert.deepEqual(rateWays(t), { up: false, down: true }, t);
  for (const t of ['연준이 금리를 0.25%포인트 올렸다', '한은, 기준금리 3.25%로 높여']) assert.deepEqual(rateWays(t), { up: true, down: false }, t);
  for (const t of ['금리 부담을 낮추는 요인', '금리 인상 기대를 낮추', '금리가 올랐다']) assert.equal(rateWays(t).down, false, t);
  for (const t of ['변동금리 대출 이자가 내려갈 시점', '변동금리 대출 인하 시점 지연', '금리 상승에 이자 인하', '예금금리 인하', '대출금리 인상 우려', '국채금리 내려', '금리 부담에 가격 인상', '금리 동결']) assert.deepEqual(rateWays(t), { up: false, down: false }, t);
});

test('실제로 나간 반대 방향 글을 짚는다: 소식 → 공식 값 차례', () => {
  // 그 칸의 소식엔 방향이 없고 같이 준 소식에 있음(12-27 아침)
  assert.equal(rateClash('물가 부담이 이어지며 금리 인하 시점이 늦춰질 수 있음', { own: '근원 PCE 물가가 3.4% 올랐다.', all: FED_UP }), 'down');
  // 소식 어디에도 없으면 공식 값으로
  assert.equal(rateClash('금리 인하 기대 약화', { own: '미국 물가가 3.4% 올랐다.', now: NOW }), 'down');
  assert.equal(rateClash('금리 인하 기대 약화', { own: '미국 물가가 3.4% 올랐다.' }), null);
});

test('맞는 글·모르는 나라·갈림길·결정의 경우의 수는 건드리지 않는다', () => {
  assert.equal(rateClash('추가 금리 인상 가능성 확대', { own: FED_UP, now: NOW }), null);
  assert.equal(rateClash('시장은 내년 말 금리 인하도 예상', { own: '시장은 내년 말 금리 인하도 점친다.', now: NOW }), null);
  assert.equal(rateClash('유럽중앙은행 금리 인하 기대', { own: 'ECB가 회의를 연다.', now: NOW }), null);
  assert.equal(rateClash('금리 인상이냐 인하냐', { own: '한은이 회의를 연다.', now: NOW }), null);
  assert.equal(rateClash('금리 인하 결정이면', { own: '한은이 회의를 연다.', now: NOW }), null);
  // 두 중앙은행 방향이 갈리면 어느 쪽 이야기인지 아는 때만
  assert.equal(rateClash('금리 인하 기대', { own: '증시가 올랐다.', now: { us: 'up', kr: 'down' } }), null);
  assert.equal(rateClash('연준 금리 인하 기대', { own: '증시가 올랐다.', now: { us: 'up', kr: 'down' } }), 'down');
});

test('방향을 부정한 말·금리 인하 요구권은 그 방향으로 세지 않는다(12-27 검토: 맞는 제목이 지워짐)', () => {
  const src = { own: '연준은 추가 금리 인상을 시사했다. 두 차례 더 올리겠다고 했다.', now: NOW };
  for (const t of ["연준 '내년 금리 인하 없다' 못 박아", '연준 위원 금리 인하론에 선 긋기', '한은 총재, 금리 인하는 없다', '금리 인하 요구권 신청 확인']) assert.equal(rateClash(t, src), null, t);
  assert.deepEqual(rateWays('금리 인상은 없다'), { up: false, down: false });
  // 부정한 소식은 그 방향의 근거가 되지 않는다
  assert.equal(rateClash('금리 인하 기대 확대', { own: "연준 의장은 '금리 인하는 없다'고 했다.", now: NOW }), 'down');
  assert.equal(neutralRate('연준 금리 인하 기대 접은 월가', 'down'), '연준 금리 부담 이어진 월가');
  assert.equal(neutralRate('금리 인하 멀어진 월가, 나스닥 휘청', 'down'), '금리 부담 이어진 월가, 나스닥 휘청');
  assert.equal(neutralRate('금리 인하 기대 완전히 소멸', 'down'), '금리 부담 지속');
});

test("'금리 완화 기대'·'통화 완화'도 인하 쪽 말이다. '금리 부담 완화'는 아니다(12-24 출근길 원고)", () => {
  const src = { own: '미국 물가가 예상보다 높았다.', now: NOW };
  assert.equal(rateClash('물가 부담은 금리 완화 기대를 제약하는 흐름입니다.', src), 'down');
  assert.equal(rateClash('근원 물가도 예상을 웃돌아 통화 완화 기대 후퇴', src), 'down');
  for (const t of ['금리 부담 완화', '금리 우려 완화', '대출금리 완화', '금리 상승 압력 완화', '긴축 완화 신호는 없었다']) assert.equal(rateClash(t, src), null, t);
  assert.equal(neutralRate('물가 상승에 금리 완화 기대 후퇴', 'down'), '물가 상승에 금리 부담 지속');
});

test('방향 없는 말로: 뜻이 분명한 꼴만 바꾸고 모르는 꼴은 빈 글', () => {
  assert.equal(neutralRate('물가 부담이 이어지며 금리 인하 시점이 늦춰질 수 있음', 'down'), '물가 부담이 이어지며 금리 부담이 이어질 수 있음');
  assert.equal(neutralRate('금리 인하 기대 확대', 'down'), '금리 부담 완화');
  assert.equal(neutralRate('금리 인하 기대 약화', 'down'), '금리 부담 지속');
  assert.equal(neutralRate('물가 압력 지속, 금리 인하 기대 약화', 'down'), '물가 압력 지속, 금리 부담도 여전');
  assert.equal(neutralRate('금리 인하가 곧 시작된다는 신호', 'down'), '');
  // 바꾼 낱말에 조사를 맞추고, 모르는 꼬리면 비운다(12-27 검토: '금리 부담 지속로 증시 약세')
  assert.equal(neutralRate('금리 인하 기대 후퇴로 증시 약세', 'down'), '금리 부담 지속으로 증시 약세');
  assert.equal(neutralRate('금리 인하 기대 후퇴가 부담', 'down'), '금리 부담 지속이 부담');
  assert.equal(neutralRate('금리 인하 기대 약화는 악재', 'down'), '금리 부담 지속은 악재');
  assert.equal(neutralRate('금리 인하 기대 확대에 상승', 'down'), '금리 부담 완화에 상승');
  assert.equal(neutralRate('금리 인하 기대가 후퇴했다는 분석', 'down'), '');
  for (const t of ['금리 인하 시점이 늦춰질 수 있음', '금리 인하 기대 확대']) assert.deepEqual(rateWays(neutralRate(t, 'down')), { up: false, down: false });
});

test('시장 금리가 오르내린 말은 기준금리 방향이 아니다(2026-12-27 평일 연습에서 앵커 문장이 빠졌다)', () => {
  const none = { up: false, down: false };
  for (const t of [
    '국내 국고채 시장에서는 장기물 금리가 오르고 단기물은 내려, 만기별 흐름이 엇갈렸습니다.',
    '국고채 30년물 금리는 올랐고 3년물 금리는 내렸습니다.',
    '단기물 금리 내려',
    '미국 국채 금리가 내리면서 기술주가 올랐습니다.',
  ]) assert.deepEqual(rateWays(t), none, t);
  assert.equal(rateClash('장기물 금리가 오르고 단기물은 내려, 만기별 흐름이 엇갈렸습니다.', { own: '국고채 금리 혼조', now: NOW }), null);
  // 기준금리를 말한 것은 그대로 잡는다
  for (const t of ['연준이 금리를 내릴 전망', '기준금리가 내려가면 대출 이자가 줄어듦', '내년 금리를 두 차례 내릴 것']) assert.equal(rateWays(t).down, true, t);
});

test('쓰는 AI에게 주는 방향 줄: 모르면 비고, 이 줄이 자료에 섞여도 방향을 말한 소식으로 세지 않는다', () => {
  assert.equal(rateNowLine({}), '');
  assert.equal(rateNowLine(undefined), '');
  for (const now of [NOW, { us: 'down', kr: 'down' }, { us: 'up', kr: 'down' }] as const) assert.deepEqual(rateWays(rateNowLine(now)), { up: false, down: false });
  assert.match(rateNowLine(NOW), /미국 연준: 가장 최근에 바꾼 방향은 인상/);
  assert.match(rateNowLine({ kr: 'up' }), /한국은행/);
  assert.doesNotMatch(rateNowLine({ kr: 'up' }), /연준/);
});

test('지시문 예시에 금리 방향을 못 박지 않는다(예시를 AI가 그대로 되풀이했다)', () => {
  // 12-27: 브리핑 지시문의 예시 네 곳이 '금리 인하 기대 후퇴'·'인하 시점 지연'이었다. 예시는 '금리 부담'으로 쓴다
  const root = join(import.meta.dirname, '../../../..');
  const files = ['packages/core/src', 'packages/core/src/feed', 'apps/web/lib', 'apps/web/lib/server', 'pipeline/src'].flatMap((d) =>
    readdirSync(join(root, d)).filter((f) => /\.ts$/.test(f) && f !== 'rate-way.ts').map((f) => join(root, d, f)),
  );
  assert.ok(files.length > 100);
  const bad = files.flatMap((f) =>
    readFileSync(f, 'utf8').split('\n').flatMap((line, i) =>
      /금리 ?(?:인하|인상) ?(?:기대|시점)|이자 인하 시점/.test(line) && !/^\s*(?:\/\/|\*|\/\*)/.test(line) && !/쓰지 말고|반대\(예|반대인|짚은 곳|\/\/ .*금리/.test(line) ? [`${f.slice(root.length + 1)}:${i + 1}`] : [],
    ),
  );
  assert.deepEqual(bad, []);
});

test('올리지 않는다·내릴 이유가 없다는 말은 방향으로 세지 않는다(2026-12-27 검토)', () => {
  for (const t of ['한은, 기준금리 올리지 않고 동결', '연준, 기준금리 인하하지 않는다', '파월 "금리 인하할 이유 없다"', '연준 금리 인상 가능성은 낮다', '한은 총재 "금리 내릴 필요 없어"']) assert.deepEqual(rateWays(t), { up: false, down: false }, t);
  assert.deepEqual(rateWays('연준, 기준금리 올리고 추가 인상 시사'), { up: true, down: false });
  assert.deepEqual(rateWays('금리 인하 필요성 커져'), { up: false, down: true });
});

test("인상과 같이 말해도 '완화를 늦춘다'는 올리는 때에 맞지 않는 말이다(12-18 퇴근길 연습)", () => {
  const s = '영국은 금리를 동결했지만 추가 인상 가능성을 열어두어, 물가 압박이 통화정책 완화를 늦추는 흐름입니다.';
  assert.equal(rateClash(s, { own: '일본은행이 기준금리를 인상했다. 영국은 추가 인상 가능성을 열어 뒀다.' }), 'down');
  assert.equal(rateClash(s, { own: '영국은 금리 인하 시점을 늦췄다. 일본은행은 기준금리를 인상했다.' }), null);
  assert.equal(rateClash('금리 인상이냐 인하냐 갈림길', { own: '기준금리를 인상했다' }), null);
});
