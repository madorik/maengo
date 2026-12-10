import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayClose, eventDays, firstDay, nextWeekNumbers, roundLine, shortTitle, sinceCell, slashDate, splitTitle, tinyTitle, weekDays, weekRows, headCandidates, pickReportHead } from '../report-view';

const events = [
  { k: 0, date: '2026-11-30', title: '증안펀드 논의', teaser: '금융권 논의가 열려요. 둘째 문장.', watch: undefined },
  { k: 1, date: '2026-12-02', title: '예산안 처리 시한', teaser: '시한이에요.' },
  { k: 2, date: '2026-12-04', title: '미국 11월 고용보고서', teaser: '오늘 밤이에요.', watch: { label: '예상', value: '8만 5천 명' } },
  { k: 3, date: '2026-12-03', title: '지난 일정', teaser: '결과를 기다려요.' },
  { k: 4, date: '2026-12-08', title: '다음 일정', teaser: '다음이에요.' },
];
const results: Record<number, { headline: string }> = { 0: { headline: '약정 납입을 시작했어요' }, 1: { headline: '2일 밤 통과했어요' } };

test('한 주 달력: 결과 나온 날은 체크, 일정 있는 날은 점, 오늘 표시', () => {
  const days = weekDays('2026-11-30', '2026-12-04', events, (k) => !!results[k]);
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((d) => d.mark), ['done', 'none', 'done', 'event', 'event', 'none', 'none']);
  assert.equal(days[4]?.today, true);
  assert.equal(days[0]?.name, '월');
  assert.equal(days[0]?.past, true);
});

test('이번 주 일정 줄: 날짜 차례, 결과 → 볼 숫자 → 맛보기 첫 문장', () => {
  const rows = weekRows(events, '2026-12-04', (k) => results[k]);
  assert.deepEqual(rows.map((r) => [r.title, r.status]), [
    ['증안펀드 논의', '결과'],
    ['예산안 처리 시한', '결과'],
    ['지난 일정', '결과 대기'],
    ['미국 11월 고용보고서', '오늘'],
    ['다음 일정', 'D-4'],
  ]);
  assert.equal(rows[0]?.sub, '약정 납입을 시작했어요');
  // 볼 숫자는 이름과 값을 나눠 준다(화면이 값만 굵게·증감 색으로)
  assert.equal(rows[3]?.sub, '예상');
  assert.equal(rows[3]?.value, '8만 5천 명');
  assert.equal(rows[0]?.value, undefined);
  assert.equal(rows[4]?.sub, '다음이에요.');
});

test('지난주 마감 → 지금', () => {
  const kospi = {
    key: 'kospi' as const,
    points: [
      { date: '2026-11-04', value: 5683.8 },
      { date: '2026-11-27', value: 4915.68 },
      { date: '2026-11-30', value: 5221.17 },
      { date: '2026-12-03', value: 5518.27 },
    ],
  };
  const c = sinceCell(kospi, '2026-11-30');
  assert.equal(c?.value, '5,518.27');
  assert.equal(c?.move, '▲12.3%');
  assert.equal(c?.note, '4,915.68에서');
  assert.deepEqual(c?.spark, [4915.68, 5221.17, 5518.27]);
  const base = { key: 'base' as const, points: [{ date: '2026-11-27', value: 3.25 }, { date: '2026-12-03', value: 3.25 }] };
  assert.equal(sinceCell(base, '2026-11-30')?.note, '지난주와 같아요');
  // 그 주 값이 아직 없으면 칸을 만들지 않는다
  assert.equal(sinceCell({ key: 'kospi', points: [{ date: '2026-11-27', value: 1 }] }, '2026-11-30'), null);
});

test('천 단위 선은 하나를 지날 때만', () => {
  assert.equal(roundLine([4915.68, 5221.17, 5518.27]), 5000);
  assert.equal(roundLine([4100, 4300]), null);
  assert.equal(roundLine([3900, 5100]), null);
});

test('다음 주에 나올 숫자: FOMC는 한국 다음 날 새벽, 미국 지표는 밤 10:30', () => {
  const list = nextWeekNumbers('2026-11-30', [
    { id: 10, date: '2026-12-10' },
    { id: 999, date: '2026-12-10' },
    { id: 50, date: '2026-12-04' },
  ]);
  assert.deepEqual(list, [
    { date: '2026-12-10', time: '새벽 4시', label: 'FOMC 금리 결정' },
    { date: '2026-12-10', time: '밤 10:30', label: '미국 소비자물가(CPI)' },
  ]);
});

test('화면 날짜는 12/9, 달을 늘 쓴다', () => {
  assert.equal(slashDate('2026-12-09'), '12/9');
  assert.equal(slashDate('2026-01-05'), '1/5');
});

test('제목을 이름과 관점으로: 첫 쉼표+띄어쓰기에서만', () => {
  assert.deepEqual(splitTitle('엔비디아 보고서, 내부통제 결함 여파 가늠'), { name: '엔비디아 보고서', angle: '내부통제 결함 여파 가늠' });
  // 숫자 안 쉼표는 나누지 않고 그 뒤 쉼표에서
  assert.deepEqual(splitTitle('코스피 5,000선, 외국인 매도 이어질까'), { name: '코스피 5,000선', angle: '외국인 매도 이어질까' });
  assert.deepEqual(splitTitle('금요일 고용 숫자에 걸린 대출 금리'), { name: '금요일 고용 숫자에 걸린 대출 금리', angle: '' });
  // 이름이 너무 길면(쉼표가 뒤쪽) 나누지 않는다
  assert.equal(splitTitle('아주 길게 이어지는 일정 이름이 스무 자를 넘는 경우, 관점').angle, '');
});

test('날짜 페이지: 일정 있는 날만 날짜 차례, 같은 날은 일정 차례', () => {
  const days = eventDays([...events, { k: 5, date: '2026-12-04', title: '같은 날 둘째', teaser: '' }]);
  assert.deepEqual(days, [
    { date: '2026-11-30', ks: [0] },
    { date: '2026-12-02', ks: [1] },
    { date: '2026-12-03', ks: [3] },
    { date: '2026-12-04', ks: [2, 5] },
    { date: '2026-12-08', ks: [4] },
  ]);
  // 처음 펼칠 날: 고른 일정의 날 → 아직 지나지 않은 첫 날 → 마지막 날
  assert.equal(firstDay(days, '2026-12-04', 1), 1);
  assert.equal(firstDay(days, '2026-12-04'), 3);
  assert.equal(firstDay(days, '2026-12-05'), 4);
  assert.equal(firstDay(days, '2026-12-09'), 4);
  assert.equal(firstDay(days, '2026-12-09', 99), 4);
  assert.equal(firstDay([], '2026-12-09'), 0);
});

test('짧은 이름: 날짜 칸은 앞 이름, 줄기는 첫 낱말', () => {
  assert.equal(shortTitle('엔비디아 보고서, 내부통제 결함 여파 가늠'), '엔비디아 보고서');
  assert.equal(shortTitle('미국 FOMC, 최근 0.25%p 인상 뒤 선택'), 'FOMC');
  assert.equal(shortTitle('경상수지·GDP 발표, 사상 최대 수출과 성장 확인'), '경상수지');
  assert.equal(tinyTitle('엔비디아 보고서, 내부통제 결함 여파 가늠'), '엔비디아');
  assert.equal(tinyTitle('미국 11월 고용보고서'), '고용보고서');
});

test('이날 마감: 그날 값과 전 거래일 대비, 오늘 아직 없으면 장 중, 앞날·휴장은 뺀다', () => {
  const markets = [
    { key: 'kospi' as const, points: [{ date: '2026-12-04', value: 5241.55 }, { date: '2026-12-07', value: 5223.94 }, { date: '2026-12-08', value: 5328.41 }] },
    { key: 'usdkrw' as const, points: [{ date: '2026-12-07', value: 1317.3 }, { date: '2026-12-08', value: 1315.2 }, { date: '2026-12-10', value: 1320.0 }] },
  ];
  const mon = dayClose(markets, '2026-12-08', '2026-12-10');
  assert.deepEqual(mon.map((c) => ('pending' in c ? [c.name, 'pending'] : [c.name, c.value, c.dir])), [
    ['코스피', '5,328.41', 'up'],
    ['원·달러', '1,315.2원', 'down'],
  ]);
  const today = dayClose(markets, '2026-12-10', '2026-12-10');
  assert.deepEqual(today.map((c) => ('pending' in c ? [c.key, 'pending'] : [c.key, c.value])), [
    ['kospi', 'pending'],
    ['usdkrw', '1,320.0원'],
  ]);
  // 원·달러 12/9 값이 없어 전 거래일(12/8)과 견준다
  const fx = today.find((c) => c.key === 'usdkrw');
  assert.ok(fx && !('pending' in fx) && fx.dir === 'up');
  assert.deepEqual(dayClose(markets, '2026-12-09', '2026-12-10'), []);
  assert.deepEqual(dayClose(markets, '2026-12-11', '2026-12-10'), []);
});

test('맨 위 제목 사진: 그 일정과 같은 이야기이고 제목 낱말이 걸리는 소식만, 이번 주 소식 먼저', () => {
  const events = [{ title: '미국 FOMC, 인상 확률 95%…다시 번지는 긴축 공포' }, { title: '엔비디아 보고서, 주가 7.8% 끌어내린 회계 결함 쇼크' }];
  const headline = '연준 또 올렸다, 오늘 밤 물가가 다음 인상 가른다';
  const cands = [
    // 지난주 배경 기사: 금리 인상 낱말은 걸리지만 연준 일정이 아니다(12-10 미리 보기에서 대통령 사진이 깔렸다)
    { k: 0, id: 48635, title: '이재명 대통령, 금리 인상에 따른 민생 대책 주문' },
    { k: 0, id: 53432, title: '트럼프, 연준에 대폭 금리 인하 촉구', week: true, at: '2026-12-06T23:10:00Z' },
    { k: 0, id: 55228, title: '미 연준, 기준금리 결정 앞두고 추가 인상 전망 부상', week: true, at: '2026-12-09T08:10:00Z' },
    { k: 0, id: 55936, title: '미 연준, 기준금리 0.25%p 인상…내년 전망도 상향', week: true, at: '2026-12-09T22:10:00Z' },
    // 제목 낱말이 안 걸리는 다른 일정 소식
    { k: 1, id: 55183, title: '엔비디아 5거래일 연속 하락, 고점 대비 45.7%↓', week: true, at: '2026-12-09T08:10:00Z' },
  ];
  const ranked = headCandidates(headline, events, cands);
  assert.deepEqual(ranked.map((c) => c.id), [55936, 55228, 53432]);
  // 회사 일정은 이름 낱말로: 제목이 엔비디아를 말하면 엔비디아 소식
  assert.deepEqual(headCandidates('엔비디아 보고서 지연 쇼크, 반도체주 흔들', events, cands).map((c) => c.id), [55183]);
  const photo = (id: number) => [id, { url: `https://img/${id}.jpg`, source: '연합뉴스' }] as const;
  assert.deepEqual(pickReportHead(ranked, new Map([photo(48635), photo(55228), photo(55936)])), { k: 0, url: 'https://img/55936.jpg', source: '연합뉴스' });
  // 맞는 소식에 사진이 없으면 다른 사건 사진을 깔지 않는다
  assert.equal(pickReportHead(ranked, new Map([photo(48635), photo(55183)])), null);
  assert.deepEqual(headCandidates('', events, cands), []);
});
