import assert from 'node:assert/strict';
import test from 'node:test';
import { clockLabel, eventPlainName, eventShortName, gateText, nextGate, releaseAt, releaseClock, type Gate } from '../calendar';
import { cleanExpect, rateNow } from '../expect';
import { isSideStory } from '../feed/lineup';
import { aheadPreview, deepRateNow, freeHeadline, outlookCandidates, pathLine, type Outlook } from '../outlook';
import { beforeRelease, cleanResult, cleanWeekLine, fallbackWeekLine, namesGate, nextResultLook, resultDelivery, weekLinePrompt, type OutlookResult } from '../result';

// 2026-12-26 리포트 점검 → 사용자 '위에 고칠것 모두 작업해서 이대로 만들고 Free 제목은 결과 가려줘'

const ppi = { date: '2026-12-15', title: '미국 생산자물가, 연준 추가 인상에 긴장 커질 숫자', source: 'calendar' };
const boj = { date: '2026-12-18', title: '일본은행 금융정책회의, 금리차에 엔화 긴장', source: 'briefing' };

test('발표 시각: 미국 지표는 밤 10:30(서머타임 9:30), 일본은행은 낮 12시쯤, 모르는 일정은 없음', () => {
  assert.equal(clockLabel(releaseClock(ppi)!), '밤 10:30');
  assert.equal(clockLabel(releaseClock({ ...ppi, date: '2026-07-15' })!), '밤 9:30');
  assert.equal(clockLabel(releaseClock(boj)!), '낮 12시쯤');
  assert.equal(releaseClock({ date: '2026-12-24', title: '코스닥 4곳 상장, 새내기주 부담', source: 'news' }), undefined);
  assert.equal(releaseAt(ppi)!.toISOString(), '2026-12-15T13:30:00.000Z');
});

test('짧은 이름', () => {
  assert.deepEqual([ppi, boj, { title: '미국 GDP·PCE, 성장과 물가' }].map((e) => eventShortName(e.title)), ['생산자물가', '일본은행', 'GDP·물가']);
  assert.equal(eventPlainName(ppi.title), '미국 생산자물가');
});

test('결과를 다시 찾아볼 때: 발표 5분 뒤부터, 발표 전에는 AI를 부르지 않는다', () => {
  assert.equal(nextResultLook([ppi], new Date('2026-12-15T12:50:00Z'))!.toISOString(), '2026-12-15T13:35:00.000Z');
  assert.equal(nextResultLook([ppi], new Date('2026-12-15T13:36:00Z'))!.toISOString(), '2026-12-15T13:40:00.000Z');
  assert.equal(nextResultLook([ppi], new Date('2026-12-15T10:00:00Z')), null);
  assert.equal(nextResultLook([ppi], new Date('2026-12-15T14:40:00Z')), null);
  assert.equal(beforeRelease(ppi, new Date('2026-12-15T13:00:00Z')), true);
  assert.equal(beforeRelease(ppi, new Date('2026-12-15T13:31:00Z')), false);
  assert.equal(beforeRelease(boj, new Date('2026-12-18T01:00:00Z')), false);
});

test('알리는 때: 자정 전엔 바로, 새벽엔 종에만, 출근길 만들 때는 07:30', () => {
  const at = (hm: string) => resultDelivery(new Date(`2026-12-15T${hm}:00+09:00`));
  assert.deepEqual(['22:35', '23:59', '00:00', '06:29', '06:30', '07:29', '07:30'].map(at), ['push', 'push', 'bell', 'bell', 'later', 'later', 'push']);
});

const res = (at: string, extra: Partial<OutlookResult> = {}): OutlookResult => ({ v: 1, at, headline: '일본은행 기준금리 1.5%로 인상', scenario: 0, meaning: '', sources: [], model: 'm', ...extra }) as OutlookResult;
const releases = [{ id: 53, date: '2026-12-23' }, { id: 54, date: '2026-12-23' }];

test('다음 관문: 이번 주 남은 일정 → 다음 주 큰 발표 → 없음. 시각 모르는 오늘 일정은 건너뛴다', () => {
  const events = [ppi, boj, { date: '2026-12-18', title: '디지털자산 지수 산정 중단, 코인 긴장', source: 'news' }];
  assert.deepEqual(nextGate('2026-12-14', events, (k) => k === 0, releases, '2026-12-16'), { date: '2026-12-18', time: '낮 12시쯤', name: '일본은행' });
  const g = nextGate('2026-12-14', events, (k) => k < 2, releases, '2026-12-18');
  assert.deepEqual(g, { date: '2026-12-23', time: '밤 10:30', name: '미국 GDP·물가' });
  assert.equal(gateText(g!, '2026-12-18'), '23일 미국 GDP·물가');
  assert.equal(nextGate('2026-12-14', events, () => true, releases, '2027-01-05'), null);
});

const outlook = {
  start: '2026-12-14', headline: '일본은행 1.5%로 인상, 다음은 23일 미국 물가', recap: [], items: {},
  events: [
    { ...ppi, teaser: '소개', detail: '', tags: [], ids: [], paths: [{ when: '강하면', then: '부담 확대' }, { when: '약하면', then: '부담 감소' }] },
    { ...boj, teaser: '소개', detail: '', tags: ['환율'], ids: [], expect: '1.5%', paths: [{ when: '인상하면', then: '비밀 갈래' }, { when: '동결하면', then: '다른 갈래' }] },
  ],
  results: { '1': res('2026-12-18T03:30:00Z', { short: '1.5%로 인상, 예상대로', actual: '1.5%', meaning: '비밀 뜻' }) },
  deep: { '1': { asOf: '2026-12-17T20:00:00Z', figures: [{ label: '현재 기준금리', value: '1.25%', note: '' }] } },
} as unknown as Outlook;

test('Free 제목은 결과를 가린다: 무엇이 나왔는지와 다음 관문만, 결과 글은 하나도 보내지 않는다', () => {
  const gate = { date: '2026-12-23', name: '미국 물가' };
  assert.equal(freeHeadline(outlook, '2026-12-18', gate), '일본은행 결과 나왔다, 다음은 23일 미국 물가');
  assert.equal(freeHeadline(outlook, '2027-01-05', null), '일본은행, 결과 나왔다');
  assert.equal(freeHeadline({ ...outlook, results: {} }, '2026-12-14', gate), outlook.headline);
  const p = aheadPreview(outlook, { today: '2026-12-18', gate });
  const sent = JSON.stringify(p);
  for (const x of ['1.5%로 인상', '비밀', '다른 갈래', '예상대로']) assert.ok(!sent.includes(x), x);
  assert.equal(p.events[1]!.expectPrev, '1.25%');
  // 앞부분은 결과가 아직인 첫 일정에만
  assert.equal(p.events[0]!.peek?.when, '강하면');
});

test('이번 주 한 줄: 다음 관문을 말하지 않으면 버리고 코드가 쓴다', () => {
  const gate = { date: '2026-12-23', time: '밤 10:30', name: '미국 GDP·물가' };
  const prompt = weekLinePrompt(outlook, [], '2026-12-18T04:00:00Z', gate);
  assert.match(prompt, /\[다음 관문\] 23일 미국 GDP·물가/);
  assert.equal(cleanWeekLine({ headline: '일본은행 1.5%로 인상, 증시 반등에 훈풍' }, prompt, gate), null);
  assert.equal(cleanWeekLine({ headline: '일본은행도 예상대로, 다음은 23일 미국 물가' }, prompt, gate), '일본은행도 예상대로, 다음은 23일 미국 물가');
  assert.equal(fallbackWeekLine(outlook, gate, '2026-12-18'), '일본은행 1.5%로 인상, 다음은 23일 미국 GDP·물가');
});

test('결과: 실제 값·짧은 제목, 금리 차는 코드가 셈하고 자료에 없는 숫자는 버린다', () => {
  const source = '[새 기사] 일본은행이 기준금리를 1.25%에서 1.5%로 인상했다. 올해 세 번째 인상이다. 시장 예상 1.5%';
  const articles = [{ ref: 'N1', outlet: '연합뉴스', title: 't', url: 'u', at: '2026-12-18T03:20:00Z', text: 'x' }];
  const figures = [{ label: '미·일 금리 차', value: '2.75~3.00%p' }, { label: '현재 기준금리', value: '1.25%' }, { label: '올해 인상 횟수', value: '2회' }];
  const raw = {
    decided: true, headline: '일본은행, 예상대로 기준금리 1.5%로 인상', short: '1.5%로 인상, 예상대로', actual: '1.5%', scenario: 'S1', meaning: '수입물가 압력 완화 가능성\n소비에는 부담이 남는 흐름', mark: '', refs: ['N1'], call: '예상대로 인상',
    figures: [{ ref: 'F1', label: '미·일 금리 차', value: '2.75~3.00%p' }, { ref: 'F2', label: '현재 기준금리', value: '1.5%' }, { ref: 'F3', label: '올해 인상', value: '3회' }, { ref: 'F9', label: '없는 칸', value: '9%' }],
  };
  const base = { source, articles, scenarios: 2, model: 'm', at: '2026-12-18T03:30:00Z', expect: '1.5%', figures, title: boj.title };
  const r = cleanResult(raw, base)!;
  assert.equal(r.short, '1.5%로 인상, 예상대로');
  assert.equal(r.actual, '1.5%');
  assert.equal(r.meaning, '수입물가 압력 완화 가능성이 있습니다. 소비에는 부담이 남는 흐름입니다.');
  assert.deepEqual(r.figures?.map((f) => [f.from, f.value, f.was]), [['미·일 금리 차', '2.50~2.75%p', '2.75~3.00%p'], ['현재 기준금리', '1.5%', '1.25%'], ['올해 인상 횟수', '3회', '2회']]);
  assert.equal(cleanResult({ ...raw, short: '1.75%로 인상, 예상대로', actual: '1.75%', figures: [] }, base)!.short, undefined);
  // 묶은 지표는 이름 없는 짧은 제목을 쓰지 않는다
  assert.equal(cleanResult({ ...raw, figures: [] }, { ...base, title: '미국 GDP·PCE', combined: true })!.short, undefined);
});

test('직전 금리와 갈래 한 줄', () => {
  assert.equal(rateNow(boj.title, [{ label: '현재 기준금리', value: '1.25%' }]), '1.25%');
  assert.equal(rateNow(ppi.title, [{ label: '현재 기준금리', value: '1.25%' }]), undefined);
  assert.equal(pathLine({ then: '긴 글', line: '수입물가 압력 완화.' }), '수입물가 압력 완화');
});

test('국내 지표·의사록: 12-28 주에도 발표 일정이 있고, 아침 시각으로 안다', () => {
  const c = outlookCandidates('2026-12-28', { us: [], watches: [{ date: '2026-12-24', text: '12월 30일 FOMC 의사록 공개' }], news: [] });
  assert.deepEqual(c.map((x) => [x.date, x.source]), [['2026-12-30', 'calendar'], ['2026-12-31', 'calendar'], ['2026-12-31', 'calendar'], ['2027-01-01', 'calendar']]);
  const cpi = { date: '2026-12-31', title: '한국 소비자물가, 석 달째 2%대 후반', source: 'calendar' };
  assert.equal(clockLabel(releaseClock(cpi)!), '오전 8시');
  assert.equal(eventPlainName(cpi.title), '한국 소비자물가');
  assert.equal(clockLabel(releaseClock({ date: '2026-12-31', title: 'FOMC 의사록, 인상 배경 확인', source: 'calendar' })!), '새벽 4시');
  assert.equal(eventShortName('미국 FOMC 의사록, 인상 배경'), 'FOMC 의사록');
});

test('검토에서 찾은 것(2026-12-26): 발표 뒤 만든 딥리서치의 현재 금리는 직전 값이 아니고, 천 단위 쉼표에서 자르지 않고, 연준은 FOMC다', () => {
  const e = { date: '2026-12-18', title: '일본은행 금융정책회의, 금리차에 엔화 긴장', source: 'calendar' as const };
  const figures = [{ label: '현재 정책금리', value: '1.25%' }];
  assert.equal(deepRateNow(e, { asOf: '2026-12-17T20:00:00Z', figures }, true), '1.25%');
  assert.equal(deepRateNow(e, { asOf: '2026-12-18T08:00:00Z', figures }, true), undefined);
  assert.equal(namesGate('물가 예상대로, 남은 관문은 연준', { date: '2027-01-28', name: 'FOMC 금리 결정' } as Gate), true);
  const jobless = { events: [{ date: '2026-12-24', title: '미국 신규 실업수당, 고용 가늠자' }], results: { '0': { short: '22만 8,000건, 예상대로' } } } as unknown as Outlook;
  assert.match(fallbackWeekLine(jobless, { date: '2027-01-08', name: '미국 고용' } as Gate, '2026-12-25')!, /22만 8,000건, 다음은/);
});

test('증시와 먼 소식: 생활 제도·보안 사고·읽을거리만, 증시 소식은 남긴다', () => {
  const side = (title: string, category?: string) => isSideStory({ title, topics: [], category });
  for (const t of ['관세청 여행자 세관신고 웹 해킹, 86만 명 정보 유출 추정', '네이버클라우드 공공 서비스서 관리자 정보 유출', '버핏의 금융위기 투자 사례 재조명', '내년 실손보험료 8~9% 인상 전망, 자동차보험도 검토']) assert.equal(side(t), true, t);
  for (const t of ['국민연금 국내주식 허용범위 ±4%p로 조정, 환헤지 1년 연장', '소비심리 3개월째 하락, 집값 상승 기대도 큰 폭 후퇴', '젠슨 황, CES 2027서 AI 모델·서버 임대 구상 발표', '비트코인 5만 달러 돌파 뒤 4만9천 달러대로 후퇴']) assert.equal(side(t), false, t);
  assert.equal(side('이해욱 DL 회장, 이사회서 사과', 'society'), true);
});

test('숫자 칸(2026-12-26 시안과 견줘 찾음): 현행 금리도 지금 값, 0.0% 증가는 0.0%', () => {
  assert.equal(rateNow('일본은행 금융정책결정회의, 환율 분기점', [{ label: '현행 금리', value: '1.25%' }]), '1.25%');
  assert.equal(cleanExpect('전월 대비 0.0% 증가', () => true), '전월 대비 0.0%');
  assert.equal(cleanExpect('전월 대비 10.0% 증가', () => true), '전월 대비 10.0% 증가');
});

test('AI 답에 섞인 한자 낱말만 잡는다: 자료에 있던 말과 한 글자(美)는 괜찮다', async () => {
  const { strayHanja } = await import('../ai/openai');
  assert.equal(strayHanja('구체적인時期와 속도', '일본은행 기사'), true);
  assert.equal(strayHanja('美 연준, 年3회 인상', ''), false);
  assert.equal(strayHanja('李在明 대통령', '李在明 대통령 발언'), false);
});

test('종목 목표주가·투자의견 기사는 먼 소식으로 뒤에 둔다(12-16 출근길 연습)', () => {
  const side = (title: string) => isSideStory({ title, topics: [], category: 'economy' });
  for (const t of ['JP모건, 마이크로소프트 목표가 625달러 유지⋯47% 상승 여력', '유안타증권, LG 목표가↑…"계열사 배당 늘어 주주환원 기대"', '하나증권, 삼성전자 목표주가 상향']) assert.equal(side(t), true, t);
  for (const t of ['골드만, 코스피 목표가 6000 제시', '엔비디아 연중 최저에 다우 1.62%↓', '삼성전자, 테일러 투자 확대']) assert.equal(side(t), false, t);
});

test('회사 안 추문은 먼 소식으로 본다(12-14 출근길 연습)', () => {
  for (const title of ['GC녹십자 계열사 대표, 직원들에 폭언 논란…"사실관계 확인중"', '○○그룹 회장, 갑질 의혹에 사과']) assert.equal(isSideStory({ title, topics: [], category: 'economy' }), true, title);
  assert.equal(isSideStory({ title: '회장 폭언 논란에 ○○ 주가 12% 급락', topics: [], category: 'economy' }), false);
});

test('이번 주 맨 위 한 줄은 승부처부터: 알림 제목과 같은 일정을 말한다(2026-12-28 알림은 수출, 화면은 산업활동)', () => {
  const events = [
    { date: '2027-01-01', title: '한국 12월 수출, 100.2% 웃돌면 반도체 기대', source: 'calendar', key: true },
    { date: '2026-12-31', title: '미국 FOMC 의사록, 더 올리자는 말 많으면 반도체 부담', source: 'calendar' },
    { date: '2026-12-30', title: '한국 11월 산업활동, 생산 반등하면 경기 기대', source: 'calendar' },
  ];
  const gate = (done: number[], today: string, keyFirst = true) => nextGate('2026-12-28', events, (k) => done.includes(k), [], today, { keyFirst });
  assert.deepEqual([gate([], '2026-12-28')!.date, gate([], '2026-12-28')!.ahead], ['2027-01-01', true]);
  assert.equal(gate([], '2026-12-28', false)!.date, '2026-12-30', '화면의 다음 관문 줄은 가까운 것부터');
  assert.equal(gate([1, 2], '2026-12-31')!.ahead, undefined, '승부처만 남았으면 다음은');
  const o = { headline: '12월 수출', events, results: { '2': { headline: '산업활동 0.8% 증가', short: '0.8% 증가' } } } as unknown as Outlook;
  const g = gate([2], '2026-12-30')!;
  assert.match(weekLinePrompt(o, [], '2026-12-30T01:00:00Z', g), /승부처는/);
  assert.match(fallbackWeekLine(o, g, '2026-12-30')!, /, 승부처는 1일/);
});
