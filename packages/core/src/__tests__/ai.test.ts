import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isKoreanSummary } from '../ai/gemini';
import { GEMINI_MODELS } from '../ai/models';
import { isOutOfCredit } from '../ai/openai';
import { createDummyAi } from '../ai/dummy';
import { closingLine, templateScript } from '../ai/script';
import { layoutChapters } from '../audio/chapters';
import { trimSilence, withTrailingSilence } from '../audio/wav';
import { estimateTimeline, SEGMENT_TAIL_MS } from '../audio/personas';

test('Gemini 모델은 고정 버전만(-latest 별칭·Pro 금지)', () => {
  for (const id of Object.values(GEMINI_MODELS)) {
    assert.doesNotMatch(id, /latest/);
    assert.doesNotMatch(id, /-pro/);
  }
});

const item = {
  model: 'm',
  title: '에이전트 평가, 정답셋 없이 시작하는 법',
  short: '실패한 대화를 모아 평가셋의 씨앗으로 씁니다.',
  body: ['실패한 대화를 모읍니다. 사람이 고친 답이 곧 정답이에요.', '처음부터 완벽한 정답셋을 만들 필요는 없어요.'],
};

test('대본: 본문을 문장 단위로 읽고 문단 번호를 단다', () => {
  const lines = templateScript(item);
  assert.deepEqual(lines.filter((l) => l.para !== undefined).map((l) => [l.para, l.text]), [
    [0, '실패한 대화를 모읍니다.'],
    [0, '사람이 고친 답이 곧 정답입니다.'], // 듣기 대본은 합쇼체(2026-12-07, core/ai/hapsyo.ts)
    [1, '처음부터 완벽한 정답셋을 만들 필요는 없습니다.'],
  ]);
});

test('더미 음성: 줄 시각이 겹치지 않고 길이와 PCM 크기가 맞는다', async () => {
  const ai = createDummyAi();
  const lines = await ai.script(item);
  const out = await ai.speak({ model: 'm', persona: 'announcer', voice: 'f', lines });
  assert.equal(out.lineTimesMs.length, lines.length);
  for (let i = 1; i < out.lineTimesMs.length; i++) {
    assert.ok(out.lineTimesMs[i]!.startMs >= out.lineTimesMs[i - 1]!.endMs);
  }
  assert.equal(out.pcm.length, Math.ceil((out.durationMs / 1000) * out.sampleRate));
});

test('더미 why: 미리 만든 본문이 있으면 그것을, 없으면 기본 문장을 쓴다', async () => {
  const ai = createDummyAi({ whyBody: (id) => (id === 1 ? '바로 써 보세요.' : undefined) });
  const base = { model: 'm', title: '', short: '', body: [], topicId: 'rag', topicName: 'RAG', lead: 'RAG에 관심 있다면' };
  assert.equal(await ai.why({ ...base, clusterId: 1 }), 'RAG에 관심 있다면: 바로 써 보세요.');
  assert.match(await ai.why({ ...base, clusterId: 2 }), /^RAG에 관심 있다면: RAG/);
});

test('챕터는 세그먼트를 이어 붙인 위치를 가리킨다', () => {
  const chapters = layoutChapters([
    { rank: 1, clusterId: 10, title: 'a', durationMs: 1000, lines: [{ text: 'x', startMs: 100, endMs: 600 }] },
    { rank: 2, clusterId: 11, title: 'b', durationMs: 2000, lines: [{ text: 'y', startMs: 0, endMs: 900 }] },
  ]);
  assert.deepEqual(chapters.map((c) => [c.startMs, c.endMs]), [[0, 1000], [1000, 3000]]);
  assert.deepEqual(chapters[1]!.lines[0], { text: 'y', startMs: 1000, endMs: 1900 });
});
test('TTS 글: 말투 지시문 없이 대본 줄만', async () => {
  const { ttsText } = await import('../ai/gemini');
  const lines = templateScript(item);
  const text = ttsText(lines);
  assert.ok(!/처럼|읽어 주세요/.test(text));
  // 줄마다 읽을 글로 다듬은 것(speechText, 된소리 '평가' → '평까' 등)만 보낸다
  const { speechText } = await import('../ai/speech');
  assert.deepEqual(text.split('\n'), lines.map((l) => speechText(l.text)));
});

test('Gemini 음성 묶음: 문단별로 나누고 제목은 첫 문단에 붙인다', async () => {
  const { ttsRuns } = await import('../ai/gemini');
  // 제목, 문단0 두 줄, 문단1 한 줄(마무리 줄은 2026-12-04에 뺐다)
  assert.deepEqual(ttsRuns(templateScript(item)), [[0, 1, 2], [3]]);
  // 문단 번호가 하나도 없으면 한 번에
  assert.deepEqual(ttsRuns([{}, {}, {}]), [[0, 1, 2]]);
  assert.deepEqual(ttsRuns([{ para: 0 }, { para: 1 }, { para: 1 }, { para: 2 }, {}]), [[0], [1, 2], [3, 4]]);
});

test('Gemini 음성 묶음 합치기: 글자 수 상한 안이면 요청 하나, 넘으면 차례대로 나눈다', async () => {
  const { mergeRuns, ttsRuns } = await import('../ai/gemini');
  const lines = templateScript(item);
  // 소식 하나는 한 번에(2026-12-08, 하루 요청 상한 100번)
  assert.deepEqual(mergeRuns(ttsRuns(lines), lines, 2000), [lines.map((_, i) => i)]);
  const ten = (n: number) => ({ text: 'ㄱ'.repeat(n) });
  // 600 + 600 = 1200 ≤ 1300, 그다음 600은 넘어서 새 묶음. 상한보다 긴 묶음 하나는 그대로 혼자
  assert.deepEqual(mergeRuns([[0], [1], [2], [3]], [ten(600), ten(600), ten(600), ten(1500)], 1300), [[0, 1], [2], [3]]);
  assert.deepEqual(mergeRuns([], [], 2000), []);
});

test('요약 언어 검사: 원어 이름이 섞인 한국어는 통과, 영어 요약은 막는다', () => {
  assert.equal(isKoreanSummary('OpenAI, ChatGPT 음성 모델 GPT-Live-1.1 배포 PostgreSQL 19 출시가 11월로 미뤄졌어요.'), true);
  assert.equal(isKoreanSummary('Import AI 477: In which I tell the IMF the Singularity has begun. Jack Clark writes about RSI.'), false);
  assert.equal(isKoreanSummary(''), false);
});

test('대본: 마무리 줄 없이 끝나고, 첫 문장이 제목을 거의 그대로 담으면 제목 줄을 읽지 않는다(2026-12-04)', async () => {
  assert.equal(templateScript(item).at(-1)!.text, '처음부터 완벽한 정답셋을 만들 필요는 없습니다.');
  assert.equal(templateScript(item)[0]!.text, '에이전트 평가, 정답셋 없이 시작하는 법.');
  const crash = { model: 'm', title: '코스피 4.8% 급락하며 매도 사이드카 발동', short: '', body: ['4일 오후 2시 15분경 코스피 지수가 4.8% 급락하며 매도 사이드카가 발동됐어요. 프로그램 매매가 5분 멈췄어요.'] };
  assert.equal(templateScript(crash)[0]!.text, '4일 오후 2시 15분경 코스피 지수가 4.8% 급락하며 매도 사이드카가 발동됐습니다.');
  const { speechText } = await import('../ai/speech');
  const cases: [string, string][] = [
    ['인공지능(AI)의 연산 능력이 늘었어요.', '인공지능의 연산 능력이 늘었어요.'],
    ['국제유가, 美 원유 생산량 최대치에 3% 하락', '국제유까, 미국 원유 생산량 최대치에 3% 하락'], // 된소리는 소리 나는 대로(2026-12-07)
    ['비(非)AI 업종도 올랐어요.', '비AI 업종도 올랐어요.'],
    ['성장률 1.9~2.5% 전망', '성장률 1.9에서 2.5% 전망'],
    ['예상치는 8만8,000~9만3,000명이에요.', '예상치는 8만8,000에서 9만3,000명이에요.'],
    ['3.3㎡당 4천만 원', '3.3제곱미터당 4천만 원'],
    ['수익률은 -14.22%로 떨어졌어요.', '수익률은 마이너스 14.22%로 떨어졌어요.'],
    ['금리가 약 3bp 올랐어요.', '금리가 약 3베이시스포인트 올랐어요.'],
    ['0.06%p 올랐어요.', '0.06%포인트 올랐어요.'],
    ['매출이 늘었어요(전년 대비 12%).', '매출이 늘었어요 전년 대비 12%.'],
    // 2026-12-04 리뷰: 한글 괄호는 지우지 않고 괄호만 뗀다, 숫자 사이 가운뎃점·1:1.5는 그대로, 종목 코드는 뺀다
    ['시총 1위(삼성전자)가 올랐어요.', '시총 1위 삼성전자가 올랐어요.'],
    ['서울(강남·서초) 아파트', '서울 강남과 서초 아파트'],
    ['6·27 대출 규제와 10·15 대책', '6·27 대출 규제와 10·15 대책'],
    ['1:1.5 비율', '1:1.5 비율'],
    ['삼성전자(005930)는 1% 올랐어요.', '삼성전자는 1% 올랐어요.'],
    ['HBM(고대역폭메모리) 수요', 'HBM 수요'],
    ['(종합) 코스피 급락', '종합 코스피 급락'],
    ['與 "예산안 처리"…野 반발', '여당 예산안 처리, 야당 반발'],
    ['국내·미국 주식', '국내와 미국 주식'],
  ];
  for (const [a, b] of cases) assert.equal(speechText(a), b, a);
});

test('(예전) 마무리 줄 글: 정리하면, 제목이라는 소식이었습니다', () => {
  assert.equal(closingLine('앤트로픽 2분기 매출 115억 달러 달성, 오픈AI 추월'), '정리하면, 앤트로픽 2분기 매출 115억 달러 달성, 오픈AI 추월이라는 소식이었습니다.');
  assert.equal(closingLine('Next.js, 의존성 보안 취약점 패치 예고'), '정리하면, Next.js, 의존성 보안 취약점 패치 예고라는 소식이었습니다.');
  assert.equal(closingLine('코스피 3.73% 급락…'), '정리하면, 코스피 3.73% 급락이라는 소식이었습니다.');
});

test('소식 음성 끝 무음 1초: 24kHz 16비트면 48,000바이트가 0으로 붙는다', () => {
  const pcm = new Uint8Array([1, 2, 3, 4]);
  const out = withTrailingSilence(pcm, 24000, 16, SEGMENT_TAIL_MS);
  assert.equal(out.length, 4 + 24000 * 2);
  assert.deepEqual([...out.subarray(0, 4)], [1, 2, 3, 4]);
  assert.ok(out.subarray(4).every((b) => b === 0));
  // 어림 길이에도 무음을 넣는다(음성을 만들기 전 챕터 길이)
  const est = estimateTimeline([{ text: '안녕하세요.' }]);
  assert.ok(est.durationMs - est.lineTimesMs[0]!.endMs >= SEGMENT_TAIL_MS);
});

test('앞뒤 무음 자르기: 소리 앞뒤로 keepMs만 남기고, 다 무음이면 그대로', () => {
  // 1kHz에서 무음 100ms + 소리 50ms + 무음 200ms
  const rate = 1000;
  const pcm = new Uint8Array((100 + 50 + 200) * 2);
  const view = new DataView(pcm.buffer);
  for (let i = 100; i < 150; i++) view.setInt16(i * 2, i % 2 ? 8000 : -8000, true);
  const out = trimSilence(pcm, rate, 20);
  assert.equal(out.length, (20 + 50 + 20) * 2);
  assert.equal(new DataView(out.buffer, out.byteOffset).getInt16(20 * 2, true), 8000 * (100 % 2 ? 1 : -1));
  const quiet = new Uint8Array(200);
  assert.equal(trimSilence(quiet, rate, 20), quiet);
});

test('OpenAI 크레딧 소진은 혼잡·시간 초과와 가른다(2026-12-28: 바닥난 줄 모른 채 앵커 원고가 비었다)', () => {
  assert.equal(isOutOfCredit(new Error('openai 429 credit_balance_exhausted You have no credits remaining.')), true);
  assert.equal(isOutOfCredit(new Error('openai 429 {"error":{"code":"insufficient_quota"}}')), true);
  assert.equal(isOutOfCredit(new Error('openai 429 rate_limit_exceeded Rate limit reached')), false);
  assert.equal(isOutOfCredit(new Error('openai 시간 초과 60000ms')), false);
});
