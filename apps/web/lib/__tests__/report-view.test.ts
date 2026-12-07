import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextWeekNumbers, roundLine, sinceCell, slashDate, splitTitle, weekDays, weekRows } from '../report-view';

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
