import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexPeriod } from '../index-period';
import { anchorFull, briefingEditPrompt, firstDayOf, briefingScriptPrompt, briefingScriptSystem, cleanBriefingScript, fixScriptPeriods, heldSentences, keepSentences, judgeIssues, PREVIEW_TAIL, previewOf, previewSpeech, sameAmounts, spokenNumbers } from '../briefing-script';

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

test('우리 장 앞 숫자: 자료에 넣고, 규칙은 장이 열리는 날만 붙인다(2026-12-26)', () => {
  const input = { dateLabel: '12월 24일 목요일', slotLabel: '출근길', headline: '', issues: [], items: [], board: ['미국에 상장된 한국 증시 ETF(+2.19%), 뉴욕 12월 23일 마감 기준'] };
  assert.match(briefingScriptPrompt(input), /\[우리 장 앞 숫자\]\n- 미국에 상장된 한국 증시 ETF\(\+2\.19%\)/);
  assert.doesNotMatch(briefingScriptPrompt({ ...input, board: [] }), /우리 장 앞 숫자/);
  assert.match(briefingScriptSystem({ board: true }), /\[우리 장 앞 숫자\]/);
  assert.doesNotMatch(briefingScriptSystem({ board: true, marketClosed: true }), /\[우리 장 앞 숫자\]/);
  assert.doesNotMatch(briefingScriptSystem(), /\[우리 장 앞 숫자\]/);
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
});

test('원고의 한 주 등락도 우리 종가로 고친다', () => {
  const sp = indexPeriod('S&P500', [{ day: '2026-12-17', close: 7196.6 }, { day: '2026-12-18', close: 7301.33 }, { day: '2026-12-24', close: 7430.93 }], '2026-12-26')!;
  const out = fixScriptPeriods(['기술주가 되살아나면서 S&P 500은 지난주 7% 상승했습니다. 거래는 한산했습니다.'], [sp]);
  assert.match(out.paragraphs[0]!, /1\.8% 상승했습니다\. 거래는 한산했습니다\.$/);
  assert.equal(out.notes.length, 1);
  assert.deepEqual(fixScriptPeriods(['거래는 한산했습니다.'], [sp]).notes, []);
});
