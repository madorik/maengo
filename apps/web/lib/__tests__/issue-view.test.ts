import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dDay, figureParts, followableWatch, headRows, isTimeline, marketTile, railDate, railItems, railResults, watchDue, withoutDate, type WeekEvent } from '../issue-view';
import type { BriefingInsight } from '../server/briefing-insight';

type Flow = BriefingInsight['flows'][number];
const flow = (o: Partial<Flow>): Flow => ({ title: '서울 아파트값', text: '', ids: [1], ...o });

test('칸 큰 숫자: 숫자와 작은 단위, 부호로 오름·내림', () => {
  assert.deepEqual(figureParts('-62억 달러'), { num: '▼62', unit: '억 달러', dir: 'down' });
  assert.deepEqual(figureParts('+0.09%'), { num: '▲0.09%', unit: '', dir: 'up' });
  assert.deepEqual(figureParts('▼4.8%'), { num: '▼4.8%', unit: '', dir: 'down' });
  assert.deepEqual(figureParts('9만 3,332명'), { num: '9만 3,332', unit: '명', dir: 'flat' });
  assert.deepEqual(figureParts('8만 8,000~9만 3,000명'), { num: '8만 8,000~9만 3,000', unit: '명', dir: 'flat' });
  assert.deepEqual(figureParts('1,326원'), { num: '1,326', unit: '원', dir: 'flat' });
  assert.deepEqual(figureParts('2029년'), { num: '2029', unit: '년', dir: 'flat' });
  assert.deepEqual(figureParts('9.3만 명'), { num: '9.3', unit: '만 명', dir: 'flat' });
  assert.deepEqual(figureParts('1.9~2.5%'), { num: '1.9~2.5%', unit: '', dir: 'flat' });
  assert.deepEqual(figureParts('9만3,332명'), { num: '9만3,332', unit: '명', dir: 'flat' });
});

test('ECOS 칸: 일주일 등락과 한 달 끝', () => {
  const pts = [3.6, 3.58, 3.62, 3.63, 3.65, 3.7, 3.766].map((value, i) => ({ date: `2026-11-${String(25 + i).padStart(2, '0')}`, value }));
  const t = marketTile({ key: 'ktb3y', points: pts });
  assert.equal(t?.label, '국고채 3년');
  assert.equal(t?.num, '3.77%');
  assert.equal(t?.move, '▲0.19%p');
  assert.equal(t?.dir, 'up');
  assert.equal(t?.cap, '일주일 새, 한 달 최고');
  const usd = marketTile({ key: 'usdkrw', points: [1343.9, 1340, 1335, 1330, 1328, 1326.1].map((value, i) => ({ date: `2026-12-0${i + 1}`, value })) });
  assert.equal(usd?.num, '1,326.1');
  assert.equal(usd?.unit, '원');
  assert.equal(usd?.move, '▼17.8원');
});

test('머리 근거 그래프: ECOS 한 달 → 소식 속 날짜별 값, 두 줄까지', () => {
  const pts = Array.from({ length: 22 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value: 3.6 + (i === 21 ? 0.2 : i * 0.005) }));
  const rows = headRows(flow({ markets: [{ key: 'ktb3y', points: pts }], series: { name: '서울 아파트 주간 변동', unit: '%', points: [{ label: '2주 전', value: 0.03 }, { label: '지난주', value: 0.01 }, { label: '이번 주', value: -0.01 }] } }));
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.name, '국고채 3년, 한 달');
  assert.equal(rows[0]?.right, '3.80% 한 달 최고');
  assert.equal(rows[1]?.right, '▼0.01%');
  assert.equal(rows[1]?.last, '이번 주');
  assert.equal(rows[1]?.first, '2주 전 ▲0.03%');
  assert.equal(rows[1]?.zero, true);
  assert.equal(rows[1]?.dir, 'down');
  // 날짜별 숫자가 없으면 그래프 없음(화면은 사진으로)
  assert.deepEqual(headRows(flow({})), []);
  assert.deepEqual(headRows(undefined), []);
});

test('머리 근거 그래프: 지수가 하루 2% 넘게 움직인 날은 오른쪽 글이 하루 등락', () => {
  // 2026-12-11 코스닥: 한 달 전 705.10 → 12월 10일 733.78 → 12월 11일 707.88(−3.5%). 한 달로 보면 ▲0.4%라 급락 제목 아래 오름 글이 섰다
  const kosdaq = [705.1, 696.53, 699.66, 665.65, 650.06, 662.81, 684.81, 645.68, 635.45, 665.88, 650.64, 655.71, 708.99, 736.55, 731.72, 732.2, 756.13, 711.39, 707.27, 729.53, 724.63, 733.78, 707.88];
  const pts = kosdaq.map((value, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value }));
  const [row] = headRows(flow({ markets: [{ key: 'kosdaq', points: pts }] }));
  assert.equal(row?.name, '코스닥, 한 달');
  assert.equal(row?.right, '707.88 ▼3.5% 하루');
  assert.equal(row?.dir, 'down');
  // 조용한 날(하루 2% 안쪽)은 한 달 등락 그대로
  const calm = pts.slice(0, -1);
  assert.equal(headRows(flow({ markets: [{ key: 'kosdaq', points: calm }] }))[0]?.right, '733.78 ▲4.1% 한 달');
});

test('이번 주 일정: 리포트 일정 + 이슈 확인거리, 같은 일정은 한 번, 날짜 차례 네 개까지', () => {
  const week: WeekEvent[] = [
    { start: '2026-11-30', index: 4, date: '2026-12-04', title: '미국 11월 고용보고서', watch: { label: '예상', value: '8만 5천 명' }, on: true, open: true },
    { start: '2026-11-30', index: 5, date: '2026-12-20', title: '먼 일정', on: false, open: true },
  ];
  const flows = [
    flow({
      watch: ['12월 4일 미국 11월 고용보고서 발표', '12월 10일 서울 주간 아파트값', '12월 9일 11월 수출입 동향', '12월 8일 외국인 순매수 흐름'],
      watchDates: ['2026-12-04', '2026-12-10', '2026-12-09', '2026-12-08'],
    }),
  ];
  const items = railItems(week, flows, '2026-12-04');
  // 결과 알림을 걸 수 있는 일정만(2026-12-25): 부동산(아파트값)·과정(흐름)은 빠진다
  assert.deepEqual(items.map((i) => i.title), ['미국 11월 고용보고서', '11월 수출입 동향']);
  assert.equal(items[0]?.sub, '예상 8만 5천 명');
  assert.equal(items[1]?.sub, '서울 아파트값');
  assert.deepEqual(items[1]?.follow, { kind: 'insight', flow: 0, text: '12월 9일 11월 수출입 동향' });
});

test('결과 알림은 날짜가 정해진 일정에만(2026-12-25)', () => {
  const f = flow({ watch: ['10일 하원 정보위원회 젠슨 황 출석', '시행령 개정 과정의 보완 논의', '12월 31일까지 업종 동반 하락 일수', '11월 미국 소비자물가 발표'], watchDates: ['2026-12-10', '', '2026-12-31', '2026-12-10'] });
  assert.deepEqual([0, 1, 2, 3].map((j) => followableWatch(f, j, '2026-12-09')), [true, false, false, true]);
  assert.equal(watchDue(flow({ watch: ['12월 18일 일본은행 금리 결정'] }), 0, '2026-12-15'), '2026-12-18'); // watchDates가 없으면 글 속 날짜
});

test('이번 주 일정: 이름만 다른 같은 일정·결과가 나온 일정은 한 줄만(2026-12-10 연준 금리 결정)', () => {
  // 그날 아침 운영 그대로: 결과 줄 둘이 같은 결정, 리포트 'FOMC' D-day 줄도 같은 결정
  const results = railResults([
    { asked: true, id: 55936, result: '연준은 기준금리를 0.25%포인트 올려 4.00~4.25%로 결정했어요.', watch: '12월 9일 연준의 올해 마지막 기준금리 결정' },
    { asked: true, id: 55936, result: '연준은 기준금리를 0.25%포인트 올려 4.00~4.25%로 결정했어요.', watch: '12월 9일 연준 기준금리 발표' },
  ]);
  assert.deepEqual(results.map((r) => r.watch), ['12월 9일 연준의 올해 마지막 기준금리 결정']);
  // 전날 아침: 같은 소식(id)이 확인거리 셋으로, 기다린 줄 먼저
  assert.deepEqual(
    railResults([
      { id: 1, result: 'A', watch: '이번 주 연준 금리 결정과 점도표' },
      { asked: true, id: 1, result: 'A', watch: '다음 주 미 연준 금리 결정' },
      { id: 1, result: 'B', watch: '이번 주 미국 FOMC 회의' },
    ]).map((r) => r.watch),
    ['다음 주 미 연준 금리 결정'],
  );
  const week: WeekEvent[] = [
    { start: '2026-12-07', index: 0, date: '2026-12-10', title: '미국 FOMC, 최근 0.25%p 인상 뒤 선택', on: false, open: false },
    { start: '2026-12-07', index: 1, date: '2026-12-10', title: '미국 CPI, 2.7%로 낮아진 물가 흐름 확인', on: false, open: true },
  ];
  const items = railItems(week, [flow({ watch: ['11일 엔키화이트햇 코스닥 거래 시작'], watchDates: ['2026-12-11'] })], '2026-12-10', 4, results);
  assert.deepEqual(items.map((i) => i.title), ['미국 CPI, 2.7%로 낮아진 물가 흐름 확인', '엔키화이트햇 코스닥 거래 시작']);
  // 결과가 아직 없으면: 리포트 'FOMC'(10일)와 확인거리 '9일 연준 기준금리 발표'(미국 날짜, 하루 차이)는 같은 일정이라 리포트 줄만
  const before = railItems(week, [flow({ watch: ['12월 9일 연준 기준금리 발표', '12월 10일 연준의 올해 마지막 기준금리 결정'], watchDates: ['2026-12-09', '2026-12-10'] })], '2026-12-09');
  assert.deepEqual(before.map((i) => i.title), ['미국 FOMC, 최근 0.25%p 인상 뒤 선택', '미국 CPI, 2.7%로 낮아진 물가 흐름 확인']);
});

test('D-day와 날짜 글, 확인거리 앞 날짜 떼기', () => {
  assert.equal(dDay('2026-12-04', '2026-12-04'), 'D-day');
  assert.equal(dDay('2026-12-10', '2026-12-04'), 'D-6');
  assert.equal(railDate('2026-12-05', '2026-12-04'), '내일');
  assert.equal(railDate('2026-12-10', '2026-12-04'), '12월 10일');
  // 오늘·내일 일정은 발표 시각을 알면 그 자리에 시각(2026-12-26), 먼 날은 날짜 그대로
  assert.equal(railDate('2026-12-04', '2026-12-04', '22:30'), '22:30');
  assert.equal(railDate('2026-12-05', '2026-12-04', '04:00'), '04:00');
  assert.equal(railDate('2026-12-10', '2026-12-04', '22:30'), '12월 10일');
  assert.equal(withoutDate('12월 10일 서울 주간 아파트값'), '서울 주간 아파트값');
  assert.equal(withoutDate('30일 금융시장안정회의'), '금융시장안정회의');
  assert.equal(withoutDate('S&P의 90일 이내 신용등급 결정'), 'S&P의 90일 이내 신용등급 결정');
  // 날짜에 토씨가 붙으면 그대로(2026-12-12 '부터 적용되는 석유 최고가격')
  assert.equal(withoutDate('12일부터 적용되는 석유 최고가격'), '12일부터 적용되는 석유 최고가격');
  assert.equal(withoutDate('12월 9일 오후 3시 연준 발표'), '연준 발표');
});

test('숫자 쪼개기·부호(2026-12-04 리뷰): 범위는 부호를 안 바꾸고, %p·천은 숫자와 함께, 0은 부호 없이', async () => {
  assert.deepEqual(figureParts('-1.9~2.5%'), { num: '−1.9~2.5%', unit: '', dir: 'flat' });
  assert.deepEqual(figureParts('+0.5%p'), { num: '▲0.5%p', unit: '', dir: 'up' });
  assert.deepEqual(figureParts('1억 5천만 원'), { num: '1억 5천', unit: '만 원', dir: 'flat' });
  assert.deepEqual(figureParts('8만 5천 명'), { num: '8만 5천', unit: '명', dir: 'flat' });
  assert.deepEqual(figureParts('1천억 원'), { num: '1천', unit: '억 원', dir: 'flat' });
  assert.deepEqual(figureParts('+0.00%'), { num: '0.00%', unit: '', dir: 'flat' });
  const { tidyAmount } = await import('../insight-card');
  assert.equal(tidyAmount('5천만원'), '5천만 원');
  assert.equal(tidyAmount('100억엔'), '100억 엔');
  assert.equal(tidyAmount('-2억4,500만달러'), '-2억 4,500만 달러');
});

test('머리 근거 그래프: 한 달 흐름으로 그린 지표는 소식 속 값으로 또 그리지 않는다(코스피 두 줄)', () => {
  const pts = Array.from({ length: 22 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, value: 5000 + i * 10 }));
  const rows = headRows(flow({ markets: [{ key: 'kospi', points: pts }], series: { name: '코스피', unit: '포인트', points: [{ label: '11월 27일', value: 4915.68 }, { label: '12월 4일', value: 5241.55 }] } }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.key, 'kospi');
  // 다른 지표면 그대로 둘째 줄
  const two = headRows(flow({ markets: [{ key: 'kospi', points: pts }], series: { name: '외국인 순매도', unit: '억 원', points: [{ label: '2일', value: -800 }, { label: '3일', value: -2000 }, { label: '4일', value: -5000 }] } }));
  assert.equal(two.length, 2);
  // 점이 둘뿐이면 곧은 선 하나라 그래프로 치지 않는다(사용자 '꺾은선으로')
  assert.equal(headRows(flow({ series: { name: '외국인 순매도', unit: '억 원', points: [{ label: '3일', value: -2000 }, { label: '4일', value: -5000 }] } })).length, 0);
});

test('소식 속 값이 수준(물가 2.4%)이면 부호 없이, 증감(음수 있음)이면 ▲▼', () => {
  const level = headRows({ title: 't', series: { name: '소비자물가', unit: '%', points: [{ label: '9월', value: 2.4 }, { label: '10월', value: 2.6 }, { label: '12월', value: 2.3 }] } } as never);
  assert.equal(level[0]?.right, '2.3%');
  assert.equal(level[0]?.last, '12월');
  assert.equal(level[0]?.first, '9월 2.4%');
});

test('일정 줄: 확인거리 미국 지표엔 발표 시각, 리포트 일정은 받은 시각 그대로(2026-12-26)', () => {
  const items = railItems([], [flow({ watch: ['12월 10일 미국 11월 소비자물가 발표'], watchDates: ['2026-12-10'] })], '2026-12-10');
  assert.equal(items[0]?.clock, '22:30');
  const week: WeekEvent[] = [{ start: '2026-12-07', index: 0, date: '2026-12-11', title: '미국 FOMC 결과', clock: { text: '04:00', min: 240 }, on: false, open: true }];
  assert.equal(railItems(week, [], '2026-12-10')[0]?.clock, '04:00');
});

test('꺾은선은 때 차례로 잰 값만(2026-12-27 점검: 전체·민간·공공을 선으로 이었다)', () => {
  for (const ok of [['8월', '9월', '10월', '11월'], ['1분기', '2분기', '3분기'], ['2015년', '2022년', '지난해'], ['2026년', '2027년', '2028년'], ['12월 16일', '12월 22일', '12월 23일'], ['2주 전', '지난주', '이번 주'], ['올해', '2027년 전망', '2028년 전망'], ['2021년 말', '지난해 말', '올해 9월 말'],
    // 독립 검토에서 사라진 그래프들
    ['12월 첫째 주', '12월 둘째 주', '12월 셋째 주'], ['2024', '2025', '2026'], ['12/23', '12/24', '12/26'], ['한 달 전', '지난주', '현재'], ['지난 금요일', '월요일', '화요일']])
    assert.equal(isTimeline(ok), true, ok.join('·'));
  for (const no of [['전체', '민간', '공공'], ['나스닥', 'S&P500', '다우'], ['11월 전체 전월비', '11월 근원 전월비', '11월 전체 전년비'], ['매매', '전세', '월세'], ['11월 실제', '전망치', '내년 중반 전망'], ['코스피', '대형주', '중형주'], ['3분기 전체', '3분기 민간', '3분기 공공'], ['10월', '10월', '11월']])
    assert.equal(isTimeline(no), false, no.join('·'));
  const f = flow({ series: { name: '건설 계약액 전년 대비', unit: '%', points: [{ label: '3분기 전체', value: 28.4 }, { label: '민간', value: 37.8 }, { label: '공공', value: -5.6 }] } });
  assert.deepEqual(headRows(f), []);
});
