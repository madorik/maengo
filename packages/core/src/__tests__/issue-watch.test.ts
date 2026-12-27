import { plainSaid } from '../said';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spotClash } from '../event-record';
import { alignOfficialDates, branchFault, hollowEffect, hollowThen, koreanDates, mixedThen, BRANCH_RULE, officialDateFor, sectorLine, tonightUs, watchFitsIssue, watchReach, yenLink } from '../issue-watch';

test('공식 발표 날짜는 한국 날짜로(12-26 퇴근길 의사록 30일 → 31일)', () => {
  const day = (t: string, base = '2026-12-26') => alignOfficialDates(t, base);
  assert.equal(day('12월 30일 미국 12월 FOMC 의사록 공개'), '12월 31일 미국 12월 FOMC 의사록 공개');
  assert.equal(day('오는 12월 30일(현지시간) 연준 의사록이 공개됩니다.'), '오는 12월 31일 연준 의사록이 공개됩니다.');
  assert.equal(day('12월 30일(수) FOMC 의사록'), '12월 31일(목) FOMC 의사록');
  assert.equal(day('12월 30일 수요일 연준 의사록'), '12월 31일 목요일 연준 의사록');
  // 이미 맞는 날짜·모르는 발표·먼 회차·지난 일·기간은 그대로
  for (const keep of ['12월 31일 미국 FOMC 의사록 공개', '12월 30일 한국 11월 산업활동동향 발표', '1월 5일 보호예수 해제', '2월 25일 FOMC 의사록', '12월 8~9일 FOMC 의사록', '1월 20일 한국은행 금통위 의사록 공개']) assert.equal(day(keep), keep);
  assert.equal(alignOfficialDates('12월 29일 FOMC 의사록', '2027-01-02'), '12월 29일 FOMC 의사록');
  // 다른 문장의 날짜는 건드리지 않는다. 날짜가 둘이면 어느 쪽인지 몰라 그대로
  assert.equal(day('12월 30일 산업활동동향. 연준 의사록은 12월 30일 공개.'), '12월 30일 산업활동동향. 연준 의사록은 12월 31일 공개.');
  assert.equal(day('12월 30일 산업활동동향과 12월 31일 의사록'), '12월 30일 산업활동동향과 12월 31일 의사록');
  // 미국 지표는 발표 일정(us)으로, 소비자물가의 '한국'·'미국'을 섞지 않는다
  const us = [{ id: 10, date: '2027-01-13' }];
  assert.equal(alignOfficialDates('1월 14일 미국 12월 소비자물가 발표', '2027-01-08', us), '1월 13일 미국 12월 소비자물가 발표');
  assert.equal(alignOfficialDates('12월 30일 한국 12월 소비자물가 발표', '2026-12-26', us), '12월 31일 한국 12월 소비자물가 발표');
});

test('날짜 없이 적힌 의사록·국내 지표의 다음 발표일', () => {
  assert.equal(officialDateFor('미국 12월 FOMC 의사록 공개', '2026-12-26'), '2026-12-31');
  assert.equal(officialDateFor('한국 12월 소비자물가 발표', '2026-12-26'), '2026-12-31');
  assert.equal(officialDateFor('한국 1월 소비자물가 발표', '2026-12-26'), null);
  assert.equal(officialDateFor('금통위 의사록 공개', '2026-12-26'), null);
  assert.equal(officialDateFor('법원의 회생 신청 판단', '2026-12-26'), null);
});

test('이슈와 나라·주제가 다른 지표는 확인거리가 아니다', () => {
  const cfo = '미 기업 가격 인상 전망 확대. 미국 CFO들의 내년 가격 인상 전망 평균 4.4%. 미국 기업은 물가 압력에도 수요가 유지된다고 봤다. 연준은 기준금리를 올렸다. 한국 기업도';
  assert.equal(watchFitsIssue('12월 31일 한국 12월·연간 소비자물가 발표', cfo), false);
  assert.equal(watchFitsIssue('12월 31일 미국 FOMC 의사록 공개', cfo), true);
  const chips = '코스피 상승, 반도체 갈등 변수. 미 의회가 대중 반도체 수출통제 강화 법안을 가결했다. 코스피는 올랐다';
  assert.equal(watchFitsIssue('12월 30일 한국 11월 산업활동동향 발표', chips, true), false);
  const heads = '연구기관장들 금리 인상 전망. 한국도 기준금리 1~2차례 추가 인상 전망 우세, 한국은행';
  assert.equal(watchFitsIssue('12월 31일 한국 12월·연간 소비자물가 발표', heads), true);
  // 모르는 일정은 보지 않는다
  assert.equal(watchFitsIssue('트럼프 대통령의 거부권 행사 여부', chips), true);
});

test('조건을 되풀이한 갈래는 쓰지 않는다(12-19~27 브리핑에 나간 글)', () => {
  const out = (a: [string, string], b: [string, string]) => branchFault([{ when: a[0], then: a[1] }, { when: b[0], then: b[1] }]);
  const bad: [[string, string], [string, string]][] = [
    [['지정이 시작되면', '서울·경기 해당 지역의 거래허가 규제 유지'], ['시작이 미뤄지면', '규제 적용 시점 변경 가능성']],
    [['12월 28일 발효되면', '자동차·식품·화장품의 에콰도르 수출 여건 개선'], ['발효가 미뤄지면', '관세 인하와 수출 여건 개선 시점 지연']],
    [['통제 요구가 이어지면', '반도체·AI주 투자심리 위축 지속'], ['요구가 완화되면', '수출 규제 우려 완화 가능성']],
    [['근원 PCE 예상보다 높으면', '금리 인상 전망 강화, 금리 부담 지속'], ['근원 PCE 예상보다 낮으면', '금리 인상 전망 완화 가능성, 금리 부담 경감']],
    [['산업활동이 개선되면', '국내 경기 개선 기대 유지'], ['산업활동이 둔화되면', '수출·경기 둔화 우려 확대']],
    [['거부권 행사되면', '중국 반도체 접근 제한 법안 부담 완화 가능성'], ['거부권 행사하지 않으면', '중국 반도체 접근 제한 우려 지속']],
  ];
  for (const [a, b] of bad) assert.ok(out(a, b), a[0]);
  assert.equal(branchFault([{ when: '하나면', then: '건설주가 먼저 눌릴 가능성' }]) !== null, true);
  // 어디가 먼저, 얼마나를 말한 갈래는 남긴다
  assert.equal(
    out(['추가 인상 의견이 많으면', '금리에 민감한 반도체·인터넷주가 먼저 눌릴 가능성. 이미 끝난 회의 기록이라 하루 반응에 그칠 여지.'], ['추가 인상 의견이 적으면', '석 달 새 크게 빠진 반도체주에 되돌림 여지. 한 달 새 올라 차익 매물도 나오기 쉬운 자리.']),
    null,
  );
  assert.equal(hollowThen('물가 부담 지속, 금리 전망 완화 가능성'), true);
  assert.equal(hollowThen('빚이 많은 건설주가 먼저 눌릴 가능성'), false);
});

const SPOTS = [
  { name: '코스피', m1: 11.2, m3: -24.2 },
  { name: '반도체', m1: 10.3, m3: -34.9 },
  { name: '건설', m1: 22.7, m3: -10.7 },
  { name: '에너지·화학', m1: 16.3, m3: -21.6 },
];
test('업종 등락 숫자는 그 업종의 것이어야 한다', () => {
  assert.match(spotClash('석 달 새 24% 내린 코스피 건설주에 되돌림 여지', SPOTS) ?? '', /건설.*−11%/);
  assert.equal(spotClash('석 달 새 35% 빠진 반도체주에 되돌릴 여지. 건설은 한 달 새 23% 올라 차익 매물 부담', SPOTS), null);
  // 앞에 '코스피가'가 있고 값이 코스피와 맞으면 업종 숫자로 읽지 않는다(2026-12-27 검토)
  assert.equal(spotClash('코스피가 석 달 새 24% 빠진 사이 건설주는 11% 하락', SPOTS), null);
  assert.equal(spotClash('코스피는 석 달 새 24% 내렸고 건설주는 석 달 새 11% 하락', SPOTS), null);
  assert.match(spotClash('코스피가 한 달 새 11% 오른 사이 건설주는 석 달 새 24% 하락', SPOTS) ?? '', /건설.*−11%/);
  assert.match(spotClash('한 달 새 35% 빠진 반도체주', SPOTS) ?? '', /반도체/);
  assert.match(spotClash('석 달 새 11% 오른 건설주', SPOTS) ?? '', /건설/);
  assert.equal(spotClash('석 달 새 22% 빠진 화학주부터 반등 여지', SPOTS), null);
  assert.equal(spotClash('코스피는 석 달 새 24% 하락', SPOTS), null);
  assert.equal(spotClash('석 달 새 크게 빠진 조선주', SPOTS), null);
  // 앞 문장이 말한 업종을 이어받는다(12-28 주 수출 일정의 글)
  assert.equal(spotClash('반도체주는 수출 호조가 실적 눈높이를 높일 수 있어 먼저 반응할 업종. 석 달 새 35% 밀려 되돌림 여지는 있지만 과거 코스피 방향은 엇갈려 확산은 제한될 가능성', SPOTS), null);
  assert.ok(spotClash('건설주가 먼저 눌릴 업종. 석 달 새 35% 밀려 되돌림 여지', SPOTS));
  assert.ok(branchFault([{ when: '물가가 높으면', then: '금리에 민감한 건설주가 먼저 눌릴 가능성' }, { when: '물가가 낮으면', then: '석 달 새 24% 내린 건설주에 되돌림 여지' }], SPOTS));
});

test('업종 위치 줄은 오래되면 쓰지 않고, 아는 지표엔 닿는 길을 준다', () => {
  assert.match(sectorLine({ asOf: '2026-12-23', list: SPOTS }, '2026-12-27') ?? '', /12월 23일까지.*반도체: 한 달 \+10%, 석 달 −35%/);
  assert.equal(sectorLine({ asOf: '2026-12-10', list: SPOTS }, '2026-12-27'), undefined);
  assert.equal(sectorLine(null, '2026-12-27'), undefined);
  assert.match(watchReach('12월 31일 한국 12월·연간 소비자물가 발표') ?? '', /건설, 증권, 인터넷/);
  assert.equal(watchReach('트럼프 대통령의 거부권 행사 여부'), undefined);
});

test('국내 수출 소식의 달러를 미국 이야기로 세지 않는다(12-27 검토)', () => {
  const issue = '반도체 수출 210억 달러 최대. 12월 1~20일 수출이 1년 전보다 늘었다. 반도체 수출은 210억 달러로 가장 많았다.';
  assert.equal(watchFitsIssue('1월 1일 12월 수출입 동향', issue), true);
  assert.equal(watchFitsIssue('1월 13일 미국 12월 소비자물가(CPI)', `${issue} 가격 상승 덕이다.`), false);
  assert.equal(watchFitsIssue('1월 1일 한국 12월 수출 발표', '휘발유값 32주째 하락. 국내 주유소 휘발유 가격이 내렸다. 수입 원유 가격 기준인 두바이유는 배럴당 84.1달러였다.'), false);
  // 다른 나라 수출이면 여전히 아니다
  assert.equal(watchFitsIssue('1월 1일 12월 수출입 동향', '중국 11월 수출 3,000억 달러. 중국 수출이 1년 전보다 늘었다.'), false);
});

test('발표에 붙은 날짜만 바꾼다: 다른 일의 날짜는 그대로(12-27 검토)', () => {
  const us = [{ id: 10, date: '2027-01-13' }];
  for (const keep of [
    '12월 29일 증시 폐장, 의사록 대기',
    '1월 2일 증시 개장 뒤 의사록 확인',
    '12월 28일 배당락, 산업활동동향 발표 앞두고 경계',
    '12월 28일부터 산업활동동향 앞두고 관망',
    '의사록 공개, 12월 29일 증시 폐장',
    '의사록을 앞두고 12월 30일 국내 증시 마지막 거래',
  ]) assert.equal(alignOfficialDates(keep, '2026-12-27'), keep);
  assert.equal(alignOfficialDates('1월 12일 미국 CPI 경계에 코스피 2% 하락', '2027-01-10', us), '1월 12일 미국 CPI 경계에 코스피 2% 하락');
  // 붙어 있으면 사이에 때를 적은 말이 있어도, 이름이 앞에 와도 바꾼다
  assert.equal(alignOfficialDates('12월 30일 새벽 4시에 공개되는 미국 연준의 12월 회의 의사록', '2026-12-27'), '12월 31일 새벽 4시에 공개되는 미국 연준의 12월 회의 의사록');
  assert.equal(alignOfficialDates('FOMC 의사록(12월 30일)에서 추가 인상 의견 확인', '2026-12-27'), 'FOMC 의사록(12월 31일)에서 추가 인상 의견 확인');
  assert.equal(alignOfficialDates('미국 소비자물가 발표는 1월 14일 예정', '2027-01-10', us), '미국 소비자물가 발표는 1월 13일 예정');
});

test("'연기금'은 미룬다는 말이 아니다", () => {
  assert.equal(branchFault([{ when: '연기금 순매수면', then: '대형 반도체주가 먼저 숨을 돌릴 여지. 석 달 새 크게 빠져 되돌림이 이어질 가능성.' }, { when: '연기금 순매도면', then: '코스피 대형주부터 눌릴 가능성. 거래가 얇은 연말이라 변동이 더 클 여지.' }]), null);
});

test('업종 등락은 뒤에 바로 붙은 업종의 것으로 본다(비교 문장)', () => {
  const list = [{ name: '건설', m1: 23, m3: -11 }, { name: '은행', m1: 3, m3: 12 }, { name: '반도체', m1: -4, m3: -35 }];
  assert.equal(spotClash('건설주와 달리 석 달 새 12% 오른 은행주에 차익 매물 가능성', list), null);
  assert.equal(spotClash('건설보다 석 달 새 35% 빠진 반도체가 먼저 반응', list), null);
  assert.ok(spotClash('반도체보다 석 달 새 35% 빠진 건설주가 먼저 반응', list));
});

test("출근길 원고: 오늘 나올 미국 지표는 '오늘 밤'(12-23 연습 '오늘 미국에서 GDP와 PCE가 발표됩니다')", () => {
  assert.equal(tonightUs('오늘 미국에서 GDP와 PCE가 발표됩니다. 성장 흐름과 물가를 확인할 필요가 있습니다.'), '오늘 밤 미국에서 GDP와 PCE가 발표됩니다. 성장 흐름과 물가를 확인할 필요가 있습니다.');
  assert.equal(tonightUs('오늘은 미국 소비자물가가 발표될 예정입니다.'), '오늘 밤 미국 소비자물가가 발표될 예정입니다.');
  for (const same of [
    '오늘 밤 미국에서 GDP가 발표됩니다.',
    '오늘 새벽 미국에서 발표된 물가가 예상을 웃돌았습니다.',
    '오늘 미국 연준의 12월 FOMC 의사록이 공개됩니다.',
    '오늘 한국은행이 11월 산업활동 지표를 발표합니다.',
    '오늘 미국 증시는 휴장합니다.',
  ]) assert.equal(tonightUs(same), same);
});

test("달 없이 현지 날짜로 적은 연준 의사록도 한국 날짜로('30일 공개될 12월 FOMC 의사록')", () => {
  const got = koreanDates({ title: '한 주 내리던 비트코인', short: '30일 공개될 12월 FOMC 의사록이 2027년 금리 전망의 변수.', body: ['미국 투자자들이 30일 공개될 12월 연방공개시장위원회(FOMC) 의사록을 주시하고 있어요.', '12월 30일 공개 예정인 FOMC 의사록도 자료로 꼽혀요.'] }, '2026-12-27');
  assert.equal(got.short, '12월 31일 공개될 12월 FOMC 의사록이 2027년 금리 전망의 변수.');
  assert.equal(got.body[0], '미국 투자자들이 12월 31일 공개될 12월 연방공개시장위원회(FOMC) 의사록을 주시하고 있어요.');
  assert.equal(got.body[1], '12월 31일 공개 예정인 FOMC 의사록도 자료로 꼽혀요.');
  for (const same of [
    '31일 공개될 12월 FOMC 의사록이 변수',
    '지난 8~9일 FOMC 회의의 의사록이 곧 공개돼요.',
    '한국은행은 30일 금통위 의사록을 공개해요.',
    '30일 증시가 문을 닫고, 의사록은 새해에 소화할 전망',
    '5일 공개된 의사록에서 인상 의견이 많았어요.',
  ]) assert.equal(alignOfficialDates(same, '2026-12-27'), same);
});

test('의미 줄: 이미 말한 등락의 되풀이만 빈말', () => {
  const said = '코스피 2.36% 급락 코스피는 일주일 전보다 6.0% 낮은 수준 코스피 5,010.04로 2.36% 하락 마감';
  for (const s of ['국내 주식시장의 하락 폭이 커졌어요', '국내 증시 변동성 확대', '국내 금융시장 변동성 확대 요인']) assert.equal(hollowEffect(s, said), true, s);
  assert.equal(hollowEffect('AI 관련 산업으로 투자 범위 확대', 'SK하이닉스 AI 투자 13조 반도체·데이터센터 넘어 로봇·자율주행까지 투자'), true);
  // 다른 나라로 번진다거나 새 까닭이 붙으면 의미가 있다
  assert.equal(hollowEffect('반도체주 반등에 국내 관련주 기대', '나스닥 1.14% 상승 마감 엔비디아 등 반도체주 반등'), false);
  assert.equal(hollowEffect('외국인 매도세와 물가 발표가 국내 주식 변동성을 키울 수 있음', said), false);
  assert.equal(hollowEffect('이자 부담 큰 건설주에 먼저 압박', said), false);
  assert.equal(hollowEffect('', said), false);
});

test('엔화와 우리 수출주의 방향이 거꾸로인 갈래는 쓰지 않는다(12-17 연습)', () => {
  assert.equal(yenLink('엔화 강세가 일본과 경쟁하는 자동차·기계 수출주에 도움 될 여지'), 1);
  assert.equal(yenLink('엔화 약세가 이어지면 일본과 겨루는 자동차·기계 수출주에 부담 가능성'), 1);
  assert.equal(yenLink('엔화 강세가 일본 자동차·기계 수출주에 부담으로 작용할 가능성'), -1);
  assert.equal(yenLink('엔화 약세에 경쟁력을 얻은 자동차·기계 수출주의 추가 수혜 기대가 이어질 가능성'), -1);
  assert.equal(yenLink('엔화 차입 자금 회귀가 지수 전반의 부담을 키울 가능성'), 0);
  assert.equal(yenLink('원화 약세가 자동차 수출주에 도움 될 여지'), 0);
  const wrong = [
    { when: '금리를 올리면', then: '엔화 강세가 자동차·기계 수출주에 부담으로 작용할 가능성. 이미 많이 빠져 더 밀릴 폭은 제한될 여지.' },
    { when: '금리를 동결하면', then: '반도체주가 먼저 숨을 돌릴 여지. 이틀 뒤 고용 발표까지 하루 반등에 그칠 가능성.' },
  ];
  assert.match(branchFault(wrong)!, /엔화와 우리 수출주/);
});

test('국내 성장률 속보·일본은행 회의 날짜는 공식 일정으로 맞춘다(2026-12-27)', () => {
  assert.equal(officialDateFor('한국 4분기 성장률 속보', '2027-01-15'), '2027-01-21');
  assert.equal(officialDateFor('한국 1분기 성장률 속보', '2027-01-15'), null);
  assert.equal(alignOfficialDates('1월 21일 일본은행 금리 결정', '2027-01-18'), '1월 22일 일본은행 금리 결정');
});

test('한 갈래 안에서 방향이 엇갈리면 다시 쓴다(12-27 퇴근길 의사록 이슈)', () => {
  assert.equal(mixedThen('금리에 민감한 반도체·인터넷주가 먼저 눌릴 가능성. 반도체는 석 달 새 35% 하락해 되돌림 여지도 남은 자리.'), true);
  assert.equal(mixedThen('석 달 새 크게 빠진 반도체주가 먼저 반등할 가능성. 한 달 새 올라 추가 하락 가능성.'), true);
  // 크기·기간을 말한 둘째 마디는 같은 이야기다
  for (const t of [
    '반도체주가 먼저 밀릴 가능성. 석 달 새 35% 빠진 뒤라 추가 하락은 크지 않을 가능성.',
    '반도체주가 먼저 밀릴 가능성. 반등은 고용 발표 뒤로 늦어지기 쉬움.',
    '건설주가 먼저 반등할 가능성. 한 달 새 23% 올라 이익을 챙기려는 매물도 나오기 쉬움.',
    '빚이 많은 건설주가 먼저 눌릴 가능성. 한 달 새 크게 올라 차익 매물도 나오기 쉬움.',
    '이미 끝난 회의의 기록이라 하루 반응에 그칠 가능성.',
  ]) assert.equal(mixedThen(t), false, t);
  assert.match(branchFault([{ when: '추가 인상 의견이 강하면', then: '반도체주가 먼저 눌릴 가능성. 석 달 새 35% 내려 반등 가능성도 있음.' }, { when: '의견이 약하면', then: '건설주가 먼저 반등할 가능성. 하루에 그칠 수 있음.' }])!, /방향이 엇갈림/);
  assert.match(branchFault([{ when: '추가 인상 의견이 강하면', then: '반도체주가 먼저 밀릴 가능성.' }, { when: '금리 부담이 덜하면', then: '반도체·인터넷주의 숨 고르기 가능성.' }])!, /숨 고르기/);
});

test("지시문의 좋은 예에 쓰지 않기로 한 말이 남지 않는다: 예시가 그대로 말버릇이 된다", () => {
  const samples = [...BRANCH_RULE.split('모양 예:')[1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
  assert.ok(samples.length >= 2);
  for (const t of samples) {
    assert.equal(plainSaid(t), t, t);
    assert.ok(!/여지|되돌|제한|눈높이|숨\s?고르|민감|자리/.test(t), t);
    assert.equal(mixedThen(t), false, t);
  }
});
