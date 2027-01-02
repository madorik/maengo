import assert from 'node:assert/strict';
import test from 'node:test';
import { leadNight, nightNews, overnightResults, tellsResult } from '../result-news';

test('출근길이 전할 밤사이 결과: 전날 17:10 뒤에 나온 것만', () => {
  const o = {
    events: [{ title: '미국 소매판매' }, { title: '일본은행' }],
    results: { '0': { at: '2026-12-16T14:30:00Z', sources: [{ url: 'u1' }] }, '1': { at: '2026-12-16T03:30:00Z', sources: [] } },
    resultWatch: { '0': { keywords: ['소매판매'], extra: ['美 소매판매'], seen: [], checkedAt: '' } },
  } as never;
  const list = overnightResults([o], '2026-12-17', new Date('2026-12-16T22:10:00Z'));
  assert.deepEqual(list, [{ title: '미국 소매판매', urls: ['u1'], keywords: ['소매판매', '美 소매판매'] }]);
  assert.equal(tellsResult(list[0]!, '미국 11월 소매판매 보합 기록', 8), true);
  assert.equal(tellsResult(list[0]!, '미국 11월 소매판매 보합 기록', 30), false);
  assert.equal(tellsResult(list[0]!, '삼성전자 신제품 공개', 3), false);
  assert.equal(tellsResult(list[0]!, '뉴욕증시 마감, 소매판매 안도에 3대 지수 상승', 3), false); // 줄기 첫 자리(뉴욕 마감)를 빼지 않게
});

const week = (title: string, r: object, key?: true) => [{ events: [{ title, ...(key ? { key } : {}) }], results: { '0': { v: 1, sources: [], model: 'm', meaning: '', scenario: null, ...r } } }] as never;
const minutes = week('미국 FOMC 의사록, 더 올리자는 말 많으면 반도체 부담', { at: '2026-12-30T19:25:00Z', headline: 'FOMC 의사록, 거의 전원이 추가 인상 지지…0.5%p 인상 언급', pushed: { at: '2026-12-30T19:25:15Z', count: 0 } });
const TITLE = 'FOMC 의사록, 거의 전원이 추가 인상 지지';
const dow = { title: '다우 5만선 아래 마감, 사흘째 하락', body: '다우 0.98% 하락 마감, 5만선 하회' };
const flows = [
  { title: '다우 5만선 이탈 마감', fact: '다우 0.98% 하락 마감, 5만선 하회' },
  { title: '연준 추가 인상 공감대', fact: '12월 FOMC 의사록에 거의 모든 참석자가 추가 인상이 적절할 수 있다고 판단' },
];

test('아침 알림 제목(2027-01-02): 밤사이 큰 일정 결과가 제목, 원래 제목은 본문으로. 그 결과를 다룬 이슈를 연다', () => {
  const news = nightNews(minutes, '2026-12-31');
  assert.deepEqual(news, [{ name: '미국 FOMC 의사록', title: TITLE, pushed: false }]);
  // 새벽이라 종에만 남은 결과는 Premium에게도(아무도 푸시로 받지 못했다)
  for (const premium of [false, true]) assert.deepEqual(leadNight(dow, news, { premium, flows }), { title: TITLE, body: '다우 5만선 아래 마감, 사흘째 하락', issue: 1 });
  assert.equal(leadNight(dow, news, { premium: false, flows: flows.slice(0, 1) })!.issue, null);
  assert.equal(leadNight(dow, [], { premium: false }), null);
});

test('아침 알림 제목: 원래 제목이 큰 시장 사건이거나 이미 그 결과 이야기면 그대로', () => {
  const news = nightNews(minutes, '2026-12-31');
  for (const title of ['나스닥 4.14% 급등', '나스닥 2.3% 하락 마감', '뉴욕증시 나흘째 하락, 유가 7% 급등', '연준 추가 인상 공감대에 뉴욕증시 하락']) assert.equal(leadNight({ title, body: '' }, news, { premium: false }), null, title);
});

test('아침 알림 제목: 밤 10:30 지표는 푸시로 받은 Premium에겐 되풀이하지 않는다', () => {
  const cpi = week('미국 소비자물가, 2.7%로 낮아진 물가 흐름 확인', { at: '2026-12-10T13:45:00Z', headline: '미국 11월 소비자물가 2.9% 상승, 예상보다 높게', short: '2.9% 상승, 예상보다 높게', pushed: { at: '2026-12-10T13:45:10Z', count: 4 } });
  const news = nightNews(cpi, '2026-12-11');
  assert.equal(leadNight({ title: '나스닥 1.2% 상승 마감', body: '' }, news, { premium: true }), null);
  assert.deepEqual(leadNight({ title: '나스닥 1.2% 상승 마감', body: '' }, news, { premium: false }), { title: '미국 소비자물가 2.9% 상승, 예상보다 높게', body: '나스닥 1.2% 상승 마감', issue: null });
});

test('아침 알림 제목으로 올리지 않는 결과: 예상대로인 작은 지표, 아직 Premium에게 안 간 것, 밤사이 것이 아닌 것, 제목에 결과를 못 담은 것, 못 고친 것', () => {
  const at = '2026-12-16T13:45:00Z';
  const pushed = { at, count: 4 };
  const ppi = (r: object) => nightNews(week('미국 생산자물가, 연준 추가 인상에 긴장', { at, pushed, ...r }), '2026-12-17').map((n) => n.title);
  assert.deepEqual(ppi({ headline: '미국 11월 생산자물가 0.1% 하락, 예상대로' }), []);
  assert.deepEqual(ppi({ headline: '미국 11월 생산자물가 0.6% 상승, 예상보다 높게' }), ['미국 11월 생산자물가 0.6% 상승, 예상보다 높게']);
  const cpi = (r: object) => nightNews(week('미국 소비자물가, 물가 흐름', { at, pushed, headline: '미국 11월 소비자물가 2.7% 상승, 예상대로', ...r }), '2026-12-17').length;
  assert.equal(cpi({}), 1);
  // 06:40에 나와 07:30에 보낼 결과: 아직 안 보냈거나, 늦게 고른 알림(8시)이라 그사이 보낸 것도
  assert.equal(cpi({ at: '2026-12-16T21:40:00Z', pushed: undefined, deferred: true }), 0);
  assert.equal(cpi({ at: '2026-12-16T21:40:00Z', pushed: { at: '2026-12-16T22:30:00Z', count: 4 } }), 0);
  assert.equal(cpi({ at: '2026-12-16T05:00:00Z' }), 0);
  assert.equal(cpi({ headline: '미국 11월 소비자물가가 2.7% 올랐어요' }), 0);
  assert.equal(cpi({ review: { at, ms: 1, notes: [{ key: 'headline', kind: 'fact', problem: 'x', before: 'y', action: 'kept' }] } }), 0);
});

test('아침 알림 제목: 둘이면 예상과 다른 것, 그다음 큰 일정', () => {
  const o = {
    events: [{ title: '미국 FOMC, 금리 결정' }, { title: '미국 소매판매, 소비' }],
    results: {
      '0': { at: '2026-12-16T19:10:00Z', headline: '연준 기준금리 0.25%p 인상, 예상대로', push: '연준 금리 0.25%p 인상, 예상대로', pushed: { at: '2026-12-16T19:10:00Z', count: 0 } },
      '1': { at: '2026-12-16T13:45:00Z', headline: '미국 11월 소매판매 0.9% 감소, 예상과 달리', push: '미국 소매판매 0.9% 감소, 예상과 달리', pushed: { at: '2026-12-16T13:45:00Z', count: 4 } },
    },
  } as never;
  const news = nightNews([o], '2026-12-17');
  assert.deepEqual(news.map((n) => n.title), ['미국 소매판매 0.9% 감소, 예상과 달리', '연준 금리 0.25%p 인상, 예상대로']);
  // Premium은 이미 받은 소매판매를 건너뛰고 새벽에 나온 FOMC를
  assert.equal(leadNight({ title: '나스닥 0.5% 하락', body: '' }, news, { premium: true })!.title, '연준 금리 0.25%p 인상, 예상대로');
});

test('아침 알림 제목(2027-01-02 검토): 푸시가 안 가는 주말·공휴일에 나온 결과는 다음 거래일 아침이 전한다', () => {
  // 1-1(금, 공휴일) 오전 9시에 나온 12월 수출은 아무에게도 알림으로 가지 않았다 → 1-4(월) 아침
  const exports = week('한국 12월 수출, 반도체가 이끈 기록', { at: '2027-01-01T00:20:00Z', headline: '한국 12월 수출 전년 대비 103.5% 증가', pushed: { at: '2027-01-01T00:20:10Z', count: 0 } });
  assert.deepEqual(nightNews(exports, '2027-01-04').map((n) => n.title), ['한국 12월 수출 전년 대비 103.5% 증가']);
  assert.deepEqual(nightNews(exports, '2027-01-05'), []);
  // 금요일 밤 10:30 미국 고용 → 월요일 아침
  const jobs = week('미국 12월 고용보고서, 일자리', { at: '2027-01-08T13:45:00Z', headline: '미국 12월 비농업 일자리 6천 명 감소, 예상과 달리', push: '미국 일자리 6천 명 감소, 예상과 달리', pushed: { at: '2027-01-08T13:45:10Z', count: 3 } });
  assert.equal(nightNews(jobs, '2027-01-11').length, 1);
  // 금요일 17:10 전에 나온 것은 그날 퇴근길이 이미 전했다
  const early = week('한국 11월 산업활동, 생산', { at: '2027-01-08T00:00:00Z', headline: '한국 11월 산업활동 0.6% 증가, 예상과 달리', pushed: { at: '2027-01-08T00:00:10Z', count: 3 } });
  assert.deepEqual(nightNews(early, '2027-01-11'), []);
});

test('알림 제목이 되는 결과는 브리핑 소식에도 들어간다: 월요일 아침은 쉬는 사이 나온 큰 결과까지 본다(2027-01-02)', () => {
  const r = (at: string, headline: string) => ({ v: 1, at, headline, sources: [{ url: headline }], model: 'm', meaning: '', scenario: null, pushed: { at, count: 0 } });
  const o = {
    events: [{ title: '12월 수출' }, { title: '미국 12월 고용' }, { title: '미국 건설지출' }, { title: '중국 서비스업 지표' }],
    results: {
      '0': r('2027-01-01T01:00:00Z', '12월 수출 8.9% 증가'),
      '1': r('2027-01-02T13:35:00Z', '미국 12월 고용 21만 명 증가, 예상보다 많음'),
      '2': r('2027-01-02T15:05:00Z', '건설지출 0.1% 증가'),
      '3': r('2027-01-03T12:00:00Z', '서비스업 지표 50.2'),
    },
  } as never;
  const now = new Date('2027-01-03T22:00:00Z');
  const titles = overnightResults([o], '2027-01-04', now).map((x) => x.title);
  const lead = nightNews([o], '2027-01-04')[0]!;
  assert.match(lead.name, /고용/);
  // 쉬는 사이 나온 작은 지표(건설지출)는 뺀다
  assert.deepEqual(titles, ['미국 12월 고용', '12월 수출']);
  // 평일 아침은 지난밤 것만
  assert.deepEqual(overnightResults([o], '2027-01-05', new Date('2027-01-04T22:00:00Z')), []);
});
