import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marketDays } from '@maengo/core/market-days';
import { dayClose, eventDays, firstDay, kospiMove, nextWeekNumbers, roundLine, shortTitle, sinceCell, slashDate, soonNumbers, spokenAhead, spokenSoon, splitTitle, tinyTitle, weekDays, weekRows } from '../report-view';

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
  assert.equal(rows[4]?.sub, '다음'); // 한 줄 자리는 설명(합쇼체)의 첫 문장을 개조식으로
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
  assert.equal(sinceCell(base, '2026-11-30')?.note, '지난주와 같음');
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
    { date: '2026-12-10', time: '', label: '선물·옵션 동시 만기' }, // 투자자 날짜(2026-12-27)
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

test("일정 칸 도우미(2026-12-26): 값·기준 나누기, 관련 기사 고르기, 되풀이 빼기, 결과 알림 물음", async () => {
  const { splitValue, actualFrom, sameTopic, repeats, alertAsk } = await import("../report-view");
  assert.deepEqual(splitValue("전월 대비 0.1% 하락"), { value: "0.1% 하락", sub: "전월 대비" });
  assert.deepEqual(splitValue("1.5%로 인상"), { value: "1.5%", sub: "인상" });
  assert.deepEqual(splitValue("12만 명"), { value: "12만 명" });
  assert.equal(actualFrom("일본은행이 기준금리를 예상대로 1.5%로 인상했어요"), "1.5% 인상");
  assert.equal(actualFrom("GDP 4.3%, 물가 3.7%"), undefined);
  const ppi = { title: "미국 생산자물가, 연준 추가 인상에 긴장 커질 숫자" };
  assert.equal(sameTopic(ppi, "미국 11월 물가 3.7% 상승, 예상치 부합"), true);
  assert.equal(sameTopic(ppi, "코스피 5.36% 급락, 5064.32로 마감"), false);
  assert.equal(sameTopic({ title: "앤트로픽 러셀 편입, 매수 기대감" }, "앤트로픽 러셀 주요 지수 편입"), true);
  assert.equal(repeats("일본은행 금리 인상 뒤 엔화 환율 방향", "일본은행 금리 인상 엔화 환율이 갈림"), true);
  assert.equal(repeats("전세 대출 이자 부담과 청약 계획 점검", "일본은행 금리 인상 엔화 환율이 갈림"), false);
  assert.deepEqual(alertAsk({ title: "일본은행 금융정책회의, 금리차에 엔화 긴장" }), ["일본은행 금리 결정,", "나오면 바로 알려 드릴까요?"]);
  assert.deepEqual(alertAsk({ title: "미국 생산자물가, 긴장" }), ["미국 생산자물가 결과,", "나오면 바로 알려 드릴까요?"]);
  assert.deepEqual(alertAsk({ title: "삼성전자 실적 발표, 반도체 기대" }), ["삼성전자 실적 결과,", "나오면 바로 알려 드릴까요?"]);
});

// 2026-12-27 '이번 주 일정' 개선: 발표가 없어도 투자자 날짜가 있는 날은 탭을 만든다
test('날짜 페이지에 투자자 날짜: 발표 없는 날도 열고, 발표 있는 날에는 덧붙인다', () => {
  const md = marketDays('2026-12-28');
  const days = eventDays([{ k: 0, date: '2027-01-01' }, { k: 1, date: '2026-12-31' }], md);
  assert.deepEqual(days.map((d) => d.date).slice(0, 2), ['2026-12-28', '2026-12-29']);
  assert.deepEqual(days[0]!.ks, []);
  assert.ok(days[0]!.days!.length >= 1);
  assert.deepEqual(days.find((d) => d.date === '2026-12-31')!.ks, [1]);
  assert.ok(days.find((d) => d.date === '2026-12-31')!.days!.length >= 1);
  // 투자자 날짜가 없는 주는 전과 같다
  assert.deepEqual(eventDays([{ k: 0, date: '2027-01-20' }], []), [{ date: '2027-01-20', ks: [0] }]);
});

test('발표 뒤 코스피: 그날과 전 거래일 마감으로, 쉬는 날·값 없는 날은 없음', () => {
  const markets = [{ key: 'kospi' as const, name: '코스피', unit: '', points: [{ date: '2026-12-09', value: 5000 }, { date: '2026-12-10', value: 5100 }] }] as unknown as Parameters<typeof kospiMove>[0];
  assert.equal(kospiMove(markets, '2026-12-10')!.pct.toFixed(1), '2.0');
  assert.equal(kospiMove(markets, '2026-12-09'), undefined);
  assert.equal(kospiMove(markets, '2026-12-12'), undefined);
  assert.equal(kospiMove([], '2026-12-10'), undefined);
});

test('다음 주 숫자에 투자자 날짜도: 새해 첫 거래일은 오전 10시 개장', () => {
  const list = nextWeekNumbers('2026-12-28', []);
  const first = list.find((x) => x.date === '2027-01-04');
  assert.ok(first);
  assert.equal(first!.time, '오전 10시');
});

test('앵커 원고에 넘기는 다음 주 일정: 요일과 시각을 말로', () => {
  const list = spokenAhead(nextWeekNumbers('2026-12-21', [{ id: 10, date: '2026-12-30' }]));
  assert.ok(list.includes('12월 31일 목요일 새벽, FOMC 의사록'), list.join(' / '));
  assert.ok(list.some((x) => x.startsWith('12월 30일 수요일 밤 10시 30분, ')), list.join(' / '));
});

test('곧 나올 숫자: 다음 같은 때 브리핑 전에 나오는 것만, 오늘·내일과 시각으로', () => {
  const us = [
    { id: 53, date: '2026-12-23' },
    { id: 54, date: '2026-12-23' },
    { id: 10, date: '2026-12-25' },
  ];
  // 12-23 퇴근길: 그날 밤 두 지표가 한 줄로
  assert.deepEqual(spokenSoon(soonNumbers('2026-12-23', 'pm', us), '2026-12-23'), ['오늘 밤 10시 30분, 미국 GDP·미국 개인소비지출(PCE) 물가']);
  assert.deepEqual(soonNumbers('2026-12-24', 'am', us), []);
  // 12-30 출근길: 그날 아침 8시 국내 지표, 그날 퇴근길엔 이미 나왔으니 없고 다음 날 새벽 의사록이 온다
  const am = spokenSoon(soonNumbers('2026-12-30', 'am', []), '2026-12-30');
  assert.ok(am.some((x) => /^오늘 오전 8시, .*산업활동/.test(x)), am.join(' / '));
  const pm = spokenSoon(soonNumbers('2026-12-30', 'pm', []), '2026-12-30');
  assert.ok(pm.some((x) => /^내일 새벽, FOMC 의사록$/.test(x)), pm.join(' / '));
  assert.ok(!pm.some((x) => /산업활동/.test(x)));
});

test('미국 발표 시각은 서머타임이면 한 시간 당겨진다', () => {
  assert.equal(nextWeekNumbers('2027-07-05', [{ id: 10, date: '2027-07-14' }]).find((x) => /소비자물가/.test(x.label))?.time, '밤 9:30');
  assert.equal(nextWeekNumbers('2027-07-19', []).find((x) => /FOMC 금리/.test(x.label))?.time, '새벽 3시');
  assert.equal(nextWeekNumbers('2027-01-04', [{ id: 10, date: '2027-01-13' }]).find((x) => /소비자물가/.test(x.label))?.time, '밤 10:30');
});

test("앵커가 말하는 오늘 나올 숫자에 일본은행 결정이 든다(2027-01-22 금)", () => {
  assert.ok(spokenSoon(soonNumbers("2027-01-22", "am", []), "2027-01-22").includes("오늘 낮 12시쯤, 일본은행 금리 결정"));
  assert.ok(!soonNumbers("2027-01-22", "pm", []).some((x) => /일본은행/.test(x.label)));
});

test("같은 날 일정은 나오는 시각 차례(12-31 새벽 의사록 → 오전 8시 물가)", () => {
  const events = [
    { k: 0, date: "2026-12-31", title: "한국 12월 소비자물가", source: "calendar", teaser: "물가. 확인.", watch: undefined },
    { k: 1, date: "2026-12-31", title: "미국 FOMC 의사록 공개", source: "calendar", teaser: "의사록. 확인.", watch: undefined },
    { k: 2, date: "2026-12-30", title: "한국 11월 산업활동동향", source: "calendar", teaser: "산업. 확인.", watch: undefined },
  ];
  assert.deepEqual(eventDays(events as never).map((d) => d.ks), [[2], [1, 0]]);
  assert.deepEqual(weekRows(events as never, "2026-12-28", () => undefined).map((r) => r.k), [2, 1, 0]);
  const mar = nextWeekNumbers("2027-03-08", []).filter((x) => x.date === "2027-03-18").map((x) => x.label);
  assert.deepEqual(mar, ["FOMC 금리 결정", "일본은행 금리 결정"]);
});
