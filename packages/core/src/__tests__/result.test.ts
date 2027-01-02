import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanResult, cleanWatchResult, eventPushName, followable, keywordOr, nextResultLine, resultPrompt, resultPushBody, resultPushMessage, resultPushTitle, resultScore, resultTitle, resultTargets, resultTimeLabel, titleHits,
  watchResultPrompt, watchWindow, WATCH_DAYS, type ResultArticle,
} from '../result';

const articles: ResultArticle[] = [
  { ref: 'N1', outlet: '연합뉴스', title: '국회, 818조 원 예산안 본회의 통과', url: 'https://example.com/1', at: '2026-12-02T14:40:00Z', text: '국회는 2일 밤 본회의를 열어 818조2천억원 규모의 2027년도 예산안을 통과시켰다. 미래대응기금은 150조원으로 줄었다.' },
  { ref: 'N2', outlet: '뉴시스', title: '예산안 처리 앞두고 막판 협상', url: 'https://example.com/2', at: '2026-12-02T05:00:00Z', text: '여야가 막판 협상 중이다.' },
];
const SOURCE = `[일정] 12월 2일(수) · 예산안 처리 시한\nS1 막판 합의로 처리되면 — 집행 불확실성이 줄어요.\nS2 합의 없이 시한을 넘기면 — 불확실성이 커져요.\n${articles.map((a) => `${a.title}\n${a.text}`).join('\n')}`;

test('결과 찾을 일정: 결과가 없는 일정(딥리서치 여부 상관없이), 그날 또는 다음 날 18시 전', () => {
  const events = [{ date: '2026-12-02' }, { date: '2026-12-01' }, { date: '2026-12-04' }];
  const have = { deep: { 0: {}, 1: {}, 2: {} }, results: {} };
  assert.deepEqual(resultTargets(events, have, '2026-12-02', 9, '2026-12-01'), [0, 1]);
  assert.deepEqual(resultTargets(events, have, '2026-12-02', 18, '2026-12-01'), [0]); // 어제 일정은 18시까지
  assert.deepEqual(resultTargets(events, { deep: { 0: {} }, results: { 0: {} } }, '2026-12-02', 9, '2026-12-01'), [1]); // 이미 결과(0)는 빼고
  // 2026-12-04부터 딥리서치가 없는 일정도 본다(증안펀드처럼 결과가 비었다)
  assert.deepEqual(resultTargets(events, { deep: { 2: {} } }, '2026-12-02', 9, '2026-12-01'), [0, 1]);
  assert.deepEqual(resultTargets(events, { deep: {} }, '2026-12-02', 9, '2026-12-01', new Set([0])), [0, 1]);
  assert.deepEqual(resultTargets(events, { deep: {}, results: { 0: {}, 1: {} } }, '2026-12-02', 9, '2026-12-01', new Set([0])), []);
});

test('결과 알림을 걸 수 있는 일정: 결과가 아직이고 일정 날이 안 지났거나 다음 날 18시 전', () => {
  assert.equal(followable({ date: '2026-12-03' }, false, '2026-12-02', 9, '2026-12-01'), true);
  assert.equal(followable({ date: '2026-12-02' }, false, '2026-12-02', 23, '2026-12-01'), true);
  assert.equal(followable({ date: '2026-12-01' }, false, '2026-12-02', 17, '2026-12-01'), true);
  assert.equal(followable({ date: '2026-12-01' }, false, '2026-12-02', 18, '2026-12-01'), false);
  assert.equal(followable({ date: '2026-12-03' }, true, '2026-12-02', 9, '2026-12-01'), false);
});

test('검색어는 띄어쓰기와 관계없이 찾는다(2026-12-01 젠슨황청문회로 기사 0건)', () => {
  assert.equal(titleHits('젠슨 황 엔비디아 CEO 비공개 청문회', ['젠슨황']), true);
  assert.equal(titleHits('젠슨황 美하원 청문회 정보委 제외', ['젠슨 황']), true);
  assert.equal(titleHits('국회 예산안 처리', ['고용보고서']), false);
  // DB 조건은 색인을 타는 ilike OR(2026-12-04, 정규식은 표를 다 훑어 8초 제한에 끊겼다)
  assert.equal(keywordOr('젠슨 황'), 'title.ilike."%젠슨황%",title.ilike."%젠 슨황%",title.ilike."%젠슨 황%"');
  assert.equal(keywordOr('S&P(500)')?.split(',').length, 8);
  assert.match(keywordOr('S&P(500)')!, /^title\.ilike\."%S&P\(500\)%"/);
  assert.equal(keywordOr('50%_"성장'), keywordOr('50성장'));
  assert.equal(keywordOr('황'), null);
  assert.equal(keywordOr('가나다라마바사아자차카타파하')?.split(',').length, 1);
});

test('확인거리 결과 찾을 때: 예정일이면 그날 0시~다음 날 18시, 없으면 지금부터 7일', () => {
  const now = new Date('2026-12-01T09:00:00Z');
  const w = watchWindow('2026-12-03', now);
  assert.equal(w.since.toISOString(), '2026-12-02T15:00:00.000Z');
  assert.equal(w.until.toISOString(), '2026-12-04T09:00:00.000Z');
  const none = watchWindow(null, now);
  assert.equal(none.since.toISOString(), now.toISOString());
  assert.equal(none.until.getTime() - now.getTime(), WATCH_DAYS * 86_400_000);
  // 예정일이 이미 지났으면 지금부터 7일
  assert.equal(watchWindow('2026-11-20', now).since.toISOString(), now.toISOString());
});

test('확인거리 결과 다듬기와 알림 본문', () => {
  const at = '2026-12-02T14:50:00Z';
  const prompt = watchResultPrompt('국회 예산안 처리 여부', '2026-12-02', articles, at);
  assert.match(prompt, /\[확인거리\] 국회 예산안 처리 여부 \(예정일 12월 2일/);
  const input = { source: prompt, articles, model: 'm', at };
  assert.equal(cleanWatchResult({ decided: false, headline: '', refs: [] }, input), null);
  const r = cleanWatchResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 본회의에서 통과시켰어요', refs: ['N1'] }, input)!;
  assert.equal(r.scenario, null);
  assert.equal(r.meaning, '');
  assert.equal(r.sources[0]!.outlet, '연합뉴스');
  // 기사에 없는 숫자는 버린다
  assert.equal(cleanWatchResult({ decided: true, headline: '국회가 900조 원 규모 예산안을 본회의에서 통과시켰어요', refs: ['N1'] }, input), null);
  // 확인거리 알림: 제목은 그 확인거리, 본문은 결과 한 줄
  assert.equal(resultPushTitle('국회 예산안 처리 여부'), '국회 예산안 처리 여부, 결과 나왔다');
  assert.equal(resultPushBody(r), '국회가 818조 2천억 원 규모 예산안을 본회의에서 통과시켰다');
  // 긴 확인거리는 24자 안쪽으로 줄인다
  // (2026-12-09부터 '…' 앞 띄어쓰기는 뗀다)
  assert.equal(resultPushTitle('아주 긴 확인거리 글이 서른 글자를 훌쩍 넘어서 이어지는 경우에는 줄여요.'), '아주 긴 확인거리 글이 서른 글자를 훌쩍…, 결과 나왔다');
});

test('결과를 알리는 제목을 먼저, 예정·앞두고는 뒤로', () => {
  assert.ok(resultScore('국회, 818조 원 예산안 본회의 통과') > resultScore('예산안 처리 앞두고 막판 협상'));
  assert.equal(resultScore('미국 11월 고용 12만 명 증가'), 2);
});

test('결과 다듬기: 결과가 아니면 null, 숫자는 기사에 있는 것만, 시나리오 번호는 차례로', () => {
  const at = '2026-12-02T14:50:00Z';
  const base = { source: SOURCE, articles, scenarios: 2, model: 'm', at };
  assert.equal(cleanResult({ decided: false, headline: '', scenario: '', meaning: '', refs: [] }, base), null);
  const r = cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 본회의에서 통과시켰어요', scenario: 'S1', meaning: '미리 본 합의 처리 시나리오대로 집행 불확실성이 줄어드는 쪽에 무게가 실려요. 기금은 150조 원으로 줄었어요.', refs: ['N1', 'N9'] }, base)!;
  assert.equal(r.scenario, 0);
  assert.equal(r.sources.length, 1);
  assert.equal(r.sources[0]!.date, '2026-12-02');
  // 기사에 없는 숫자(820조)는 결과 줄째 버린다
  assert.equal(cleanResult({ decided: true, headline: '국회가 830조 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: ['N1'] }, base), null);
  // 근거 기사가 없으면 버린다
  assert.equal(cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: [] }, base), null);
  // 뜻 문장에 단정이 있으면 뜻만 비운다
  const r2 = cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S3', meaning: '이제 코스피는 반드시 오를 거예요. 확실해요 정말로 그래요 믿어도 돼요.', refs: ['N1'] }, base)!;
  assert.equal(r2.meaning, '');
  assert.equal(r2.scenario, null); // 없는 시나리오 번호
});

test('결과 형광펜: 뜻 문장 안의 구절만, 뜻을 비우면 구절도 없다(2026-12-07)', () => {
  const base = { source: SOURCE, articles, scenarios: 2, model: 'm', at: '2026-12-02T14:50:00Z' };
  const headline = '국회가 818조 2천억 원 규모 예산안을 본회의에서 통과시켰어요';
  const meaning = '미리 본 합의 처리 시나리오대로 집행 불확실성이 줄어드는 쪽에 무게가 실려요.';
  assert.equal(cleanResult({ decided: true, headline, scenario: 'S1', meaning, mark: '집행 불확실성이 줄어드는 쪽', refs: ['N1'] }, base)!.mark, '집행 불확실성이 줄어드는 쪽');
  assert.equal(cleanResult({ decided: true, headline, scenario: 'S1', meaning, mark: '뜻 문장에 없는 구절이에요', refs: ['N1'] }, base)!.mark, undefined);
  const bad = cleanResult({ decided: true, headline, scenario: 'S1', meaning: '이제 코스피는 반드시 오를 거예요. 확실해요 정말로 그래요 믿어도 돼요.', mark: '코스피는 반드시 오를 거예요', refs: ['N1'] }, base)!;
  assert.equal(bad.meaning, '');
  assert.equal('mark' in bad, false);
});

test('의견 꼭지(사설·칼럼·노트)는 결과의 근거가 아니다', async () => {
  const { opinionPiece } = await import('../result');
  assert.ok(opinionPiece('[디깅노트] 증안펀드 증액론…금융지주의 자본은 화수분인가'));
  assert.ok(opinionPiece('[사설] 예산안 처리, 시한은 지켰지만'));
  assert.ok(opinionPiece('【기자수첩】 협상장의 하루'));
  assert.ok(!opinionPiece('[속보] 825조 원 예산안 본회의 통과'));
  assert.ok(!opinionPiece('[머니버스] 증안펀드 훈풍 타고 돌아온 외국인들'));
  assert.ok(!opinionPiece('국회, 예산안 처리…사설 경호 논란은 별개'));
  const at = '2026-12-02T14:50:00Z';
  const column = [{ ...articles[0]!, ref: 'N1', title: '[데스크칼럼] 818조 2천억 원 예산안을 보며' }];
  assert.equal(cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: ['N1'] }, { source: SOURCE, articles: column, scenarios: 2, model: 'm', at }), null);
  // 보도 기사와 함께 들어도 의견 꼭지를 근거로 들었으면 결과째 버린다
  const mixed = [...column, { ...articles[0]!, ref: 'N2' }];
  assert.equal(cleanResult({ decided: true, headline: '국회가 818조 2천억 원 규모 예산안을 통과시켰어요', scenario: 'S1', meaning: '', refs: ['N1', 'N2'] }, { source: SOURCE, articles: mixed, scenarios: 2, model: 'm', at }), null);
});

test('알림 제목·본문과 시각', () => {
  // 제목에 무엇의 결과인지(일정 제목 쉼표 앞), 본문은 결과 한 줄(2026-12-02 '결과가 나왔어요'는 단조롭다)
  assert.equal(resultPushTitle(eventPushName({ title: '예산안 처리 시한, 162조 원 기금 신설 갈등의 결론' })), '예산안 처리 시한, 결과 나왔다');
  assert.equal(resultPushBody({ headline: '국회가 예산안을 통과시켰어요' }), '국회가 예산안을 통과시켰다');
  // 이름 끝의 '결과'는 겹치지 않게 뗀다
  assert.equal(resultPushTitle('FOMC 금리 결정 결과'), 'FOMC 금리 결정, 결과 나왔다');
  assert.equal(resultPushBody({ headline: '가'.repeat(100) }).length, 90);
  assert.equal(resultTimeLabel('2026-12-02T14:40:00Z'), '12월 2일 오후 11시 40분');
  assert.equal(resultTimeLabel('2026-12-02T03:00:00Z'), '12월 2일 낮 12시');
  const p = resultPrompt({ date: '2026-12-02', title: '예산안 처리 시한' }, { scenarios: [{ when: '합의되면', then: '줄어요.' }], checks: [{ what: '기금 규모', now: '162.3조 원', why: 'x' }] }, articles, '2026-12-02T14:50:00Z');
  assert.match(p, /S1 합의되면 — 줄어요\./);
  assert.match(p, /기금 규모 \(지금 162\.3조 원\)/);
  assert.match(p, /N1 연합뉴스 · 12월 2일 오후 11시 40분 · 국회, 818조 원/);
});

test('진행 중 기사 제목은 결과 점수가 낮다, 이번 주 한 줄 다듬기(2026-12-04)', async () => {
  const { cleanWeekLine, weekLinePrompt } = await import('../result');
  assert.ok(resultScore('여야, 예산안 합의 불발… 협상 이어가') < resultScore('국회, 818조 원 예산안 본회의 통과'));
  const o = {
    headline: '미국 고용과 증안펀드가 코스피 5,000선 회복을 가를 숫자예요',
    events: [{ date: '2026-12-02', title: '예산안 처리 시한' }, { date: '2026-12-04', title: '미국 11월 고용보고서' }] as never,
    results: { 0: { headline: '2일 밤 본회의에서 825조 원 예산안이 통과됐어요' } } as never,
  };
  const prompt = weekLinePrompt(o, ['- kospi 코스피: 4,915.68 → 5,518.27 (▲ 12.3%)'], '2026-12-04T01:00:00Z');
  assert.match(prompt, /\[처음 한 줄\] 미국 고용과/);
  assert.match(prompt, /예산안 처리 시한 → \[결과\] 2일 밤/);
  assert.equal(cleanWeekLine({ headline: '5,000선 뚫었다, 남은 관문은 오늘 밤 미국 고용' }, prompt), '5,000선 뚫었다, 남은 관문은 오늘 밤 미국 고용');
  // 해요체 문장은 헤드라인이 아니다(2026-12-19)
  assert.equal(cleanWeekLine({ headline: '5,000선은 넘었고, 남은 관문은 오늘 밤 미국 고용이에요' }, prompt), null);
  // 자료에 없는 숫자·너무 짧은 글은 버린다
  assert.equal(cleanWeekLine({ headline: '코스피 6,000선을 향해 가는 한 주예요' }, prompt), null);
  assert.equal(cleanWeekLine({ headline: '짧아요' }, prompt), null);
});

test('혜택 보기 마지막 카드의 다음 결과 알림 한 줄: 오늘·내일·그 뒤는 날짜, 이름은 제목 쉼표 앞(2026-12-09)', () => {
  const today = '2026-12-09';
  assert.equal(nextResultLine({ title: '미국 FOMC, 최근 0.25%p 인상 뒤 선택', date: '2026-12-10' }, today), '내일 미국 FOMC 결과가 나오면 바로 알려 드려요');
  assert.equal(nextResultLine({ title: '엔비디아 보고서, 내부통제 결함 여파 가늠', date: '2026-12-09' }, today), '오늘 엔비디아 보고서 결과가 나오면 바로 알려 드려요');
  assert.equal(nextResultLine({ title: '경상수지·GDP 발표, 사상 최대 수출', date: '2026-12-11' }, today), '12월 11일 경상수지·GDP 발표 결과가 나오면 바로 알려 드려요');
  // 이름 끝 '결과'는 겹치지 않게 뗀다
  assert.equal(nextResultLine({ title: '금통위 결과', date: '2026-12-10' }, today), '내일 금통위 결과가 나오면 바로 알려 드려요');
});

test('결과 알림 줄(2026-12-25 점검): 숫자와 예상 대비가 든 줄이면 제목, 본문은 뜻 한 줄. 숫자 없는 줄·해요체·자료에 없는 숫자는 버린다', () => {
  const at = '2026-12-02T14:50:00Z';
  const base = { source: SOURCE, articles, scenarios: 2, model: 'm', at };
  const raw = { decided: true, headline: '국회, 818조 2천억 원 규모 2027년도 예산안 본회의 통과', scenario: 'S1', meaning: '집행 불확실성 감소 쪽에 무게. 기금은 150조 원으로 축소.', refs: ['N1'] };
  assert.equal(cleanResult({ ...raw, push: '예산안 818조 원 국회 통과' }, base)!.push, '예산안 818조 원 국회 통과');
  // 결과 한 줄에 숫자가 있는데 알림 줄에 없으면 버린다. 통과·무산·의사록처럼 결정이 결과면 숫자 없이도 받는다(2027-01-02)
  assert.equal(cleanResult({ ...raw, push: '예산안 규모 예상대로 감소' }, base)!.push, undefined);
  assert.equal(cleanResult({ ...raw, push: '예산안 국회 본회의 통과' }, base)!.push, '예산안 국회 본회의 통과');
  assert.equal(cleanResult({ ...raw, push: '예산안 818조 원 통과됐어요' }, base)!.push, undefined);
  assert.equal(cleanResult({ ...raw, push: '예산안 900조 원 국회 통과' }, base)!.push, undefined);
  assert.equal(cleanResult({ ...raw, push: '예산안 818조 원 통과…' }, base)!.push, undefined);
  // 지표 둘을 묶은 일정은 시장 예상을 두지 않는다
  assert.equal(cleanResult({ ...raw, expected: '818조 원' }, { ...base, expect: '818조 원', combined: true })!.expected, undefined);

  const msg = resultPushMessage('예산안 처리 시한', { headline: '국회, 818조 2천억 원 규모 2027년도 예산안 본회의 통과', push: '예산안 818조 원 국회 통과', meaning: '집행 불확실성 감소 쪽에 무게. 기금은 150조 원으로 축소.', mark: '집행 불확실성 감소' });
  assert.deepEqual(msg, { title: '예산안 818조 원 국회 통과', body: '집행 불확실성 감소 쪽에 무게' });
  // 알림 줄이 없으면 결과 한 줄에서(2027-01-02, 전엔 '미국 생산자물가, 예상대로 하락했다'·'미국 GDP·PCE, 결과 나왔다')
  assert.deepEqual(resultPushMessage('미국 생산자물가', { headline: '미국 11월 생산자물가 전월 대비 0.1% 하락, 예상대로', call: '예상대로 하락했어요', meaning: '물가 경계 완화 쪽에 무게.' }), {
    title: '미국 11월 생산자물가 0.1% 하락, 예상대로',
    body: '물가 경계 완화 쪽에 무게',
  });
  assert.deepEqual(resultPushMessage('미국 GDP·PCE', { headline: '미국 3분기 GDP 확정치 4.3%로 시장 전망 부합', meaning: '' }), { title: '미국 3분기 GDP 확정치 4.3%로 시장 전망 부합', body: '' });
});

test('결과가 든 알림 제목(2027-01-02): 이름 + 화면 결과 제목, 없으면 결과 한 줄의 앞마디, 그것도 안 되면 예전 꼴', () => {
  // 12-31 운영: 둘 다 '…, 결과 나왔다'로 갔다
  assert.deepEqual(
    resultPushMessage('미국 FOMC 의사록', { headline: 'FOMC 의사록, 거의 전원이 추가 인상 지지…0.5%p 인상 언급', meaning: '추가 인상에 거의 뜻을 모은 만큼, 연준이 다음 회의에서도 금리를 올릴 가능성이 커졌습니다. 다만 실제 결정은 아닙니다.', mark: '금리를 올릴 가능성이 커졌습니다' }),
    { title: 'FOMC 의사록, 거의 전원이 추가 인상 지지', body: '추가 인상에 거의 뜻을 모은 만큼, 연준이 다음 회의에서도 금리를 올릴 가능성이 커졌다' },
  );
  assert.deepEqual(
    resultPushMessage('한국 12월 소비자물가', { headline: '한국 12월 소비자물가 2.9% 상승', short: '2.9% 상승, 11월보다 소폭 반등', meaning: '물가 오름세가 다시 커지면서 금리를 더 올릴 걱정도 커질 수 있습니다.' }),
    { title: '한국 12월 소비자물가 2.9% 상승', body: '물가 오름세가 다시 커지면서 금리를 더 올릴 걱정도 커질 수 있다' },
  );
  // 길면 견준 때를 빼고 예상 대비를 남긴다
  assert.equal(resultTitle('미국 생산자물가', { headline: '미국 11월 생산자물가 전월 대비 0.1% 하락, 예상대로', short: '전월 대비 0.1% 하락, 예상대로' }), '미국 생산자물가 0.1% 하락, 예상대로');
  // 지표가 아닌 이름은 쉼표로 잇는다
  assert.equal(resultTitle('일본은행 금융정책회의', { headline: '일본은행, 예상대로 기준금리 1.5%로 인상', short: '1.5%로 인상, 예상대로' }), '일본은행 금융정책회의, 1.5%로 인상');
  // 이름과 겹치는 말이 든 결과 제목은 두 번 말하게 되니 결과 한 줄에서
  assert.equal(resultTitle('미국 GDP·PCE', { headline: '미국 11월 근원 PCE 전월 대비 0.2% 상승, 예상대로', short: '근원 PCE 0.2% 상승, 예상대로' }), '미국 11월 근원 PCE 0.2% 상승, 예상대로');
  // 무엇의 결과인지 모르는 마디, 결과가 없는 마디, 존댓말 결과(12-19 이전)는 쓰지 않는다
  assert.equal(resultTitle('코스닥 4곳 상장', { headline: '제논, 코스닥 상장 첫날 공모가 대비 장 초반 158.75% 상승' }), null);
  assert.equal(resultTitle('예산안 처리 시한', { headline: '국회, 2027년도 예산안 본회의 처리' }), null);
  assert.equal(resultTitle('미국 CPI', { headline: '미국 11월 CPI가 2.7% 올랐어요' }), null);
  // 줄여도 숫자는 남긴다(2027-01-02 검토: '미국 소비자물가 예상보다 낮게'만으로는 얼마인지 모른다)
  assert.match(resultTitle('미국 12월 소비자물가', { headline: '미국 12월 소비자물가 2.7% 상승, 예상보다 낮게', short: '예상보다 낮게, 전년 대비 2.7% 상승' })!, /2\.7%/);
  // 이름과 다른 낱말로 온 같은 결과(FOMC와 연준)
  assert.equal(resultTitle('미국 FOMC', { headline: '연준, 예상대로 기준금리 4.00~4.25%로 인상' }), '연준, 예상대로 기준금리 4.00~4.25%로 인상');
  // 결과를 말하지 않는 낱말: 확정치·연기금·지지부진
  for (const headline of ['한국 3분기 GDP 확정치 발표', '연기금, 국내 주식 비중 논의', '한미 협상 지지부진한 흐름']) assert.equal(resultTitle(headline.split(/[,\s]/)[0]!, { headline }), null, headline);
  assert.equal(resultPushMessage('코스닥 4곳 상장', { headline: '제논, 코스닥 상장 첫날 공모가 대비 장 초반 158.75% 상승' }).title, '코스닥 4곳 상장, 결과 나왔다');
});

test('같은 결과를 두 번 보내지 않기: 결과가 든 제목도 그 일정인지 안다(2027-01-02)', async () => {
  const { toldResult } = await import('../same-story');
  for (const [title, name] of [
    ['한국 수출 전년 대비 103.5% 증가', '한국 12월 수출'],
    ['한국 산업활동 0.6% 증가', '한국 11월 산업활동'],
    ['미국 3분기 GDP 확정치 4.3%로 시장 전망 부합', '미국 GDP·PCE'],
    ['연준, 예상대로 기준금리 4.00~4.25%로 인상', '미국 FOMC'],
    ['FOMC 의사록, 거의 전원이 추가 인상 지지', '미국 FOMC 의사록'],
    ['미국 소매판매, 예상대로 보합을 기록했다', '미국 소매판매'],
    ['미국 FOMC, 결과 나왔다', '다음 주 미 연준 금리 결정'],
  ] as const) assert.equal(toldResult(title, name), true, `${title} / ${name}`);
  for (const [title, name] of [
    ['한국 12월 소비자물가 2.9% 상승', '미국 소비자물가'],
    ['한국 12월 소비자물가 2.9% 상승', '한국 12월 수출'],
    ['미국 생산자물가 0.1% 하락, 예상대로', '미국 소비자물가'],
    ['연준, 예상대로 기준금리 4.00~4.25%로 인상', '한국은행 금통위'],
    ['예산안 국회 본회의 통과', '미국 고용보고서'],
    // 2027-01-02 검토: 비슷해 보여도 따로 나오는 발표. 같다고 보면 그 결과 알림이 빠진다
    ['연준, 기준금리 4.00% 동결', '미국 국채 금리'],
    ['한국 12월 1~10일 수출 16.9% 증가', '한국 12월 수출'],
    ['미국 12월 ADP 민간고용 4만 명 증가', '미국 12월 고용보고서'],
  ] as const) assert.equal(toldResult(title, name), false, `${title} / ${name}`);
});

test('여러 결과 가운데 앞세울 것(2027-01-02): 예상과 다른 큰 일정, 예상과 다른 일정, 큰 일정 차례', async () => {
  const { resultRank } = await import('../result');
  const rank = (title: string, headline: string) => resultRank({ title }, { headline });
  assert.equal(rank('미국 고용보고서, 일자리', '미국 12월 비농업 일자리 6천 명 감소, 예상과 달리'), 3);
  assert.equal(rank('미국 소매판매, 소비', '미국 11월 소매판매 0.9% 감소, 예상 밖'), 2);
  assert.equal(rank('미국 FOMC, 금리 결정', '연준, 예상대로 기준금리 인상'), 1);
  assert.equal(rank('미국 생산자물가, 물가', '미국 11월 생산자물가 0.1% 하락, 예상대로'), 0);
  // 기사 제목 꼴로 온 '예상과 다르다'
  for (const h of ['소매판매 예상밖 감소', '소매판매 0.5% 증가, 예상치 0.3% 상회', '소매판매, 시장 전망 크게 웃돌아', '소매판매 깜짝 증가']) assert.equal(rank('미국 소매판매', h), 2, h);
  for (const h of ['소매판매 예상대로 보합', '소매판매, 시장 전망 부합']) assert.equal(rank('미국 소매판매', h), 0, h);
});
