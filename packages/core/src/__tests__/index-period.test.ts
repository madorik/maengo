import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropWrongPeriods, fixPeriodPair, fixPeriods, fixSummaryPeriods, indexPeriod, periodLine, periodRules, periodsFromNotes, todayClose, type PeriodClose } from '../index-period';

// 2026-12-11~24 실제 종가(네이버 증권)
const DAYS = ['2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
const closes = (v: number[]): PeriodClose[] => DAYS.map((day, i) => ({ day, close: v[i]! }));
const SP = closes([7065.8, 6984.58, 6893.46, 6974.08, 7196.6, 7301.33, 7349.16, 7318.07, 7378.44, 7430.93]);
const KOSPI = closes([5064.4, 5131.24, 5010.04, 5039.69, 5153.66, 5150.48, 5290.34, 5173.41, 5223.44, 5246.43]);
const KOSDAQ = closes([707.8, 720, 715, 722, 741, 746.92, 750, 738, 735, 737.23]);
const periods = (date = '2026-12-26') => [indexPeriod('S&P500', SP, date)!, indexPeriod('코스피', KOSPI, date)!, indexPeriod('코스닥', KOSDAQ, date)!];

test('한 주 등락은 앞 주 마지막 종가부터 센다', () => {
  const [sp, kospi] = periods();
  assert.equal(sp!.week!.pct.toFixed(2), '1.78');
  assert.equal(sp!.week!.from.day, '2026-12-18');
  assert.equal(sp!.prevWeek!.pct.toFixed(1), '3.3');
  assert.equal(kospi!.week!.pct.toFixed(2), '1.86');
  assert.equal(kospi!.day!.toFixed(2), '0.44');
  assert.match(periodLine(periods())!, /S&P500 \+1\.78%\(약 1\.8%, 12\/18~12\/24\)/);
  assert.match(periodRules(periods()), /'한 주 등락'·'이번 주 들어 등락' 줄의 값만/);
});

test('기록이 낡았거나 앞 주가 없으면 말하지 않는다', () => {
  assert.equal(indexPeriod('코스피', KOSPI, '2027-01-20'), null);
  assert.equal(indexPeriod('코스피', KOSPI.slice(-2), '2026-12-26'), null);
  assert.equal(periodLine([]), null);
  assert.equal(periodRules([]), '');
  assert.deepEqual(fixPeriods('S&P 500 한 주 7% 반등', []), { text: 'S&P 500 한 주 7% 반등', notes: [], bad: false });
});

test('12-26 퇴근길: 틀린 한 주 등락을 종가 값으로 고친다', () => {
  const fix = (t: string) => fixPeriods(t, periods());
  assert.equal(fix('S&P 500 한 주 7% 반등, 사상 최고치엔 아직 5% 넘게 밑돌아').text, 'S&P 500 한 주 1.8% 반등, 사상 최고치엔 아직 5% 넘게 밑돌아');
  assert.equal(fix('S&P 500 지난주 상승률 +7%').text, 'S&P 500 지난주 상승률 +1.8%');
  assert.equal(fix('12월 26일 토요일 오후 경제 브리핑입니다. S&P 500이 기술주 반등에 힘입어 지난주 7% 상승했습니다.').text, '12월 26일 토요일 오후 경제 브리핑입니다. S&P 500이 기술주 반등에 힘입어 지난주 1.8% 상승했습니다.');
  assert.equal(fix('S&P 500 한 주 7% 넘게 올라').text, 'S&P 500 한 주 1.8% 올라');
});

test('방향이 반대면 숫자를 바꾸지 않고 버리게 하고, 작은 등락이면 센 말도 낮춘다', () => {
  assert.equal(fixPeriods('S&P 500 한 주 7% 하락', periods()).bad, true);
  assert.equal(fixPeriods('S&P 500 한 주 7% 하락', periods()).text, 'S&P 500 한 주 7% 하락');
  assert.equal(fixPeriods('S&P 500 한 주 7% 급등', periods()).text, 'S&P 500 한 주 1.8% 상승');
  assert.equal(fixPeriods('S&P 500 한 주 7% 급등', periods()).bad, false);
});

test('이름표와 값이 나뉜 칸도 견준다', () => {
  assert.deepEqual(fixPeriodPair({ label: 'S&P 500 지난주 상승률', value: '+7%', note: '12월 26일' }, periods()).pair, { label: 'S&P 500 지난주 상승률', value: '+1.8%', note: '12월 26일' });
  assert.deepEqual(fixPeriodPair({ label: '코스피', value: '+1.86%' }, periods()).pair, { label: '코스피 한 주', value: '+1.86%' });
  assert.equal(fixPeriodPair({ label: 'S&P 500 한 주 등락', value: '-7%' }, periods()).pair, null);
  const same = { label: '코스피 등락률', value: '+0.44%' };
  assert.equal(fixPeriodPair(same, periods()).pair, same);
});

test('증시 표의 종가 줄로도 센다', () => {
  const rows = KOSPI.map((c) => ({ day: c.day, key: 'kospi', value: String(c.close) }));
  assert.deepEqual(periodsFromNotes(rows, '2026-12-27').map((p) => [p.name, p.week!.pct.toFixed(2)]), [['코스피', '1.86']]);
  assert.deepEqual(periodsFromNotes([], '2026-12-27'), []);
});

test('12-27 오전 종: 한 주 등락인데 기간 말이 없으면 붙인다', () => {
  const p = periods('2026-12-27');
  assert.equal(fixPeriods('코스피 1.86% 상승에도 반도체 지수 하락', p).text, '코스피 한 주 1.86% 상승에도 반도체 지수 하락');
  assert.equal(fixPeriods('코스피 +1.86%', p).text, '코스피 한 주 +1.86%');
  // 하루 등락이면 그대로, 이미 '한 주'가 있으면 이어지는 말이라 그대로
  assert.deepEqual(fixPeriods('코스피 0.44% 상승 마감', p).notes, []);
  assert.deepEqual(fixPeriods('코스피는 한 주간 1.86% 오른 5,246.43, 코스닥은 1.30% 내린 737.23으로 마감', p).notes, []);
});

test('맞는 말·다른 기준·다른 주어의 숫자는 건드리지 않는다', () => {
  const p = periods();
  for (const t of [
    '코스피 한 주 1.86% 상승',
    '코스피 한 주 2% 가까이 상승',
    'S&P 500은 지난주 1%대 올랐다',
    'S&P 500 앞 주 이어 지난주 3.3% 상승',
    'S&P 500은 10월 사상 최고치보다 5% 낮은 수준',
    '코스피 장중 2.4% 급락',
    '코스피가 이달 두 차례 5% 넘게 급락한 뒤 반등',
    '코스피가 오른 이번 주 삼성전자는 7% 상승했다',
    '코스피, 외국인이 이번 주 7% 넘게 줄인 비중',
    '코스피 5% 급락 가능성',
    '코스피에 대한 주가 전망 7% 상향',
    '미국 물가 3.8% 상승',
  ])
    assert.deepEqual(fixPeriods(t, p), { text: t, notes: [], bad: false }, t);
});

test('소식 요약에서는 틀린 문장만 뺀다', () => {
  const p = periods();
  const out = dropWrongPeriods('S&P 500은 지난주 7% 올랐어요. 연준 의사록은 30일에 나와요.', p);
  assert.equal(out.text, '연준 의사록은 30일에 나와요.');
  assert.equal(out.notes.length, 1);
  // 그 문장뿐이면 비우지 않는다
  assert.equal(dropWrongPeriods('S&P 500은 지난주 7% 올랐어요.', p).text, 'S&P 500은 지난주 7% 올랐어요.');
});

test('올해 등락은 기록이 지난해까지 닿을 때만, 크게 다를 때만 짚는다', () => {
  const long = [{ day: '2025-12-29', close: 6800 }, { day: '2025-12-31', close: 6900 }, { day: '2026-01-02', close: 6910 }, ...SP];
  const p = [indexPeriod('S&P500', long, '2026-12-26')!];
  assert.deepEqual(fixPeriods('S&P 500 올해 약 8% 상승', p).notes, []);
  assert.equal(fixPeriods('S&P 500 올해 17% 상승', p).bad, true);
  assert.deepEqual(fixPeriods('S&P 500 올해 17% 상승', periods()).notes, []);
});

test('요약을 만들 때부터 틀린 한 주 등락을 고친다(12-26 원문 기사가 틀렸다)', () => {
  const { summary, notes } = fixSummaryPeriods({ title: 'S&P 500 한 주 7% 반등', short: 'S&P 500이 한 주 동안 7% 올랐다.', body: ['S&P 500이 한 주 동안 7% 올랐다.', '최근 고점보다는 5% 낮다.'] }, periods());
  assert.match(summary.title, /1\.8%/);
  assert.ok(notes.length > 0);
  assert.ok(!/7%/.test(`${summary.title} ${summary.short} ${summary.body.join(' ')}`));
  assert.ok(summary.body.includes('최근 고점보다는 5% 낮다.'));
});

test('지수 이름 없는 이름표는 이슈 제목의 지수로 견준다', () => {
  const bare = { label: '한 주 등락', value: '+7%' };
  assert.deepEqual(fixPeriodPair(bare, periods(), 'S&P 500 반등').pair, { label: '한 주 등락', value: '+1.8%' });
  assert.equal(fixPeriodPair(bare, periods()).pair, bare);
  // 제목에 지수가 둘이면 어느 쪽인지 몰라 두고, 등락이 아닌 이름표도 둔다
  assert.equal(fixPeriodPair(bare, periods(), '코스피·S&P 500 반등').pair, bare);
  const other = { label: '외국인 한 달 지분', value: '3%' };
  assert.equal(fixPeriodPair(other, periods(), '코스피 하락').pair, other);
});

test('틀린 것으로 밝혀진 숫자는 기간 없이 되풀이해도 고친다, 같은 기간이라는 말에는 한 주를 덧붙이지 않는다', () => {
  const first = fixPeriods('S&P 500 한 주 7% 반등', periods());
  assert.deepEqual(first.wrong, [{ name: 'S&P500', raw: '7' }]);
  assert.equal(fixPeriods('S&P 500 7% 상승, 사상 최고치보다 5% 가까이 낮은 수준', periods(), { known: first.wrong! }).text, 'S&P 500 한 주 1.8% 상승, 사상 최고치보다 5% 가까이 낮은 수준');
  assert.deepEqual(fixPeriods('S&P 500 7% 상승', periods()).notes, []);
  assert.deepEqual(fixPeriods('코스닥은 같은 기간 1.30% 하락', periods()).notes, []);
});

test("주중에는 '이번 주 들어', 월요일 하루뿐이면 한 주라 하지 않는다", () => {
  // 화요일 아침: 뉴욕은 월요일(12/21) 하루만 열렸다. 12-22 연습의 'S&P500은 한 주간 0.66% 상승'
  const tue = [indexPeriod('S&P500', SP, '2026-12-21')!];
  assert.equal(tue[0]!.weekDays, 1);
  assert.equal(periodLine(tue), null);
  assert.match(periodRules(tue), /하루 움직임을 '한 주'/);
  const f = fixPeriods('뉴욕증시에서 S&P500은 한 주간 0.66% 상승했고, 주요 지수는 연속 상승했습니다.', tue);
  assert.equal(f.text, '뉴욕증시에서 S&P500은 하루 0.66% 상승했고, 주요 지수는 연속 상승했습니다.');
  assert.equal(fixPeriods('S&P 500 한 주 0.66% 상승, 12월 18~21일', tue).text, 'S&P 500 하루 0.66% 상승, 12월 18~21일');
  assert.equal(fixPeriods('S&P500은 주간으로 0.66% 상승', tue).text, 'S&P500은 하루 0.66% 상승');
  // 지난주 등락(3.3%)과 '이번 주'는 그대로
  assert.deepEqual(fixPeriods('S&P 500 지난주 3.3% 상승', tue).notes, []);
  assert.deepEqual(fixPeriods('S&P 500 이번 주 0.66% 상승', tue).notes, []);
  const wed = [indexPeriod('S&P500', SP, '2026-12-23')!];
  assert.match(periodLine(wed)!, /^이번 주 들어 등락/);
  // 금요일이 쉬는 날이어도 금요일까지의 기록이면 한 주가 끝났다
  assert.match(periodLine([indexPeriod('S&P500', SP, '2026-12-25')!])!, /^한 주 등락/);
});

test("날짜 범위와 '한 주'를 같이 적으면 날짜 범위를 뗀다(12-21 연습)", () => {
  const f = fixPeriods('12월 18~24일 코스피 한 주 1.86% 상승', periods());
  assert.equal(f.text, '코스피 한 주 1.86% 상승');
  assert.equal(f.bad, false);
  assert.equal(f.notes.length, 1);
  assert.deepEqual(fixPeriods('12월 18~24일 코스피 1.86% 상승', periods()).notes, []);
});

test('퇴근길 원고에 줄 오늘 마감: 오늘 종가가 있을 때만, 방향이 갈리면 은·는으로(2026-12-27)', () => {
  const day = (date: string) => todayClose([indexPeriod('코스피', KOSPI, date)!, indexPeriod('코스닥', KOSDAQ, date)!], date);
  assert.equal(day('2026-12-17')!.say, '코스피는 약 2.3% 오른 채 마감했고, 코스닥도 올랐습니다.');
  assert.match(day('2026-12-17')!.line, /^코스피 5,153\.66\(\+2\.26%, 약 2\.3%\) · 코스닥 /);
  assert.equal(day('2026-12-24')!.say, '코스피는 약 0.4% 오른 채 마감했고, 코스닥도 올랐습니다.');
  assert.equal(day('2026-12-23')!.say, '코스피는 약 1% 오른 채 마감했고, 코스닥은 내렸습니다.');
  assert.equal(day('2026-12-18')!.say, '코스피는 약 0.1% 내린 채 마감했고, 코스닥은 올랐습니다.');
  assert.equal(day('2026-12-26'), null);
});
