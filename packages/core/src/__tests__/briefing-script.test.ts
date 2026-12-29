import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexPeriod } from '../index-period';
import { withMoves, scriptGround, sentencesOf, anchorFull, briefingEditPrompt, briefingScriptPrompt, briefingScriptSystem, carryMarks, carryNoteText, cleanBriefingScript, firstDayOf, fixScriptPeriods, headlineFlow, heldSentences, HOLLOW_CLOSE, judgeIssues, keepSentences, opensElsewhere, PREVIEW_TAIL, previewOf, previewSpeech, reopenNote, sameAmounts, type ScriptCarry, scriptSentenceOk, specSentences, spokenNumbers, spokenRanges, spokenZero, tidyJoins, unsaidCarry, withClose, withoutCall, withoutHollow, withUsDay } from '../briefing-script';

test('앵커 브리핑 끝까지: Premium은 늘, Free는 출근길만(2026-12-25)', () => {
  assert.equal(anchorFull(true, 'pm'), true);
  assert.equal(anchorFull(true, 'am'), true);
  assert.equal(anchorFull(false, 'am'), true);
  assert.equal(anchorFull(false, null), true);
  assert.equal(anchorFull(false, 'pm'), false);
  // 가입 첫날은 Free 퇴근길도 끝까지(2026-12-25 온보딩 점검)
  assert.equal(anchorFull(false, 'pm', true), true);
});

test('가입 첫날: 24시간 안만', () => {
  const t = Date.parse('2026-12-25T10:00:00Z');
  assert.equal(firstDayOf(t, t + 3600_000), true);
  assert.equal(firstDayOf(t, t + 24 * 3600_000 - 1), true);
  assert.equal(firstDayOf(t, t + 24 * 3600_000), false);
  assert.equal(firstDayOf(t, t - 1000), false);
  assert.equal(firstDayOf(Number.NaN, t), false);
});

test('미리 듣기: 첫머리를 문장 단위로 230자 안쪽까지(2026-12-05)', () => {
  const script = [
    '12월 2일 수요일 출근길 경제 브리핑입니다. 오늘은 AI 관련주의 주가수익비율이 낮아졌다고 해서 저평가를 단정하기 어렵다는 점과 엔비디아의 칩 관리 강화, 건설 현장의 자동화 흐름을 짚어보겠습니다.',
    '엔비디아의 향후 12개월 예상 주가수익비율은 연초 25배에서 9.8배로 낮아졌습니다. 하지만 빅테크의 AI 설비투자가 이어질지, 데이터센터 공급이 수요를 웃돌지는 여전히 불확실해 저평가로 단정하기 어렵다는 분석입니다.',
    '지금까지 출근길 경제 브리핑이었습니다.',
  ];
  const p = previewOf(script);
  const total = p.join(' ').length;
  assert.ok(total <= 230 && total >= 100, String(total));
  assert.equal(p[0], script[0]);
  assert.ok(p.join(' ').endsWith('다.'));
  // 짧은 첫 문단이면 다음 문단 문장까지
  assert.equal(previewOf(['짧은 첫 문장입니다.', '둘째 문단 첫 문장입니다. 둘째 문장입니다.']).length, 2);
});

test('천을 쓴 금액을 같은 값으로(2026-12-05)', () => {
  assert.equal(sameAmounts('8천50만 달러'), '8,050만 달러');
  assert.equal(sameAmounts('1조 2천억 원'), '1조 2,000억 원');
  assert.equal(sameAmounts('2천 명'), '2천 명');
});

test('원고 검사 답 고르기: 문단 번호 안·문장·문제가 있는 것만, 여섯 개까지', () => {
  const raw = { ok: false, issues: [
    { paragraph: 1, sentence: '싸 보이는 숫자만으로', problem: '구어' },
    { paragraph: 9, sentence: '없는 문단', problem: '번호 밖' },
    { paragraph: 2, sentence: '', problem: '빈 문장' },
    { paragraph: 2, sentence: '실업률은 4.0%였습니다', problem: '자료와 다른 숫자' },
  ] };
  assert.deepEqual(judgeIssues(raw, 3).map((x) => x.paragraph), [1, 2]);
  assert.deepEqual(judgeIssues({ ok: true, issues: [] }, 3), []);
  assert.deepEqual(judgeIssues(null, 3), []);
});

test('다듬기 입력: 짚은 곳이 있으면 [고칠 곳]을 붙인다', () => {
  assert.equal(briefingEditPrompt(['가.', '나.']), '[원고]\n가.\n\n나.');
  const withIssues = briefingEditPrompt(['가.'], [{ paragraph: 1, sentence: '가.', problem: '어색함' }]);
  assert.ok(withIssues.includes('[고칠 곳]'));
  assert.ok(withIssues.includes("1문단 '가.': 어색함"));
});

test('Free 미리 듣기 음성은 첫머리 뒤에 앵커 끝 한 마디(화면 원고는 첫머리만)', () => {
  const script = ['12월 7일 출근길 경제 브리핑입니다. 코스피가 2% 올랐습니다.', '환율은 1,380원대로 내려왔습니다.'];
  const speech = previewSpeech(script);
  assert.deepEqual(speech.slice(0, -1), previewOf(script));
  assert.equal(speech.at(-1), PREVIEW_TAIL);
  assert.match(PREVIEW_TAIL, /습니다\.$/);
});

test('귀로 듣는 숫자 세기: 날짜는 빼고, 한 금액은 하나로(2026-12-09)', () => {
  assert.equal(spokenNumbers('12월 9일 수요일 출근길 경제 브리핑입니다.'), 0);
  assert.equal(spokenNumbers('개발자들이 2027년 1월 말까지, 7일 공시했고'), 0);
  assert.equal(spokenNumbers('10월 경상수지는 503억 6,000만달러 흑자로'), 1);
  assert.equal(spokenNumbers('비트코인은 오전 4시 59분 기준 4만7,667달러로 2.08% 올랐습니다.'), 4);
  assert.equal(spokenNumbers('3일간 이어졌습니다'), 1);
});

test('원고 숫자 검사: 반올림해 말한 값은 받고, 뜻이 바뀌는 반올림·없는 값은 그 문장을 뺀다(2026-12-09)', () => {
  const source = '[브리핑]\n이슈 1: 경상수지\n사실: 10월 경상수지는 503억 6,000만달러 흑자, 비트코인 ETF 13억 8,000만달러 순유출, 비트코인 2.08% 상승, 거래량 27.07% 증가, 물가 4.5% 상승';
  const head = '12월 9일 수요일 출근길 경제 브리핑입니다. 경상수지가 큰 폭의 흑자를 냈습니다.';
  const close = '지금까지 출근길 경제 브리핑이었습니다. 내일 다시 찾아뵙겠습니다.';
  // 원고는 300자 넘어야 받으니 숫자 없는 문단으로 채운다
  const filler = '수출이 이어지면서 흑자 폭이 커졌다는 분석입니다. 다만 업계에서는 반도체 한 품목에 기대는 흐름이 길어질수록 다른 품목의 부진이 가려질 수 있다는 관측도 나옵니다. 정부는 수출 품목을 넓히는 방안을 함께 살피겠다고 밝혔습니다. 시장은 다음 달 발표에서 이 흐름이 이어질지 지켜보고 있습니다.';
  const run = (body: string) => cleanBriefingScript({ paragraphs: [head, body, filler, filler, close] }, source)?.[1] ?? '';
  assert.equal(run('경상수지는 약 504억 달러 흑자를 기록했습니다.'), '경상수지는 약 504억 달러 흑자를 기록했습니다.');
  assert.equal(run('경상수지는 500억 달러가 넘는 흑자를 기록했습니다.'), '경상수지는 500억 달러가 넘는 흑자를 기록했습니다.');
  assert.equal(run('현물 ETF에서는 약 14억 달러가 빠져나갔습니다.'), '현물 ETF에서는 약 14억 달러가 빠져나갔습니다.');
  assert.equal(run('비트코인은 약 2% 올랐고, 거래량은 약 27% 늘었습니다.'), '비트코인은 약 2% 올랐고, 거래량은 약 27% 늘었습니다.');
  // 4.5%를 5%로(11% 차이), 자료에 없는 600억은 그 문장을 뺀다
  assert.equal(run('물가는 5% 올랐습니다. 경상수지는 약 504억 달러 흑자였습니다.'), '경상수지는 약 504억 달러 흑자였습니다.');
  assert.equal(run('경상수지는 600억 달러 흑자였습니다. 반도체가 흑자를 이끌었다는 분석입니다.'), '반도체가 흑자를 이끌었다는 분석입니다.');
});

test('자금 한 줄: 재료에 있으면 원고에 그대로 남고, 없으면 재료에도 없다(2026-12-09)', () => {
  const fund = '최근 한 달 사이 기준금리 인상분이 변동금리에 그대로 붙는다고 보면, 3억 원을 빌린 경우 한 달 이자가 약 6만 3,000원 늘어나는 셈입니다.';
  const input = {
    dateLabel: '12월 9일 수요일',
    slotLabel: '출근길',
    headline: '',
    issues: [{ title: '기준금리 인상', fact: '한국은행이 기준금리를 3.25%로 올렸다.', fund }, { title: '수출 증가', fact: '수출이 늘었다.' }],
    items: [{ title: '기준금리 인상', short: '한국은행이 기준금리를 0.25%포인트 올렸다.', body: [] }],
  };
  const source = briefingScriptPrompt(input);
  assert.equal(source.split('자금 한 줄:').length, 2);
  assert.ok(source.includes(`자금 한 줄: ${fund}`));
  assert.ok(!briefingScriptPrompt({ ...input, issues: input.issues.map(({ fund: _f, ...f }) => f) }).includes('자금 한 줄'));
  assert.match(briefingScriptSystem(), /'자금 한 줄'이 있으면 그 이슈 문단의 마지막 문장으로 글자 그대로/);
  // 재료에 있는 숫자라 숫자 검사를 지난다
  const script = cleanBriefingScript(
    {
      paragraphs: [
        '12월 9일 수요일 출근길 경제 브리핑입니다. 한국은행이 기준금리를 올렸습니다.',
        `한국은행이 기준금리를 3.25%로 올렸습니다. 물가가 아직 높다는 판단입니다. ${fund}`,
        '한편 수출은 늘어난 것으로 집계됐습니다. 반도체 수요가 이어진 영향이라는 분석입니다.',
        '이 밖에 정부는 다음 달 물가 대책을 내놓을 계획이라고 합니다. 시장에서는 대책의 범위가 어디까지일지에 관심이 쏠리고 있습니다.',
        '지금까지 출근길 경제 브리핑이었습니다.',
      ],
    },
    source,
  );
  assert.ok(script?.[1]?.endsWith(fund), script?.[1]);
});

test('첫 문단의 주제만 내거는 문장은 빼고 날짜 문장 다음에 바로 사실이 온다(2026-12-26)', () => {
  const source = '[브리핑]\n날짜: 12월 26일 금요일, 출근길\n이슈 1: 나스닥\n사실: 나스닥 2.1% 상승';
  const body = '수출이 이어지면서 흑자 폭이 커졌다는 분석입니다. 다만 업계에서는 반도체 한 품목에 기대는 흐름이 길어질수록 다른 품목의 부진이 가려질 수 있다는 관측도 나옵니다. 정부는 수출 품목을 넓히는 방안을 함께 살피겠다고 밝혔습니다.';
  const run = (head: string) => cleanBriefingScript({ paragraphs: [head, body, body, body, '지금까지 출근길 경제 브리핑이었습니다.'] }, source)?.[0];
  assert.equal(run('12월 26일 금요일 출근길 경제 브리핑입니다. 오늘은 반도체가 핵심입니다.'), '12월 26일 금요일 출근길 경제 브리핑입니다.');
  assert.equal(run('12월 26일 금요일 출근길 경제 브리핑입니다. 금리 인하 기대가 부각되고 있습니다.'), '12월 26일 금요일 출근길 경제 브리핑입니다.');
  assert.equal(run('12월 26일 금요일 출근길 경제 브리핑입니다. 밤사이 나스닥이 2.1% 올랐습니다.'), '12월 26일 금요일 출근길 경제 브리핑입니다. 밤사이 나스닥이 2.1% 올랐습니다.');
  // 첫 문단 말고는 그대로(뒤 문단의 '관건입니다'·'관심이 쏠립니다'는 뜻이 있다)
  assert.match(briefingScriptSystem(), /주제만 내거는 말로 열지 않는다/);
});

test('국내 증시 앞 숫자: 자료에 넣고, 규칙은 장이 열리는 날만 붙인다(2026-12-26)', () => {
  const input = { dateLabel: '12월 24일 목요일', slotLabel: '출근길', headline: '', issues: [], items: [], board: ['미국에 상장된 한국 증시 ETF(+2.19%), 뉴욕 12월 23일 마감 기준'] };
  assert.match(briefingScriptPrompt(input), /\[국내 증시 앞 숫자\]\n- 미국에 상장된 한국 증시 ETF\(\+2\.19%\)/);
  assert.doesNotMatch(briefingScriptPrompt({ ...input, board: [] }), /국내 증시 앞 숫자/);
  assert.match(briefingScriptSystem({ board: true }), /\[국내 증시 앞 숫자\]/);
  assert.doesNotMatch(briefingScriptSystem({ board: true, marketClosed: true }), /\[국내 증시 앞 숫자\]/);
  assert.doesNotMatch(briefingScriptSystem(), /\[국내 증시 앞 숫자\]/);
});

// 2026-12-26 퇴근길 5번째 문단: 회사 이름을 말한 앞 문장이 숫자 검사에 걸려 빠지고 '두 회사의 시가총액은…'만 남았다
test('문장을 빼면 그 문장에 기대는 다음 문장도 같이 뺀다', () => {
  const s = ['삼성전자는 9조 원, 마이크론은 8조 원을 벌었습니다.', '두 회사의 시가총액은 비슷한 수준입니다.', '이는 메모리 가격이 오른 영향입니다.', '한편 유가는 내렸습니다.'];
  const out = keepSentences(s, (x) => !x.includes('9조'));
  assert.deepEqual(out.kept, ['한편 유가는 내렸습니다.']);
  assert.deepEqual(out.held.map((h) => h.leaning), [false, true, true]);
  assert.deepEqual(keepSentences(s, () => true).kept, s);
  // 문단이 가리키는 말로 열면 누구인지 모른다
  assert.deepEqual(keepSentences(s.slice(1), () => true).kept, s.slice(2));
});

test('기대는 말이 아닌 것: 이 밖에·이런 가운데·그 밖에', () => {
  const s = ['숫자 9.', '이 밖에 유가도 내렸습니다.'];
  assert.deepEqual(keepSentences(s, (x) => !x.includes('9')).kept, [s[1]]);
  assert.deepEqual(keepSentences(['숫자 9.', '이런 가운데 환율은 올랐습니다.'], (x) => !x.includes('9')).kept, ['이런 가운데 환율은 올랐습니다.']);
});

test('빠질 문장은 까닭과 함께 돌려줘 고쳐 쓰게 한다', () => {
  const got = heldSentences({ paragraphs: ['12월 26일 토요일 오후 경제 브리핑입니다.', '삼성전자 주가가 77% 올랐습니다. 두 회사의 시가총액은 비슷합니다.'] }, '날짜: 12월 26일 토요일\n삼성전자 주가 5% 상승');
  assert.deepEqual(got.map((h) => h.paragraph), [2, 2]);
  assert.match(got[0]!.problem, /자료에 없는 숫자/);
  assert.match(got[1]!.problem, /이름부터/);
  assert.deepEqual(heldSentences({ paragraphs: ['삼성전자 주가가 5% 올랐습니다.'] }, '삼성전자 주가 5% 상승'), []);
  // 공사 일정(2026-12-27 사용자 '완공이 왜들어가'). 반도체 공장은 둔다
  const build = '현대차그룹은 새만금 데이터센터를 2027년 3월 착공해 2029년 완공하고 서비스를 시작하는 것을 목표로 하고 있습니다.';
  assert.match(heldSentences({ paragraphs: [`투자 규모는 10조 원입니다. ${build}`] }, `10조 원 ${build}`)[0]!.problem, /공사를 언제/);
  assert.deepEqual(heldSentences({ paragraphs: ['SK하이닉스가 내년 용인 반도체 공장을 착공합니다.'] }, ''), []);
});

test('원고의 한 주 등락도 우리 종가로 고친다', () => {
  const sp = indexPeriod('S&P500', [{ day: '2026-12-17', close: 7196.6 }, { day: '2026-12-18', close: 7301.33 }, { day: '2026-12-24', close: 7430.93 }], '2026-12-26')!;
  const out = fixScriptPeriods(['기술주가 되살아나면서 S&P 500은 지난주 7% 상승했습니다. 거래는 한산했습니다.'], [sp]);
  assert.match(out.paragraphs[0]!, /1\.8% 상승했습니다\. 거래는 한산했습니다\.$/);
  assert.equal(out.notes.length, 1);
  assert.deepEqual(fixScriptPeriods(['거래는 한산했습니다.'], [sp]).notes, []);
});

test('받은 자료 이야기는 방송에서 하지 않는다(2026-12-27 연습)', () => {
  const ok = scriptSentenceOk('FOMC 의사록 12월 30일 12월 31일 코스피 0.4% 상승');
  for (const bad of ['연준의 FOMC 의사록 공개일은 자료마다 12월 30일과 31일로 달라 확인이 필요합니다.', '제공된 소식에는 상승 폭이 나오지 않습니다.', '기사별로 숫자가 다릅니다.']) assert.equal(ok(bad), false, bad);
  for (const good of ['보도에 따르면 두 나라가 협상을 이어 가고 있습니다.', '코스피는 0.4% 올랐습니다.', '회사가 낸 자료에서 확인된 내용입니다.']) assert.equal(ok(good), true, good);
  const held = heldSentences({ paragraphs: ['코스피는 0.4% 올랐습니다. 공개일은 자료마다 달라 확인이 필요합니다.'] }, '코스피 0.4% 상승');
  assert.equal(held.length, 1);
  assert.match(held[0]!.problem, /받은 자료 이야기/);
});

test('시장 운영·다음 주 일정: 자료가 있을 때만 규칙과 재료에 들어간다', () => {
  const base = { dateLabel: '12월 27일 일요일', slotLabel: '오후', headline: '', issues: [], items: [] };
  const p = briefingScriptPrompt({ ...base, ops: ['올해 결산배당은 내일 산 주식까지'], ahead: ['12월 31일 목요일 새벽, FOMC 의사록'] });
  assert.match(p, /\[시장 운영\]\n- 올해 결산배당은 내일 산 주식까지\n\[다음 주 일정\]\n- 12월 31일 목요일 새벽, FOMC 의사록\n\[소식\]/);
  assert.doesNotMatch(briefingScriptPrompt(base), /시장 운영|다음 주 일정/);
  assert.match(briefingScriptSystem({ ops: true, ahead: true }), /\[시장 운영\][\s\S]*\[다음 주 일정\]/);
  assert.doesNotMatch(briefingScriptSystem(), /\[시장 운영\]|\[다음 주 일정\]/);
});

test('다음에 볼 것: 날짜가 있는 것이 하나라도 있으면 날짜 없는 것은 주지 않는다', () => {
  const issue = (watch: { text: string; date?: string }[]) => ({ title: '물가', watch });
  const input = (over: object) => ({ dateLabel: '12월 21일 월요일', slotLabel: '출근길', issues: [issue([{ text: '비우량 회사채 지원이 확대될지' }])], items: [], ...over }) as unknown as Parameters<typeof briefingScriptPrompt>[0];
  assert.match(briefingScriptPrompt(input({})), /비우량/);
  assert.doesNotMatch(briefingScriptPrompt(input({ issues: [issue([{ text: '비우량 회사채 지원이 확대될지' }]), issue([{ text: '11월 개인소비지출 물가', date: '12월 23일' }])] })), /비우량/);
  assert.match(briefingScriptPrompt(input({ issues: [issue([{ text: '11월 개인소비지출 물가', date: '12월 23일' }])] })), /다음에 볼 것: 12월 23일 11월/);
  assert.doesNotMatch(briefingScriptPrompt(input({ ops: ['올해 결산배당은 내일 산 주식까지'] })), /비우량/);
  // 회사 안 행사는 날짜가 있어도 볼 것이 아니다(12-21 연습이 '12월 23일 삼성전자 DS 전략회의가 열립니다'로 끝났다)
  assert.doesNotMatch(briefingScriptPrompt(input({ issues: [issue([{ text: '삼성전자 DS 전략회의', date: '12월 23일' }])] })), /전략회의/);
  const soon = briefingScriptPrompt(input({ soon: ['오늘 밤 10시 30분, 미국 GDP'] }));
  assert.match(soon, /\[곧 나올 숫자\]\n- 오늘 밤 10시 30분, 미국 GDP/);
  assert.doesNotMatch(soon, /비우량/);
  assert.match(briefingScriptSystem({ soon: true }), /\[곧 나올 숫자\]/);
  assert.doesNotMatch(briefingScriptSystem({}), /\[곧 나올 숫자\]/);
});

test('내용 없는 끝맺음 문장은 뺀다. 무엇이 어떻게 될지 말한 문장은 둔다(12-24 출근길 연습)', () => {
  for (const s of ['물가와 반도체 관련 정책 결정이 시장에 미칠 영향을 살펴볼 필요가 있습니다.', '연말 물가 흐름을 확인할 지표인 만큼 발표 내용이 주목됩니다.', '앞으로의 흐름을 지켜봐야 합니다.']) assert.ok(HOLLOW_CLOSE.test(s), s);
  for (const s of ['트럼프 대통령이 거부권을 행사할지가 주목됩니다.', '이번 주에는 3.5%를 넘는지 확인할 필요가 있습니다.', '코스피는 이틀 연속 올랐습니다.']) assert.ok(!HOLLOW_CLOSE.test(s), s);
});

test('자료가 천을 섞어 적어도 같은 수면 원고 문장을 버리지 않는다(2026-12-27)', () => {
  const ok = scriptSentenceOk('비트코인은 4만4천619달러에 거래됐다. 휘발유는 L당 2천500원, 배달비는 1만2천원이다. 고용은 5만9천명 늘었다.');
  for (const s of ['비트코인은 4만 4,619달러입니다.', '비트코인은 약 4만 5,000달러입니다.', '휘발유는 2,500원입니다.', '배달비는 1만 2,000원입니다.', '고용은 5만 9,000명 늘었습니다.']) assert.ok(ok(s), s);
  for (const s of ['비트코인은 4만 9,619달러입니다.', '휘발유는 2,900원입니다.', '배달비는 1만 7,000원입니다.', '고용은 7만 9,000명 늘었습니다.']) assert.ok(!ok(s), s);
});

test('퇴근길 원고가 코스피 마감을 한 번도 말하지 않으면 첫 문단 끝에 붙인다(12-17 연습)', () => {
  const close = { line: '코스피 5,153.66(+2.26%, 약 2.3%)', say: '코스피는 약 2.3% 오른 채 마감했습니다.' };
  const input = { dateLabel: '12월 17일 목요일', slotLabel: '퇴근길', headline: '', issues: [], items: [], close };
  assert.match(briefingScriptPrompt(input), /\[오늘 우리 증시 마감\]\n- 코스피 5,153\.66/);
  assert.match(briefingScriptSystem({ close: true }), /\[오늘 우리 증시 마감\]/);
  assert.doesNotMatch(briefingScriptSystem({ close: true, marketClosed: true }), /\[오늘 우리 증시 마감\]/);
  assert.deepEqual(withClose(['인사. 환율이 내렸습니다.', '둘째.'], close), ['인사. 환율이 내렸습니다. 코스피는 약 2.3% 오른 채 마감했습니다.', '둘째.']);
  const said = ['인사.', '국내 증시도 올랐습니다.'];
  assert.equal(withClose(said, close), said);
  assert.equal(withClose(said, undefined), said);
});

test('물결표 범위는 말로 바꿔 문장을 살린다(12-20 연습)', () => {
  assert.equal(spokenRanges('내년 비트코인은 1만~6만 달러로 전망했습니다.'), '내년 비트코인은 1만에서 6만 달러로 전망했습니다.');
  assert.equal(spokenRanges('12월 11~18일 코스닥이 올랐습니다.'), '12월 11일부터 18일까지 코스닥이 올랐습니다.');
  assert.equal(spokenRanges('17~18일까지 회의가 열립니다.'), '17일부터 18일까지 회의가 열립니다.');
  assert.equal(spokenRanges('금리는 3.5~3.75%입니다.'), '금리는 3.5에서 3.75%입니다.');
  assert.equal(spokenRanges('2~3주 뒤 반영됩니다.'), '2에서 3주 뒤 반영됩니다.');
  const source = '맥글론은 내년 비트코인 가격을 1만~6만 달러로 전망했다.';
  assert.ok(scriptSentenceOk(source)(spokenRanges('맥글론은 내년 비트코인 가격을 1만~6만 달러로 전망했습니다.')));
});

test("'0.0%'는 '전월과 같다'로 읽는다(12-20 오후 연습)", () => {
  assert.equal(spokenZero('11월 개인소비지출 물가지수는 전월 대비 0.0%로 예상되는 가운데 발표됩니다.'), '11월 개인소비지출 물가지수는 전월과 같을 것으로 예상되는 가운데 발표됩니다.');
  assert.equal(spokenZero('성장률은 전분기보다 0%일 것으로 전망됩니다.'), '성장률은 전분기와 같을 것으로 전망됩니다.');
  assert.equal(spokenZero('소매판매는 전월 대비 0.0%를 기록했습니다.'), '소매판매는 전월과 같았습니다.');
  assert.equal(spokenZero('전월 대비 0.2%로 예상됩니다.'), '전월 대비 0.2%로 예상됩니다.');
});

test('밤사이 뉴욕 장이 없던 출근길은 뉴욕 증시에 요일을 붙인다(12-14 월요일 연습)', () => {
  const day = '지난 금요일';
  assert.deepEqual(withUsDay(['연준이 금리를 올렸습니다.', '한편 뉴욕 증시에서는 전날 급락 뒤 기술주 매수세가 들어오며 필라델피아 반도체지수가 4.24% 상승했습니다. 다우는 0.3% 하락했습니다.'], day), [
    '연준이 금리를 올렸습니다.',
    '한편 지난 금요일 뉴욕 증시에서는 앞선 급락 뒤 기술주 매수세가 들어오며 필라델피아 반도체지수가 4.24% 상승했습니다. 다우는 0.3% 하락했습니다.',
  ]);
  assert.deepEqual(withUsDay(['밤사이 나스닥이 1.1% 올랐습니다.'], day), ['지난 금요일 나스닥이 1.1% 올랐습니다.']);
  assert.deepEqual(withUsDay(['금요일 뉴욕 증시는 상승 마감했습니다.'], day), ['금요일 뉴욕 증시는 상승 마감했습니다.']);
  assert.deepEqual(withUsDay(['밤사이 나스닥이 1.1% 올랐습니다.'], undefined), ['밤사이 나스닥이 1.1% 올랐습니다.']);
});

test('내용 없는 끝맺음은 빼되 앞 마디의 사실은 남긴다(12-14 실제 원고)', () => {
  assert.equal(withoutHollow('국산 승용차 판매 부진이 영향을 준 것으로 분석되는데, 앞서 증가하던 분기별 판매가 감소로 돌아선 만큼 소비 흐름을 살펴볼 필요가 있습니다.'), '국산 승용차 판매 부진이 영향을 준 것으로 분석됩니다.');
  assert.equal(withoutHollow('외국인이 이틀째 주식을 사들였는데요, 이런 움직임을 지켜볼 필요가 있습니다.'), '외국인이 이틀째 주식을 사들였습니다.');
  assert.equal(withoutHollow('물가 결정이 시장에 미칠 영향을 살펴볼 필요가 있습니다.'), '');
  assert.equal(withoutHollow('코스피는 올랐습니다.'), '코스피는 올랐습니다.');
});

test('억지 다리 문장은 빼고, 이어지는 문단이 같은 잇는 말로 시작하지 않는다(12-27 연습)', () => {
  assert.deepEqual(tidyJoins(['이런 부담은 자동차 가격에서도 나타납니다. 하이브리드 승용차 물가는 8.3% 올랐습니다.', '한편 휘발유값은 32주째 하락했습니다.', '한편 국회입법조사처는 점검을 의무화하자고 제안했습니다.', '한편 코스피는 올랐습니다.']), [
    '하이브리드 승용차 물가는 8.3% 올랐습니다.',
    '한편 휘발유값은 32주째 하락했습니다.',
    '국회입법조사처는 점검을 의무화하자고 제안했습니다.',
    '코스피는 올랐습니다.',
  ]);
  // 사실이 든 문장은 그대로
  const p = ['이런 매도세는 코스닥에서도 이어져 외국인이 2천억 원을 팔았습니다. 기관은 샀습니다.'];
  assert.deepEqual(tidyJoins(p), p);
});

test('검수에서 근거 없다고 나온 말은 쓰지 않는 말로 넘긴다(2026-12-27)', () => {
  const base = { dateLabel: '12월 23일 수요일', slotLabel: '출근길', headline: '', issues: [{ title: '수출규제 강화' }], items: [{ title: 'a', short: 'b', body: [] }] };
  assert.match(briefingScriptPrompt({ ...base, avoid: ['신용등급 하향은 하락 원인으로 나오지 않음'] }), /\[쓰지 않는 말\][^\n]*\n- 신용등급 하향은/);
  assert.doesNotMatch(briefingScriptPrompt(base), /쓰지 않는 말/);
});

test('첫마디가 큰 제목과 다른 이야기인지(실제로 나간 원고 다섯)', () => {
  const day = '12월 27일 일요일 오후 경제 브리핑입니다. ';
  // 다른 이야기로 열린 둘
  assert.equal(
    opensElsewhere([`${day}한국은행이 금융중개지원대출 한도를 30조 원으로 유지하고, 물가와 성장, 금융안정을 함께 고려해 기준금리를 결정하겠다고 밝혔습니다.`, '한은은 물가상승률이 상당 기간 목표 수준을 웃돌 것으로 내다봤습니다.'], '목요일 FOMC 의사록 공개, 금리 부담 더 커질지 갈림길', '연준 의사록 금리 변수'),
    true,
  );
  assert.equal(
    opensElsewhere([`${day}연말 시장에서는 투자금이 반도체 대형주로 쏠리는 흐름이 나타났고, 온라인 플랫폼의 보안 사고도 잇따랐습니다.`, '해킹 소식이 전해진 뒤 비트코인은 고점에서 후퇴했습니다.'], '비트코인 5만 달러 돌파 뒤 후퇴, 상승폭 반납…', '코인베이스 해킹에 비트코인 후퇴'),
    false, // 두 번째 문장에서 바로 말한다
  );
  assert.equal(
    opensElsewhere([`${day}연말 시장에서는 투자금이 반도체 대형주로 쏠리는 흐름이 나타났고, 온라인 플랫폼의 보안 사고도 잇따랐습니다. 자산과 개인정보를 지키는 문제가 함께 부각되고 있습니다.`, '해킹 소식이 전해진 뒤 비트코인은 고점에서 후퇴했습니다.'], '비트코인 5만 달러 돌파 뒤 후퇴, 상승폭 반납…', '코인베이스 해킹에 비트코인 후퇴'),
    true,
  );
  // 같은 이야기로 열린 셋(제목과 낱말이 달라도 첫 이슈와 같으면 된다)
  assert.equal(opensElsewhere([`${day}S&P 500이 기술주 반등에 힘입어 지난주 1.8% 상승했습니다.`], 'S&P 500 한 주 1.8% 반등, 사상 최고치엔 아직 5% 가까이 밑돌아'), false);
  assert.equal(opensElsewhere([`${day}연말을 앞두고 전기차 세제 혜택은 줄고, 국민연금 출산크레딧은 확대되는 등 가계에 영향을 주는 제도가 바뀌고 있습니다.`], '하이브리드 감면 종료, 차 세금 부담 100만 원 껑충', '전기차 세제 혜택 축소'), false);
  assert.equal(opensElsewhere([`${day}이번 주 가장 눈여겨볼 일정은 목요일 새벽에 나오는 연준의 12월 회의 의사록입니다.`], '목요일 FOMC 의사록 공개, 금리 부담 더 커질지 갈림길', '연준 의사록 금리 변수'), false);
  // 큰 제목이 없으면(회원마다 다르던 날) 보지 않는다
  assert.equal(opensElsewhere([`${day}한국은행이 기준금리를 동결했습니다.`], ''), false);
});

test('원고 지시와 자료에 오늘의 한 줄이 함께 들어간다', () => {
  const rule = briefingScriptSystem({ slotLabel: '오후', ahead: true });
  assert.match(rule, /'오늘의 한 줄'이 있으면 그 일이 오늘 가장 큰 일이다/);
  assert.match(rule, /맨 앞에서 오늘의 한 줄로 이미 말한 일정은 되풀이하지 않는다/);
  assert.match(reopenNote('목요일 FOMC 의사록 공개', '연준 의사록 금리 변수', '한국은행이 한도를 유지하고'), /목요일 FOMC 의사록 공개.*연준 의사록 금리 변수/s);
});

test('꼭 전할 소식: 바뀐 소식·놓친 소식이 자료와 지시에 들어가고, 빠뜨리면 짚는다(2026-12-28)', () => {
  const changed: ScriptCarry = { kind: 'changed', title: '[속보] 트럼프 "대중 반도체 수출통제법 서명 않겠다"', before: '트럼프 반도체 수출통제법 서명 방침', told: 'today' };
  const missed: ScriptCarry = { kind: 'missed', title: '미중 무역휴전 6개월 연장 합의', when: '오늘 아침' };
  const base = { dateLabel: '12월 28일 월요일', slotLabel: '퇴근길', headline: '', issues: [], items: [] };
  const source = briefingScriptPrompt({ ...base, carry: [changed, missed] });
  assert.match(source, /\[꼭 전할 소식\]\n- 바뀜: 오늘 출근길에 '트럼프 반도체 수출통제법 서명 방침'로 전했는데[^\n]+\n- 오늘 아침 나온 큰 소식: 미중 무역휴전/);
  assert.ok(!briefingScriptPrompt(base).includes('[꼭 전할 소식]'));
  assert.match(briefingScriptSystem({ carry: true }), /아침에 전해 드린 내용이 이렇게 바뀌었습니다/);
  assert.ok(!briefingScriptSystem().includes('[꼭 전할 소식]'));
  const why = (p: string[]) => unsaidCarry(p, [changed, missed]).map((x) => x.why);
  assert.deepEqual(why(['코스피가 1% 올랐습니다.']), ['missing', 'missing']);
  assert.deepEqual(why(['트럼프 대통령이 대중 반도체 수출통제법에 서명하지 않겠다고 밝혔습니다.', '오늘 아침 미중 무역휴전이 6개월 연장됐습니다.']), ['unmarked']);
  assert.deepEqual(why(['트럼프 대통령이 대중 반도체 수출통제법에 서명하지 않겠다고 밝혔습니다. 아침에 전해 드린 내용이 이렇게 바뀌었습니다.', '오늘 아침 미중 무역휴전이 6개월 연장됐습니다.']), []);
  assert.deepEqual(unsaidCarry(['아무 말'], undefined), []);
  assert.match(carryNoteText(unsaidCarry(['코스피가 올랐습니다.'], [missed])), /무역휴전 6개월 연장 합의' 소식이 없었다/);
});

test('큰 제목이 짚은 이슈가 뒤에 있으면 그 자리를 찾는다(2026-12-28 연습: 제목은 트럼프, 첫 이슈는 코스피 연간 상승)', () => {
  const flows = [
    { title: '코스피 연간 상승, 종목은 부진', fact: '코스피 연초 대비 24.5% 상승, 638개 종목 하락' },
    { title: '트럼프, 반도체법 서명 거부', fact: '트럼프, 대중 반도체 수출통제법 서명 않겠다고 밝혀' },
  ];
  assert.equal(headlineFlow('트럼프, 반도체법 서명 거부, 통제 부담 덜어', flows), 1);
  assert.equal(headlineFlow('트럼프, 반도체법 서명 거부, 통제 부담 덜어', [...flows].reverse()), 0);
  // 12-25~28에 나간 브리핑은 그대로다(다르게 부른 말이라 안 겹쳐도 다른 이슈와 더 겹치지 않으면 옮기지 않는다)
  assert.equal(headlineFlow('하이브리드 감면 종료, 차 세금 부담 100만 원 껑충', [{ title: '전기차 세제 혜택 축소', fact: '전기차 세제 혜택 최대 569만 원에서 내년 376만 원' }, { title: '둘째 출산크레딧 확대', fact: '둘째 자녀 가입 인정기간 12개월에서 15개월로 확대' }]), 0);
  assert.equal(headlineFlow('비트코인 5만 달러 돌파 뒤 후퇴, 상승폭 반납…', [{ title: '코인베이스 해킹에 비트코인 후퇴' }, { title: '코스닥 한 주 하락세' }]), 0);
  assert.equal(headlineFlow('', flows), 0);
  assert.equal(headlineFlow('코스피 하락', []), 0);
});

test('꼭 전할 소식: 제목 말을 바꿔 말해도 그 소식의 숫자가 있으면 전한 것이다', () => {
  const carry = [{ kind: 'missed' as const, title: '소비심리 3개월째 하락', when: '오늘 아침', marks: carryMarks('12월 소비자심리지수 102.0으로 1.1포인트 하락해 8개월 만에 최저.') }];
  assert.deepEqual(carry[0]!.marks, ['102.0']);
  assert.deepEqual(unsaidCarry(['오늘 아침 나온 12월 소비자심리지수는 102.0으로, 석 달 연속 내려 8개월 만에 최저를 기록했습니다.'], carry), []);
  assert.equal(unsaidCarry(['코스피는 0.44% 올라 마감했습니다.', '수출이 하락했습니다.'], carry)[0]?.why, 'missing');
  assert.deepEqual(carryMarks('2026년 12월 28일 코스피 5,246.43'), ['5,246.43']);
});

test('제품 규격 숫자는 읽지 않는다: 자료에서 빼고, 원고에 나오면 그 문장만 고쳐 쓰게 짚는다(2026-12-28 출근길 첫마디 16Gbps)', () => {
  const base = { dateLabel: '12월 28일 월요일', slotLabel: '출근길', headline: '', items: [] };
  const at = (value: string) => briefingScriptPrompt({ ...base, issues: [{ title: '삼성전자 HBM4', figure: { label: '값', value } }] });
  assert.doesNotMatch(at('16Gbps'), /숫자:/);
  assert.match(at('5조 원'), /숫자: 값 5조 원/);
  const raw = { paragraphs: ['12월 28일 월요일 출근길 경제 브리핑입니다. 삼성전자 HBM4의 핀당 처리 속도는 16Gbps로 가장 빠릅니다.', '삼성전자가 2나노 공정으로 12단 HBM을 만듭니다. GDP는 2% 늘었습니다.'] };
  assert.deepEqual(specSentences(raw).map((x) => [x.paragraph, x.sentence]), [[1, '삼성전자 HBM4의 핀당 처리 속도는 16Gbps로 가장 빠릅니다.']]);
  assert.deepEqual(specSentences(null), []);
});

// ── 오늘 국내 증시를 앞두고 볼 것부터 말하기(2026-12-29) ──
const TODAY = { points: ['메모리주 약세: 삼성전자·SK하이닉스에 부담(하락 요인)'], watch: '9시 개장 뒤, 외국인이 반도체를 사는지 보기' };

test('오늘 볼 것이 있으면 앞 숫자 규칙 대신 간밤 뉴욕과 포인트부터 말하는 규칙을 붙이고 자료에 넣는다', () => {
  const sys = briefingScriptSystem({ board: true, today: true });
  assert.match(sys, /\[오늘 국내 증시\]/);
  assert.match(sys, /오늘 국내 증시가 오를지 내릴지, 어떻게 출발하고 어떻게 끝날지, 몇 % 움직일지는 말하지 않는다/);
  assert.doesNotMatch(sys, /글자 그대로 넣고/);
  assert.doesNotMatch(briefingScriptSystem({ today: true, marketClosed: true }), /\[오늘 국내 증시\]/);
  const text = briefingScriptPrompt({ dateLabel: '12월 29일 화요일', slotLabel: '출근길', headline: '', issues: [], items: [], today: TODAY });
  assert.match(text, /- 포인트 1: 메모리주 약세/);
  assert.match(text, /- 지켜볼 것: 9시 개장 뒤/);
  assert.doesNotMatch(text, /비율|확률|예상/);
});

test('앵커는 오늘 국내 증시가 어떻게 될지 말하지 않는다(2026-12-29 사용자 "앵커는 그 얘기 안해도돼")', () => {
  const head = '12월 29일 화요일 출근길 경제 브리핑입니다.';
  for (const s of [
    '오늘 국내 증시는 뚜렷한 방향 없이 보합권으로 출발할 것으로 예상합니다.',
    '오늘 국내 증시는 하락 출발이 예상됩니다.',
    '코스피는 오늘 오를 것으로 보입니다.',
    '오늘 코스피는 하락 마감할 가능성이 큽니다.',
    '코스피가 상승할 확률은 43%입니다.',
  ])
    assert.deepEqual(withoutCall([`${head} ${s} 간밤 뉴욕은 엇갈렸습니다.`], TODAY), [`${head} 간밤 뉴욕은 엇갈렸습니다.`], s);
  // 지난 일, 먼 전망, 배당락, 업종에 닿는 부담·힘은 둔다
  const ok = [
    `${head} 어제 코스피는 약 2% 내린 채 마감했습니다.`,
    '한 증권사는 내년 코스피가 더 오를 것으로 전망했습니다. 국내 증시는 배당락으로 낮은 값에서 시작할 것으로 보입니다.',
    '메모리 반도체 하락은 국내 증시에 부담이 될 수 있습니다. 나스닥은 내린 채 마감했습니다.',
  ];
  assert.deepEqual(withoutCall(ok, TODAY), ok);
  // 오늘 볼 것이 없는 브리핑(퇴근길·주말)은 손대지 않는다
  const pm = ['오늘 국내 증시는 하락 출발이 예상됩니다.'];
  assert.deepEqual(withoutCall(pm, undefined), pm);
});

test('간밤 뉴욕부터 말하는 원고는 네 문장 안에 큰 제목 이야기가 있으면 딴 이야기로 보지 않는다', () => {
  const head = '12월 29일 화요일 출근길 경제 브리핑입니다.';
  const ny = '간밤 뉴욕부터 보겠습니다. 나스닥은 약 0.4% 내렸습니다. 반면 필라델피아 반도체 지수는 올랐습니다. 한국 증시 ETF는 내렸습니다.';
  assert.equal(opensElsewhere([`${head} ${ny}`], '필라델피아 반도체만 반등'), false);
  // 큰 제목이 뉴욕 이야기가 아니면 그 일을 먼저 말해야 한다
  const headline = '트럼프, 연준에 최저금리 요구';
  assert.equal(opensElsewhere([`${head} 트럼프 대통령이 연준에 금리를 세계에서 가장 낮게 내리라고 요구했습니다. ${ny}`], headline), false);
  assert.equal(opensElsewhere([`${head} ${ny}`, '트럼프 대통령이 연준을 압박했습니다.'], headline), true);
  assert.match(reopenNote('뉴욕 반도체 엇갈려', '', '첫 문장'), /날짜 문장 바로 다음 문장/);
});

// ── 퇴근길 수급·업종(2026-12-29) ──
const CLOSE_1228 = {
  line: '코스피 5,139.09(−2.05%, 약 2.0%) · 코스닥 737.70(+0.06%, 약 0.1%)',
  say: '코스피는 약 2% 내린 채 마감했고, 코스닥은 올랐습니다.',
  who: '외국인 5,181억 원 순매수 / 기관 1조 7,008억 원 순매수(1조 원 넘게) / 개인 2조 1,623억 원 순매도(2조 원 넘게)',
  where: '항공화물운송과물류 4.94% 하락 / 자동차 4.72% 하락',
};

test('수급·업종은 쓰는 쪽과 근거를 대조하는 쪽 모두에 넘긴다(12-28 퇴근길: 맞는 수급·자동차 문장이 근거 없음으로 지워졌다)', () => {
  const input = { dateLabel: '12월 28일 월요일', slotLabel: '퇴근길', headline: '', issues: [], items: [], close: CLOSE_1228 };
  for (const text of [briefingScriptPrompt(input), scriptGround(input)]) {
    assert.match(text, /- 누가: .*개인 2조 1,623억 원 순매도/);
    assert.match(text, /- 업종: .*자동차 4\.72% 하락/);
    assert.doesNotMatch(text, /아침 예상/);
  }
  const script = [
    '12월 28일 월요일 퇴근길 경제 브리핑입니다. 오늘 코스피는 약 2% 내린 채 마감했습니다.',
    '외국인과 기관은 샀는데 개인이 2조 원 넘게 팔았습니다. 업종에서는 자동차가 크게 내렸습니다.',
    '환율도 보겠습니다. 달러가 강했고 수입 기업들의 결제 수요도 있었습니다. 다만 수출 기업들이 달러를 팔면서 상승 폭은 줄었습니다.',
    '채권에서는 만기가 긴 국고채 상장지수펀드가 크게 올랐습니다. 장기 금리가 넉 달 사이 눈에 띄게 내려온 덕분입니다. 단기 금리는 그보다 덜 내렸습니다.',
    '내일은 배당락일입니다. 배당주는 배당 몫만큼 낮게 시작하는 날입니다. 지금까지 퇴근길 경제 브리핑이었습니다.',
  ];
  const kept = cleanBriefingScript({ paragraphs: script }, briefingScriptPrompt(input))!;
  assert.deepEqual(kept.flatMap(sentencesOf), script.flatMap(sentencesOf));
});

test('퇴근길 원고 규칙에 아침 예상 이야기가 없다(2026-12-29 사용자 "앵커는 그 얘기 안해도돼")', () => {
  assert.doesNotMatch(briefingScriptSystem({ slotLabel: '퇴근길', close: true }), /아침 예상|예상 점검/);
});

test('말투 예시는 그 브리핑이 여는 꼴에 맞추고, 베낄 사실·숫자가 없다', () => {
  const sample = (o: Parameters<typeof briefingScriptSystem>[0]) => /○월 ○일[\s\S]*?브리핑이었습니다\./.exec(briefingScriptSystem(o))![0];
  const am = sample({ slotLabel: '출근길', today: true });
  const pm = sample({ slotLabel: '퇴근길', close: true });
  const off = sample({ slotLabel: '오전', marketClosed: true, today: true, close: true });
  assert.match(am, /오늘 움직일 포인트는/);
  assert.doesNotMatch(am, /예상합니다|출발/);
  assert.match(pm, /오늘 코스피는/);
  assert.doesNotMatch(off, /국내 증시|코스피/);
  for (const s of [am, pm, off]) assert.doesNotMatch(s, /\d|흐름입니다|셈입니다/);
});

test('간밤 마감과 반대로 말한 종목은 이름만 뺀다(2026-12-29 연습: 오른 AMD를 약세로)', () => {
  const moves = [{ name: /마이크론/, pct: -1.81 }, { name: /AMD/, pct: 0.63 }];
  const one = (s: string) => withMoves([s], moves);
  assert.deepEqual(one('나스닥은 0.38% 내렸고, 규제 우려에 마이크론과 퀄컴, AMD가 약세를 보였습니다.'), ['나스닥은 0.38% 내렸고, 규제 우려에 마이크론과 퀄컴이 약세를 보였습니다.']);
  assert.deepEqual(one('AMD와 마이크론이 내렸습니다.'), ['마이크론이 내렸습니다.']);
  assert.deepEqual(one('마이크론과 퀄컴, AMD 등 반도체주가 하락했습니다.'), ['마이크론과 퀄컴 등 반도체주가 하락했습니다.']);
  // 이름이 하나뿐이면 문장째, 맞는 말과 간밤 등락이 아닌 말은 그대로
  assert.deepEqual(one('뉴욕부터 보겠습니다. AMD는 내렸습니다.'), ['뉴욕부터 보겠습니다.']);
  for (const s of ['마이크론이 내려 삼성전자에는 부담이 될 수 있습니다.', '마이크론은 올해 크게 올랐습니다.', 'AMD 매출이 하락했습니다.']) assert.deepEqual(one(s), [s]);
  const input = { dateLabel: '12월 29일 화요일', slotLabel: '출근길', headline: '', issues: [], items: [], stocks: [{ ref: 'AMD', name: 'AMD', pct: 0.63 }] };
  for (const text of [briefingScriptPrompt(input), scriptGround(input)]) assert.match(text, /\[미국 주요 종목 마감\].*\n- AMD 0\.63% 상승/);
  assert.match(briefingScriptSystem({ stocks: true }), /반대로 적은 종목은 이름을 말하지 않는다/);
});

test('개장 뒤 볼 것은 내용 없는 맺음말로 보고 빼지 않는다(2026-12-29 연습)', () => {
  const s = '개장 뒤 외국인이 반도체를 사는지도 지켜봐야 합니다.';
  assert.equal(withoutHollow(s), s);
  assert.notEqual(withoutHollow('정책 결정이 시장에 미칠 영향을 지켜봐야 합니다.'), '정책 결정이 시장에 미칠 영향을 지켜봐야 합니다.');
});
