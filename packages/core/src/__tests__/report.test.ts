import assert from 'node:assert/strict';
import { test } from 'node:test';
import { periodEnd, reportRange, reportTitle, weekStart } from '../report';

test('리포트 기간: 주는 월~일', () => {
  assert.equal(weekStart('2026-11-10'), '2026-11-09'); // 화 → 월
  assert.equal(weekStart('2026-11-09'), '2026-11-09'); // 월
  assert.equal(weekStart('2026-11-15'), '2026-11-09'); // 일 → 그 주 월
  assert.equal(periodEnd('week', '2026-11-09'), '2026-11-15');
});

test('리포트 이름: 그 주 월요일이 그 달 몇 번째 월요일인지', () => {
  assert.equal(reportTitle('week', '2026-11-02'), '11월 첫째 주');
  assert.equal(reportTitle('week', '2026-11-09'), '11월 둘째 주');
  assert.equal(reportTitle('week', '2026-11-30'), '11월 다섯째 주');
  assert.equal(reportTitle('week', '2025-12-29', '2026-01-02'), '2025년 12월 다섯째 주');
  assert.equal(reportRange('week', '2026-11-02'), '11.2 ~ 11.8');
});

// ---- Free 요약·요일별 차트(2026-11-19) ----
import { busiestDay, dayName, PEEK_CHARS, peekCut, reportPreview, weekDates, type ReportData } from '../report';

const data = (over: Partial<ReportData> = {}, digest: Partial<ReportData['digest']> = {}): ReportData => ({
  v: 1,
  counts: { received: 20, consumed: 9, listened: 4, bookmarked: 1 },
  prev: { received: 18, consumed: 7, listened: 2, bookmarked: 0 },
  groups: [{ id: 'stock', name: '주식', received: 12, consumed: 6, prevConsumed: 4 }],
  added: [],
  digest: {
    headline: '엔비디아 실적과 HBM 경쟁이 한 주를 이끌었어요',
    sections: [{ group: '주식', summary: '삼성전자와 SK하이닉스가 HBM 공급 경쟁 소식에 크게 오르내렸고 코스피도 출렁였어요.', ids: [1] }],
    keywords: [{ word: 'HBM4', ids: [1] }],
    personal: [],
    next: [],
    ...digest,
  },
  missed: [],
  items: { '1': { title: '삼성전자 HBM4 공급 확정', category: 'etc' } },
  ...over,
});

test('Free 요약: 총평·숫자와 첫 칸의 앞부분만, 나머지는 이름과 개수만 내려보낸다', () => {
  const text = `반도체 변동성이 커진 한 주였어요. 다음 주 미국 물가 발표와 삼성전자 실적 발표 일정을 확인해 보세요. ${'가'.repeat(60)} 비밀스러운 끝부분이에요.`;
  const full = data(
    { days: weekDates('2026-11-09').map((date) => ({ date, received: 3, consumed: 1 })), missed: [1] },
    { personal: [{ about: '국내 주식', title: '반도체가 흔든 한 주', text, ids: [1] }, { about: '대출', title: '이자 부담', text: '둘째 맞춤 체크의 본문이에요. 이것은 새면 안 돼요.', ids: [1] }], next: [{ text: '19일 미국 물가 발표', ids: [1] }] },
  );
  const p = reportPreview(full);
  assert.equal(p.headline, full.digest.headline);
  assert.deepEqual(p.counts, full.counts);
  assert.equal(p.peek?.label, '맞춤 체크');
  assert.equal(p.peek?.about, '국내 주식');
  assert.ok((p.peek?.text.length ?? 0) <= PEEK_CHARS);
  assert.ok((p.peek?.text.length ?? 0) >= 90); // 3줄 안팎은 보인다(2026-11-21 사용자: 한 줄만이 아니라 3~4줄)
  assert.ok(p.peek?.text.endsWith('…'));
  // 화면(Premium) 순서대로. 2026-11-26 개편으로 분야별 정리·많이 본 분야 차트는 화면에서 빠져 잠금 목록에도 없다
  assert.deepEqual(p.locked, [
    { label: '맞춤 체크', count: 2 },
    { label: '이번 주 챙겨 볼 일정', count: 1 },
    { label: '놓친 주요 소식', count: 1 },
    { label: '요일별로 본 흐름 차트', count: null },
    { label: '자주 나온 키워드', count: 1 },
  ]);
  // 내려보내는 값 어디에도 뒷부분·둘째 맞춤 체크·다음 주 지켜볼 것 본문·키워드 말은 없다
  const sent = JSON.stringify(p);
  for (const secret of ['비밀스러운 끝부분', '둘째 맞춤 체크', '19일 미국 물가', 'HBM4', '삼성전자 HBM4 공급 확정']) assert.ok(!sent.includes(secret), secret);
});

test('Free 요약: 맞춤 체크가 없으면 첫 분야 정리의 앞부분', () => {
  const p = reportPreview(data());
  assert.equal(p.peek?.label, '분야별로 보면');
  assert.equal(p.peek?.about, '주식');
  assert.ok((p.peek?.text.length ?? 0) <= PEEK_CHARS);
  // 이 칸이 생기기 전 리포트(days 없음)에는 차트 줄을 쓰지 않는다
  assert.ok(!p.locked.some((l) => l.label === '요일별로 본 흐름 차트'));
});

test('Free 요약: 첫 분야 정리가 두 문장이면 첫 문장을 제목으로, 둘째 문장을 앞부분만', () => {
  const summary = '삼성전자가 HBM4 공급을 따내며 반도체주가 일제히 올랐어요. 다음 주 엔비디아 실적 발표에서 물량 전망이 나오면 코스피 흐름이 한 번 더 갈릴 수 있어요.';
  const p = reportPreview(data({}, { sections: [{ group: '주식', summary, ids: [1] }] }));
  assert.equal(p.peek?.title, '삼성전자가 HBM4 공급을 따내며 반도체주가 일제히 올랐어요.');
  assert.equal(p.peek?.about, '주식');
  assert.ok(p.peek?.text.endsWith('…'));
  assert.ok(!JSON.stringify(p).includes('코스피 흐름이 한 번 더 갈릴'));
});

test('맛보기 자르기: 길면 PEEK_CHARS 안에서 낱말 끝으로, 짧아도 뒤 20%는 가린다', () => {
  const long = '삼성전자와 SK하이닉스가 AI 투자 위축 우려로 일주일 새 크게 떨어지며 코스피가 출렁였어요. 다음 주 미국 물가 발표가 이 분위기를 되돌릴지 가를 수 있어요.';
  const a = peekCut(long, PEEK_CHARS);
  assert.ok(a.length <= PEEK_CHARS && a.endsWith('…'));
  assert.ok(long.startsWith(a.slice(0, -1))); // 앞부분 그대로
  assert.ok(!/ …$/.test(a)); // 줄임표 앞에 빈칸·쉼표가 없다
  assert.ok(a.length >= 60); // 3줄 안팎은 보인다

  const short = '반도체주가 올랐어요. 다음 주 실적 발표를 확인해 보세요.';
  const b = peekCut(short, PEEK_CHARS);
  assert.ok(b.endsWith('…'));
  assert.ok(b.length - 1 <= Math.floor(short.length * 0.8)); // 끝까지 보여 주지 않는다
  assert.ok(short.startsWith(b.slice(0, -1)));

  // 낱말 경계가 없는 글도 max를 넘지 않는다
  assert.ok(peekCut('가'.repeat(300), PEEK_CHARS).length <= PEEK_CHARS);
});

test('요일별 차트: 요일 이름과 한 주 7일, 가장 많이 본 날', () => {
  assert.equal(dayName('2026-11-09'), '월');
  assert.equal(dayName('2026-11-15'), '일');
  assert.deepEqual(weekDates('2026-11-09'), ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
  const days = weekDates('2026-11-09').map((date, i) => ({ date, received: 4, consumed: [0, 2, 5, 5, 1, 0, 0][i]! }));
  assert.equal(busiestDay(days)?.date, '2026-11-11'); // 5개가 둘이면 앞선 날
  assert.equal(busiestDay(days.map((d) => ({ ...d, consumed: 0 }))), null);
});

// ---- 내 관심사에 준 영향·지난주 경제(2026-11-25) ----
import { REPORT_TONES, toneTotals } from '../report';

test('Free 요약: 쪽을 나눈 리포트는 칸 이름이 관심사별로 자세히, 쪽별 수와 시장 칸 이름', () => {
  const personal = [{ about: '국내 주식', title: '외국인이 팔았어요', text: '외국인 자금이 닷새 동안 빠져나가며 코스피가 내렸어요. 다음 주 실적 발표를 확인해 보세요.', ids: [1], tone: 'minus' as const, tally: { minus: [1, 2], plus: [3], watch: [] } }];
  const p = reportPreview(data({ markets: [{ key: 'kospi', name: '코스피', unit: '', points: [] }] }, { personal }));
  assert.equal(p.peek?.label, '관심사별로 자세히');
  assert.deepEqual(p.tones, { minus: 2, plus: 1, watch: 0 });
  assert.deepEqual(p.locked.slice(0, 2), [{ label: '관심사별로 자세히', count: 1 }, { label: '지난주 시장', count: 1 }]);
  assert.equal(reportPreview(data()).tones, null);
});

test('챙겨 볼 일정: 글에서 날짜를 읽는다(달이 없으면 다음 주부터, 날짜가 아닌 말은 읽지 않는다)', async () => {
  const { scheduleDate } = await import('../report');
  const start = '2026-11-16'; // 월요일, 다음 주는 11/23~
  assert.deepEqual(scheduleDate('26일 엔비디아 실적 발표', start), { date: '2026-11-26', month: 11, day: 26, weekday: '목' });
  assert.deepEqual(scheduleDate('12월 1일 11월 수출 발표', start), { date: '2026-12-01', month: 12, day: 1, weekday: '화' });
  // 달이 없고 '1일'이면 다음 달 1일(다음 주부터 첫 번째 1일)
  assert.equal(scheduleDate('1일 수출 발표', start)?.date, '2026-12-01');
  assert.equal(scheduleDate('27~28일 한국은행 금통위', start)?.date, '2026-11-27');
  // 날짜가 아닌 '3일 연속'은 건너뛰고 뒤의 날짜를 읽는다
  assert.equal(scheduleDate('3일 연속 매도, 26일 실적 발표', start)?.date, '2026-11-26');
  assert.equal(scheduleDate('3일 연속 매도 여부', start), null);
  assert.equal(scheduleDate('한국은행 기준금리 결정', start), null);
  assert.equal(scheduleDate('11월 수출 발표', start), null);
  // 없는 날은 읽지 않고, 해를 넘긴 달은 다음 해로
  assert.equal(scheduleDate('2월 30일 발표', start), null);
  assert.equal(scheduleDate('1월 8일 미국 고용 발표', '2026-12-28')?.date, '2027-01-08');
});

test('챙겨 볼 일정: 날짜 칸이 있으면 제목에서 맨 앞 날짜를 뗀다', async () => {
  const { scheduleTask } = await import('../report');
  assert.equal(scheduleTask('26일 엔비디아 실적 발표', true), '엔비디아 실적 발표');
  assert.equal(scheduleTask('12월 1일 수출 발표', true), '수출 발표');
  assert.equal(scheduleTask('27~28일 목요일 한국은행 금통위', true), '한국은행 금통위');
  // 날짜를 못 읽은 글·떼면 비는 글은 그대로
  assert.equal(scheduleTask('한국은행 기준금리 결정', false), '한국은행 기준금리 결정');
  assert.equal(scheduleTask('26일 엔비디아 실적 발표', false), '26일 엔비디아 실적 발표');
  assert.equal(scheduleTask('26일', true), '26일');
});

test('투자 권유 거르기: 시장 참여자의 매매를 전하는 사실은 통과, 권유는 그대로 걸린다', async () => {
  const { isAdvice } = await import('../report');
  assert.equal(isAdvice('외국인·기관 매도와 AI 투자 불안에 국내 증시가 크게 밀렸어요'), false);
  assert.equal(isAdvice('외국인·기관의 동반 매도와 경계감에 코스닥도 7.7% 내렸어요.'), false);
  assert.equal(isAdvice('개인은 2조 원 순매수했어요'), false);
  assert.equal(isAdvice('삼성전자 주식을 매수할 시점이에요'), true);
  assert.equal(isAdvice('반도체 비중을 줄여 보세요'), true);
  assert.equal(isAdvice('외국인 매도가 이어지니 팔아 보세요'), true);
});

