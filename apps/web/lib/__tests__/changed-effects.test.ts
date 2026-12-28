import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CarryNote } from '@maengo/core/feed';
import { groundedChange, guessedEffects, withoutGuessedEffect } from '../changed-effects';

// 2026-12-28 연습으로 만든 이슈 글에 실제로 나온 제목들로 시험한다

test('바뀐 소식의 제목은 자료에 없는 결과를 덧붙이지 않는다(2026-12-28 연습 글)', () => {
  const story = "트럼프, 반도체 수출통제법 서명 않겠다 트럼프 대통령이 의회를 통과한 반도체 수출통제법에 서명하지 않겠다고 밝혔다. 미중 관계에 타격을 줄 수 있다는 까닭을 들었다. 트럼프, 수출통제법 서명 방침";
  // 덧붙인 결과 마디만 뗀다
  assert.equal(groundedChange('트럼프, 반도체법 서명 거부, 수출통제안 제동', story), '트럼프, 반도체법 서명 거부');
  assert.equal(groundedChange('트럼프, 반도체법 서명 거부, 통제 부담 덜어', story), '트럼프, 반도체법 서명 거부');
  // 떼고 나면 글이 되지 않으면 비워 다른 후보로 넘긴다
  assert.equal(groundedChange('트럼프, 반도체법 제동', story), '');
  assert.equal(groundedChange('트럼프가 서명하지 않겠다고 밝히며, 법안 추진에 제동', story), '');
  assert.equal(groundedChange('트럼프 반도체법 서명 거부, 수출통제 우려 한풀 꺾여', story), '트럼프 반도체법 서명 거부');
  assert.equal(groundedChange('트럼프 반도체법 서명 거부, 수출통제 우려 뒤집혀', story), '트럼프 반도체법 서명 거부');
  assert.equal(groundedChange('트럼프 반도체법 서명 안 해, 시장 안도, 증시 연말 반등 기대', story), '트럼프 반도체법 서명 안 해', '앞날의 반등은 등락이 아니다');
  // 조사와 글자가 같은 명사로 끝난 앞부분은 글이 된다
  for (const t of ['미중 무역휴전 6개월 연장 합의', '반도체 수출 24% 증가', '반도체법 상원 본회의 통과', '삼성전자 9조 원 추가 투자']) assert.equal(groundedChange(`${t}, 통상 갈등 봉합`, t), t);
  // 자료에 있는 말과 그대로인 제목은 건드리지 않는다
  for (const t of ['트럼프, 반도체법 서명 방침 철회', '트럼프, 수출통제법 서명 거부, 미중 관계 타격 우려']) assert.equal(groundedChange(t, story), t);
  const eased = '미중, 무역휴전 6개월 연장 관세 부담을 덜게 됐고 수출 규제 완화도 논의한다.';
  assert.equal(groundedChange('미중 무역휴전 6개월 연장, 관세 부담 덜어', eased), '미중 무역휴전 6개월 연장, 관세 부담 덜어');
  // 숫자 안의 쉼표에서는 가르지 않는다
  assert.equal(groundedChange('반도체 관세 1,000억 달러 유예, 교역 숨통', '반도체 관세 1,000억 달러를 유예했다'), '반도체 관세 1,000억 달러 유예');
  // 실제 등락이 함께 있으면 분위기 말은 그대로
  assert.deepEqual(guessedEffects('미중 휴전 연장에 코스피 3.1% 급등, 반도체주 안도', '미중 무역휴전을 연장했다'), []);
  assert.deepEqual(guessedEffects('미중 휴전 연장, 반도체업계 안도', '미중 무역휴전을 연장했다'), ['안도']);
  assert.equal(groundedChange('코스피 3.1% 급등, 반도체주 안도, 수출통제안 제동', story), '코스피 3.1% 급등, 반도체주 안도');
  // 오른 등락은 휘청의 근거가 아니다
  assert.equal(groundedChange('뉴욕 증시 일제히 상승, 반도체 규제 변수에 국내 증시 휘청', story), '뉴욕 증시 일제히 상승');
});

const law = { clusterId: 71513, title: '트럼프, 대중 반도체 수출통제법 서명 않겠다고 밝혀', short: '트럼프 미국 대통령, 대중 반도체 수출통제법에 서명하지 않겠다고 언급', body: ['도널드 트럼프 미국 대통령이 대중 반도체 수출통제법에 서명하지 않겠다고 밝혔어요. 그는 이 법이 미중 관계에 타격을 줄 것이라고 말했어요.'] };
const ny = { clusterId: 69463, title: '뉴욕증시 상승 마감, 다우 0.86% 올라', short: '뉴욕 3대 지수 상승 마감', body: ['다우가 0.86% 올랐어요.'] };
const truce = { clusterId: 68373, title: '미중 무역휴전 6개월 연장 합의', short: '미국과 중국, 무역휴전을 6개월 연장하기로 합의', body: ['미국과 중국이 무역휴전을 내년 7월까지 연장하기로 했어요.'] };
const kospi = { clusterId: 70140, title: '코스피 0.44% 상승 마감, 코스닥은 0.45% 하락', short: '코스피 0.44% 상승', body: ['코스피가 0.44% 오른 채 마쳤어요.'] };
const changed = (id: number, before?: string) => new Map<number, CarryNote>([[id, { kind: 'changed', ...(before ? { before } : {}) }]]);

test('바뀐 소식 이슈의 큰 제목·알림·줄 제목·핵심 한 줄에서 없는 결과를 뺀다', () => {
  const out = withoutGuessedEffect(
    {
      headline: '트럼프 반도체법 서명 거부, 수출통제안 제동',
      headlineIdeas: ['트럼프, 반도체법 서명 거부로 방침 뒤집어', '트럼프, 반도체법에 제동'],
      push: '트럼프, 대중 반도체 통제법 서명 안 해…증시 안도',
      pushIdeas: [],
      flows: [
        { ids: [71513], title: '트럼프, 반도체법 제동', claim: '대중 반도체 수출통제 우려 해소, 관련 기업 부담 덜어', fact: '트럼프, 수출통제법에 서명하지 않겠다고 언급' },
        { ids: [69463], title: '뉴욕증시 상승에 증시 훈풍', claim: '기술주 중심으로 온기', fact: '다우 0.86% 상승' },
      ],
    },
    [law, ny],
    changed(71513, '트럼프는 반도체법 서명 방침'),
  );
  assert.equal(out.headline, '트럼프 반도체법 서명 거부');
  assert.deepEqual(out.headlineIdeas, ['트럼프, 반도체법 서명 거부로 방침 뒤집어']);
  assert.equal(out.push, '트럼프, 대중 반도체 통제법 서명 안 해');
  const flows = out.flows as unknown as { title: string; claim: string }[];
  assert.equal(flows[0]!.title, law.title, '판단 낱말만 남기지 않고 소식 제목으로');
  assert.equal(flows[0]!.claim, law.short);
  // 바뀐 소식이 없는 이슈는 그대로
  assert.equal(flows[1]!.title, '뉴욕증시 상승에 증시 훈풍');
  assert.equal(flows[1]!.claim, '기술주 중심으로 온기');
});

test('큰 제목이 두 이슈를 묶어도 바뀐 소식을 놓치지 않고, 다른 이야기의 제목은 그대로 둔다', () => {
  const flows = [
    { ids: [70140], title: '코스피 0.44% 상승, 미중 무역휴전에 안도', claim: '', fact: '코스피 0.44% 상승 마감' },
    { ids: [68373], title: '미중 무역휴전 6개월 연장, 내년 7월까지', claim: '', fact: '무역휴전 6개월 연장' },
  ];
  const made = (headline: string) => withoutGuessedEffect({ headline, headlineIdeas: [], flows }, [kospi, truce], changed(68373)).headline;
  assert.equal(made('미중 무역휴전 6개월 연장, 코스피 0.44% 상승하며 관세 리스크 해소'), '미중 무역휴전 6개월 연장');
  assert.equal(made('코스피 0.44% 상승 마감, 미중 무역휴전 연장에 안도'), '코스피 0.44% 상승 마감, 미중 무역휴전 연장에 안도');
  assert.equal(made('SK하이닉스 13조 출자, AI 투자 본격화'), 'SK하이닉스 13조 출자, AI 투자 본격화');
  // 표시가 없는 날은 아무것도 건드리지 않는다
  const same = { headline: '트럼프, 반도체법 제동', flows };
  assert.equal(withoutGuessedEffect(same, [kospi, truce], new Map()), same);
});
