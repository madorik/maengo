import assert from 'node:assert/strict';
import { test } from 'node:test';
import { briefingEditPrompt, judgeIssues, PREVIEW_TAIL, previewOf, previewSpeech, sameAmounts } from '../briefing-script';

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
