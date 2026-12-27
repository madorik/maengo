import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueLabel, dueOf, usReleaseFor } from '../econ-calendar';
import { subjectParticle, termQuestion, termsIn } from '../glossary';
import { ADVICE_TO, pickRelated, pickStory, vagueWatch } from '../insight-rules';

test('확인거리 날짜: M월 D일·D일·내일, 기간을 뜻하는 숫자는 날짜가 아니다', () => {
  assert.equal(dueOf('12월 4일 발표되는 11월 고용보고서', '2026-11-28'), '2026-12-04');
  assert.equal(dueOf('30일 금융시장안정회의의 증안펀드 논의', '2026-11-28'), '2026-11-30');
  assert.equal(dueOf('1일 아부다비 법원 자산 인도 심리', '2026-11-28'), '2026-12-01');
  assert.equal(dueOf('1월 14일 금통위 결정', '2026-12-20'), '2027-01-14');
  assert.equal(dueOf('엔비디아 신용등급 90일 내 조정 여부', '2026-11-28'), null);
  assert.equal(dueOf('3일 연속 하락 이후 반등 여부', '2026-11-28'), null);
  assert.equal(dueOf('내일 미국 물가 발표', '2026-11-28'), '2026-11-29');
  assert.equal(dueOf('다음 금통위 기준금리 결정', '2026-11-28'), '2027-01-14');
  assert.equal(dueOf('연준 FOMC 금리 결정', '2026-11-28'), '2026-12-10'); // 한국 날짜(새벽 4시)
  assert.equal(dueOf('12월 FOMC 회의', '2026-11-28'), '2026-12-10');
  assert.equal(dueOf('FOMC 의사록 공개', '2026-11-28'), null);
  // 2027년 일정(연준 2026-11-12 발표)을 넣은 뒤로는 다음 회의, 표가 끝나면 null
  assert.equal(dueOf('연준 FOMC 금리 결정', '2026-12-10'), '2027-01-28');
  assert.equal(dueOf('연준 FOMC 금리 결정', '2027-11-18'), null);
  assert.equal(dueOf('반도체 업황 개선 여부', '2026-11-28'), null);
  assert.equal(dueOf('2월 30일 발표', '2026-11-28'), null);
  assert.equal(dueOf('11월 25~27일 스마트건설·안전·AI 엑스포', '2026-11-28'), '2026-11-27');
  assert.equal(dueOf('12월 1-3일 공모주 청약', '2026-11-28'), '2026-12-03');
});

test('미국 지표 발표일: 발표 번호로 찾고, 나라가 모호한 지표는 글에 미국이 있어야', () => {
  // 2026-11-29 FRED 실제 응답에서 고른 것(이름이 비슷한 주별 GDP 12-02·시카고 연준 소매 요약 12-07이 먼저 나온다)
  const releases = [
    { id: 397, date: '2026-12-02' }, // Gross Domestic Product by County
    { id: 50, date: '2026-12-04' }, // Employment Situation
    { id: 494, date: '2026-12-07' }, // Chicago Fed Advance Retail Trade Summary
    { id: 10, date: '2026-12-10' }, // Consumer Price Index
    { id: 46, date: '2026-12-15' }, // Producer Price Index
    { id: 9, date: '2026-12-16' }, // Advance Monthly Sales for Retail and Food Services
    { id: 53, date: '2026-12-23' }, // Gross Domestic Product
    { id: 54, date: '2026-12-23' }, // Personal Income and Outlays
  ];
  assert.equal(usReleaseFor('미국 11월 고용보고서', releases), '2026-12-04');
  assert.equal(usReleaseFor('11월 비농업 고용', releases), '2026-12-04');
  assert.equal(usReleaseFor('미국 3분기 GDP 잠정치', releases), '2026-12-23');
  assert.equal(usReleaseFor('미국 소매판매', releases), '2026-12-16');
  assert.equal(usReleaseFor('미국 11월 소비자물가(CPI)', releases), '2026-12-10');
  assert.equal(usReleaseFor('PCE 물가', releases), '2026-12-23');
  assert.equal(usReleaseFor('한은 금리 인상 이후 첫 소비자물가', releases), null);
  assert.equal(usReleaseFor('11월 소비자물가', releases), null);
  assert.equal(usReleaseFor('미국 고용보고서', []), null);
});

test('남은 때: 오늘·내일·모레·n일 뒤, 두 주 넘으면 날짜, 지났으면 지난 일정', () => {
  assert.equal(dueLabel('2026-11-28', '2026-11-28'), '오늘');
  assert.equal(dueLabel('2026-11-29', '2026-11-28'), '내일');
  assert.equal(dueLabel('2026-11-30', '2026-11-28'), '모레');
  assert.equal(dueLabel('2026-12-04', '2026-11-28'), '6일 뒤');
  assert.equal(dueLabel('2027-01-14', '2026-11-28'), '1월 14일');
  assert.equal(dueLabel('2026-11-27', '2026-11-28'), '지난 일정');
  assert.equal(dueLabel('2026-12-04', '2026-11-28', true), '12월 4일, 6일 뒤');
});

test('낯선 말: 글에 나온 차례로 두 개, 조사는 받침에 맞게', () => {
  assert.deepEqual(termsIn('증안펀드 투입 기대에 매도 사이드카 해제, DSR 규제'), ['증안펀드', '사이드카']);
  assert.deepEqual(termsIn('스트레스 DSR 3단계'), ['DSR']);
  assert.deepEqual(termsIn('PERSONAL 데이터 유출'), []);
  assert.deepEqual(termsIn('코스피 급등'), []);
  assert.equal(subjectParticle('증안펀드'), '가');
  assert.equal(subjectParticle('공매도'), '가');
  assert.equal(subjectParticle('신용등급'), '이');
  assert.equal(subjectParticle('DSR'), '이');
  assert.equal(subjectParticle('CPI'), '가');
  assert.equal(subjectParticle('HBM'), '이');
  assert.equal(termQuestion('PF 대출'), 'PF 대출이 뭐야?');
  assert.equal(termQuestion('레버리지 ETF'), '레버리지 ETF가 뭐야?');
});

test('분석 거르기: 권하는 꼴만 막고 시장에서 일어난 매매 사실은 둔다', () => {
  for (const ok of [
    '미국이 16개국에 추가 관세를 예고하며 수출 비중이 큰 대형주 전반으로 매도가 번졌어요.',
    '기술주 매도세가 진정되자 저가 매수가 들어왔어요.',
    '외국인이 삼성전자를 집중적으로 팔았어요.',
    '지수에서 비중이 큰 두 종목이 빠지며 하락 폭이 커졌어요.',
    '투자 심리가 회복됐어요.',
  ]) assert.equal(ADVICE_TO.test(ok), false, ok);
  for (const bad of ['지금 주식을 사 보세요.', '반도체 비중을 줄이는 게 좋아요.', '매수하세요.', '투자를 점검해 보세요.', '포트폴리오를 다시 짜요.']) assert.equal(ADVICE_TO.test(bad), true, bad);
});

test('막연한 확인거리: 숫자 없이 업황·수급·흐름·여부로 끝나는 것', () => {
  for (const v of ['반도체 업황 개선 여부', '외국인·개인·기관 수급', '지수 변동성 축소 여부', 'SK 계열사 실적 회복 속도', '송파구와 한강벨트 가격 흐름', '반도체 업황 개선과 계열사 실적 회복']) assert.equal(vagueWatch(v), true, v);
  for (const k of ['12월 4일 ISM 서비스업 PMI', '엔비디아 신용등급 90일 내 조정 여부', '빗썸의 피해 고객 개별 안내', '엔스케일 IPO 추진 여부', '법안의 최종 규제 범위']) assert.equal(vagueWatch(k), false, k);
});

test('앞서 나온 관련 소식: 가깝고 낱말이 겹치는 것, 하루 하나, 셋까지 날짜 차례로', () => {
  const flow = '증시 급반등 코스피 4.3%·코스닥 8% 급등…정부 시장 안정화 기대감 확산';
  const picked = pickStory(flow, [
    { clusterId: 1, sim: 0.84, date: '2026-11-24', title: '젠슨 황 복귀에 글로벌 증시 급등…코스피 5000선 회복' },
    { clusterId: 2, sim: 0.79, date: '2026-11-23', title: '코스피 장 초반 3%대 하락하며 4,700선 밀려' },
    { clusterId: 3, sim: 0.776, date: '2026-11-25', title: '코스피 장 초반 4%대 급락, 매도 사이드카 발동' },
    { clusterId: 4, sim: 0.775, date: '2026-11-25', title: '코스피 4700선 회복하고 비트코인 6만 달러 탈환' },
    { clusterId: 5, sim: 0.788, date: '2026-11-26', title: '이재명 대통령, 7대 시드 프로젝트 속도 및 겨울철 안전 대비 강조' },
    { clusterId: 6, sim: 0.7, date: '2026-11-22', title: '코스피 급락' },
  ]);
  assert.deepEqual(picked.map((p) => p.clusterId), [2, 1, 3]);
});

test('앞서 나온 관련 소식: 기준선 근처에서 흔한 말(AI·프로젝트·속도)만 겹치면 잇지 않는다', () => {
  const flow = 'AI 인프라 투자 확대 GS, 동해에 최대 2.4GW급 데이터센터 착공 정부의 3대 메가프로젝트로 추진 속도';
  const picked = pickStory(flow, [
    { clusterId: 1, sim: 0.87, date: '2026-11-21', title: '이재명 대통령, 울산 SK AI 데이터센터 건설 현장 점검' },
    { clusterId: 2, sim: 0.77, date: '2026-11-22', title: '정부, AI 활용한 시험 부정행위 차단 위해 법적 근거 정비' },
    { clusterId: 3, sim: 0.79, date: '2026-11-26', title: '이재명 대통령, 7대 시드 프로젝트 속도 및 겨울철 안전 대비 강조' },
    { clusterId: 4, sim: 0.82, date: '2026-11-28', title: '이재명 대통령, 강원도 동해 AIDC 착공식 참석 및 주문진시장 방문' },
  ]);
  assert.deepEqual(picked.map((p) => p.clusterId), [1, 4]);
  // 'AI'만 겹쳐도 충분히 가까우면(0.80 이상) 같은 이야기로 본다
  const us = pickStory('미국 증시 급반등 나스닥 2.31% 상승 AI 우려 진정', [{ clusterId: 5, sim: 0.82, date: '2026-11-28', title: '뉴욕증시, AI 관련주 매수세 유입에 상승세' }]);
  assert.deepEqual(us.map((p) => p.clusterId), [5]);
});

test('관련 기사: 같은 이야기의 다른 기사만 둘까지, 이슈끼리 되풀이하지 않는다', () => {
  const flow = '미 PCE 예상 웃돈 물가 미국 11월 PCE 물가 3.8% 상승, 예상 웃돌아';
  const c = (clusterId: number, sim: number, title: string, summary: string | null = null) => ({ clusterId, sim, title, summary, outlet: '연합뉴스', url: `https://example.com/${clusterId}` });
  const list = [
    c(1, 0.96, '미국 11월 PCE 물가 3.8%↑'),
    c(2, 0.92, '[표] 미국 PCE 물가 추이'),
    c(3, 0.9, '미국 11월 PCE 물가 3.8% 상승'),
    c(4, 0.82, '미국 11월 물가 3.7%, 비트코인 반등 속 롱 청산 우세'),
    c(5, 0.78, '미 물가 3년 만에 최고…내년 금리 인상 무게'),
    c(6, 0.77, 'US PCE inflation', '연준 위원들 물가 둔화 더뎌 금리 신중'),
    c(7, 0.76, '물가 부담에 미국 소비 둔화'),
    c(8, 0.7, '유럽 물가 둔화'),
  ];
  const used = new Set<number>();
  assert.deepEqual(pickRelated(flow, ['미국 11월 PCE 물가 3.8% 상승, 예상 웃돌아'], list, used).map((x) => x.clusterId), [5, 6]);
  assert.deepEqual(pickRelated(flow, [], list.slice(4, 6), used), []);
});

test('관련 기사: 이슈가 그 이야기가 아니면 지역·코인·장중·부동산·추천주 기사는 뺀다', () => {
  const flow = '코스피 0.97% 반등 코스피, 올해 고점 대비 45% 하락';
  const titles = ['코스피, 2%대 강세…외국인 순매수 전환', '[코스닥] 3.74p 내린 740.53(장종료) 코스피', '대구 상장사 코스피 비중 감소', '코스피 급락에 아파트 거래 뚝', '코스피 추천주 다섯'];
  const list = titles.map((title, i) => ({ clusterId: i, sim: 0.85, title, outlet: 'x', url: 'https://example.com' }));
  assert.deepEqual(pickRelated(flow, [], list, new Set()), []);
});

test("'FOMC 전 …자료 공개'에 회의 날짜를 붙이지 않는다(12-17 퇴근길 연습)", () => {
  const releases = [{ id: 50, date: '2027-01-08' }, { id: 10, date: '2027-01-13' }];
  assert.equal(dueOf('1월 FOMC 전 12월 고용·물가 자료 공개', '2026-12-17'), null);
  assert.equal(usReleaseFor('1월 FOMC 전 12월 고용·물가 자료 공개', releases), '2027-01-08');
  assert.equal(usReleaseFor('FOMC를 앞두고 나올 미국 소비자물가', releases), '2027-01-13');
  // 회의 자체와 날짜가 적힌 글은 그대로
  assert.equal(dueOf('1월 FOMC 금리 결정', '2026-12-17'), '2027-01-28');
  // 달을 말하면 그 달 회의(2026-12-27), 이미 지난 달 회의면 날짜 없음
  assert.equal(dueOf('3월 FOMC 점도표', '2026-12-17'), '2027-03-18');
  assert.equal(dueOf('2월 금통위 금리 결정', '2026-12-17'), '2027-02-25');
  assert.equal(dueOf('12월 FOMC 회의 뒤 달러 흐름', '2026-12-17'), null);
  assert.equal(dueOf('내년 1월 미국 추가 금리 인상 여부', '2026-12-24'), '2027-01-28');
  assert.equal(dueOf('미국 금리 인상 뒤 달러 강세 지속 여부', '2026-12-24'), null);
  assert.equal(dueOf('금통위 전원 동결 여부', '2026-12-17'), '2027-01-14');
  assert.equal(dueOf('1월 8일 금통위 전 고용보고서', '2026-12-17'), '2027-01-08');
});
