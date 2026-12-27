import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanUrgentBody, composeUrgent, haltNote, pickUrgentWhy, URGENT_CLOSE, URGENT_PREVIEW_TAIL, URGENT_TOP_LEVEL, urgentFreePart, urgentLevel, urgentMove, urgentPreviewSpeech, urgentPrompt, urgentTimeLabel, urgentWhy } from '../urgent';

test('시각: KST 오전·오후(2026-12-09 1분 긴급 브리핑)', () => {
  assert.equal(urgentTimeLabel(new Date('2026-12-04T05:15:00Z')), '오후 2시 15분');
  assert.equal(urgentTimeLabel(new Date('2026-12-04T00:30:00Z')), '오전 9시 30분');
  assert.equal(urgentTimeLabel(new Date('2026-12-04T03:00:00Z')), '오후 12시');
});

test('사이드카·서킷브레이커 풀이는 코드에 고정(매수·매도 구분, 없으면 null)', () => {
  assert.match(haltNote('코스피 매도 사이드카 발동')!, /프로그램 매도 주문을 5분 동안/);
  assert.match(haltNote('코스닥 매수사이드카 발동')!, /프로그램 매수 주문을 5분 동안/);
  assert.match(haltNote('사이드카 발동')!, /프로그램 주문을 5분 동안/);
  assert.match(haltNote('코스피 서킷브레이커 발동… 매도 사이드카도')!, /20분 동안 모두 멈추는/);
  assert.equal(haltNote('코스피 5% 급락'), null);
});

test('원고 붙이기: 첫 문장·풀이·끝 문장, Free는 무슨 일과 끝 한 마디', () => {
  const script = composeUrgent(['코스피가 약 5% 떨어지면서 매도 사이드카가 발동됐습니다.', '오늘 장이 어디서 마감할지가 관심입니다.'], '오후 2시 15분', '[속보] 코스피 매도 사이드카 발동');
  assert.equal(script[0], '오후 2시 15분, 1분 긴급 브리핑입니다. 코스피가 약 5% 떨어지면서 매도 사이드카가 발동됐습니다.');
  assert.match(script[1]!, /^사이드카는/);
  assert.equal(script.at(-1), URGENT_CLOSE);
  assert.equal(composeUrgent(['가.'], '오전 10시', '코스피 3% 급등').length, 2);
  // 사이드카 풀이는 제도 설명이라 Free도 듣는다. 원인이 없는 원고는 첫 문단과 풀이까지
  assert.deepEqual(urgentPreviewSpeech(script), [script[0], script[1], URGENT_PREVIEW_TAIL]);
});

// 2026-12-12 사용자 '푸시알림은 Free도 받게 하자. 그런데 이유는 프리미엄만 보게하고': Free는 원인 문장 앞까지
test('Free 부분: 원인 문장(why) 앞에서 멈추고, 둘째 문단부터는 보이지 않는다', () => {
  const why = '미국 증시 급락에 금리 인상 우려와 AI 데이터센터 자금난이 겹친 영향이라는 분석입니다.';
  const script = [
    '오전 9시 2분, 1분 긴급 브리핑입니다. 코스피가 장 초반 3.95% 하락하며 약세로 출발했습니다. 코스닥도 하락 출발해 국내 양대 시장이 모두 약세로 장을 열었습니다.',
    `뉴욕증시는 연준의 기준금리 인상 우려와 AI 데이터센터 자금난 우려가 겹쳐 크게 하락했습니다. ${why}`,
    '장 마감까지 코스피가 낙폭을 얼마나 줄일지가 관심입니다.',
    URGENT_CLOSE,
  ];
  assert.deepEqual(urgentFreePart(script, why), [script[0]]);
  // 원인이 첫 문단에 있으면 그 문장 앞까지
  const one = [`오후 2시 15분, 1분 긴급 브리핑입니다. 코스피가 약 5% 떨어졌습니다. ${why} 장 마감까지 흐름이 관심입니다.`, URGENT_CLOSE];
  assert.deepEqual(urgentFreePart(one, why), ['오후 2시 15분, 1분 긴급 브리핑입니다. 코스피가 약 5% 떨어졌습니다.']);
  // 저장된 why가 없으면 어림(urgentWhy)으로 자른다
  assert.deepEqual(urgentFreePart(one), ['오후 2시 15분, 1분 긴급 브리핑입니다. 코스피가 약 5% 떨어졌습니다.']);
  assert.equal(urgentPreviewSpeech(script, why).at(-1), URGENT_PREVIEW_TAIL);
  assert.ok(!urgentPreviewSpeech(script, why).join(' ').includes('우려'));
});

test('본문 다듬기: 겁주는 말·권유·기사에 없는 숫자가 든 문장은 빼고, 너무 짧으면 null', () => {
  const source = urgentPrompt([
    { title: '[속보] 코스피 4.83% 급락…매도 사이드카 발동', outlet: '연합뉴스', at: '2026-12-04T05:15:00Z', body: '코스피가 장중 4.83% 하락한 5,120선까지 밀렸다. 외국인이 1조2천억원어치를 순매도했다. 증권가는 미국 기술주 약세가 이어진 영향으로 봤다. 반도체 업종의 낙폭이 특히 컸다.' },
  ]);
  const good = [
    '코스피가 장중 약 5% 떨어지면서 매도 사이드카가 발동됐습니다. 외국인 매도가 몰리면서 지수가 크게 밀렸는데요.',
    '증권가에서는 미국 기술주 약세가 이어진 영향으로 풀이하고 있습니다. 기술주 중심으로 매도가 이어지면서 반도체 업종의 낙폭이 특히 컸다는 분석입니다.',
    '오늘 장이 어디서 마감할지, 외국인 매도가 오후에도 이어질지가 관심입니다.',
  ];
  const out = cleanUrgentBody(
    { paragraphs: [...good, '검은 금요일이 다시 찾아왔습니다. 지금이 기회라며 저가 매수에 나서 보세요. 코스피는 7% 더 빠질 수 있습니다.'] },
    source,
  );
  assert.deepEqual(out, good);
  // 기사·배경은 추가 긴축인데 원고가 거꾸로 '인하 기대'를 말하면 그 문장을 뺀다(2026-12-27)
  const rate = urgentPrompt([{ title: '코스피 급락', outlet: '연합뉴스', at: '2026-12-04T05:15:00Z', body: `${source} 연준이 기준금리를 추가 인상할 것이라는 우려도 커졌다.` }]);
  assert.deepEqual(cleanUrgentBody({ paragraphs: [good[0], `${good[1]} 기준금리 인하 기대가 약해진 것도 부담이 됐습니다.`, good[2]] }, rate), good);
  assert.equal(cleanUrgentBody({ paragraphs: ['코스피가 크게 떨어졌습니다.'] }, source), null);
  assert.equal(cleanUrgentBody(null, source), null);
});

// 2026-12-11 원고를 글로도 본다(원고 시트). 그날 원고가 자료 이야기를 해 변명처럼 읽혔고, 왜는 '미국 증시 급락 영향'에서 멈췄다
const source1211 = urgentPrompt(
  [{ title: '코스피, 美 증시 급락에 3.95% 하락 출발…5,139', outlet: '연합뉴스', at: '2026-12-11T00:02:00Z', body: '코스피는 전장보다 211.33포인트(3.95%) 내린 5,139.76으로 출발했다.' }],
  [{ title: '뉴욕증시, 추가 긴축·AI 투자 불안에 일제히 급락…다우 3.1%↓', outlet: '경향신문', at: '2026-12-10T22:02:00Z', body: '' }],
);
const keep1211 = [
  '코스피가 장 초반 약 4% 떨어진 채 출발했습니다. 간밤 뉴욕증시의 하락이 국내 증시로 이어졌습니다.',
  '연준의 추가 금리 인상 우려와 AI 투자 불안이 겹친 뉴욕증시 하락의 영향이라는 분석입니다. 간밤 다우지수는 약 3% 떨어졌습니다. 장 마감까지 하락 폭이 줄어들지가 관심입니다.',
];

test('[배경]: 급변 전 해외 시장 소식을 [기사] 뒤에 붙인다(없으면 [기사]만)', () => {
  assert.match(source1211, /\n\n\[배경\]\n1\. \(경향신문, 오전 7시 2분\) 뉴욕증시, 추가 긴축/);
  assert.doesNotMatch(urgentPrompt([{ title: '가', outlet: '연합뉴스', at: '2026-12-11T00:02:00Z', body: '' }]), /배경/);
});

test('자료 이야기(이번 보도는·기사에는·단정할 수는 없습니다)가 든 문장은 뺀다', () => {
  const out = cleanUrgentBody(
    {
      paragraphs: [
        `${keep1211[0]} 이번 보도는 개장 상황을 전한 것으로, 장중 흐름이 모두 확인된 것은 아닙니다. 기사에는 사이드카나 서킷브레이커 발동 여부가 언급되지 않았습니다.`,
        `${keep1211[1]} 다만 구체적 배경은 기사에 제시되지 않아 원인을 더 넓혀 단정할 수는 없습니다.`,
      ],
      why: '',
    },
    source1211,
  );
  assert.deepEqual(out, keep1211);
});

test('원인 문장: AI가 준 why가 본문에 그대로 있으면 그것, 없거나 걸러졌으면 어림', () => {
  const why = '연준의 추가 금리 인상 우려와 AI 투자 불안이 겹친 뉴욕증시 하락의 영향이라는 분석입니다.';
  assert.equal(pickUrgentWhy({ paragraphs: keep1211, why }, keep1211), why);
  assert.equal(pickUrgentWhy({ paragraphs: keep1211, why: '원인을 더 넓혀 단정할 수는 없습니다.' }, keep1211), why);
  assert.equal(pickUrgentWhy({ paragraphs: keep1211, why: '' }, keep1211), why);
});

test('원인 어림: 첫 문장·사이드카 풀이·다음에 볼 것·끝 문장은 건너뛴다(12-11 전 원고에 why가 없다)', () => {
  const old = [
    '오전 9시 2분, 1분 긴급 브리핑입니다. 코스피가 장을 3.95% 하락 출발하며 개장부터 큰 폭의 움직임을 보였습니다. 기사에는 사이드카나 서킷브레이커 발동 여부가 언급되지 않았습니다.',
    '미국 증시가 급락한 영향이 국내 증시에 이어진 것으로 풀이됩니다. 장 마감까지 하락 흐름이 이어질지가 관심입니다.',
    URGENT_CLOSE,
  ];
  assert.equal(urgentWhy(old), '미국 증시가 급락한 영향이 국내 증시에 이어진 것으로 풀이됩니다.');
  assert.equal(urgentWhy(['오후 2시, 1분 긴급 브리핑입니다. 코스피가 크게 떨어졌습니다.', '추가 하락 우려가 이어질지가 관심입니다.', URGENT_CLOSE]), null);
  assert.equal(urgentWhy(['사이드카는 선물 가격이 크게 움직일 때 시장을 진정시키는 장치로, 급락 우려가 클 때 발동됩니다.']), null);
});

test('급변 방향: 제목으로 내림·오름, 둘 다거나 없으면 null', () => {
  assert.equal(urgentMove('코스피, 美 증시 급락에 3.95% 하락 출발…5,139'), 'down');
  assert.equal(urgentMove('[속보] 코스피 매도 사이드카 발동'), 'down');
  assert.equal(urgentMove('코스닥 5% 급등, 매수 사이드카'), 'up');
  assert.equal(urgentMove('코스피 급락 딛고 반등'), null);
});

test('급변 세기: 지수 급변 1 < 사이드카 2 < 서킷브레이커 1·2·3단계 3·4·5(2026-12-25 번지면 한 번 더)', () => {
  assert.equal(urgentLevel('코스피, 美 증시 급락에 3.95% 하락 출발…5,139'), 1);
  assert.equal(urgentLevel('[속보] 코스피 매도 사이드카 발동'), 2);
  assert.equal(urgentLevel('코스닥 매수사이드카 발동…5분간 프로그램매매 정지'), 2);
  assert.equal(urgentLevel('코스피 8% 폭락에 서킷브레이커 발동…20분간 거래 중단'), 3);
  assert.equal(urgentLevel('코스닥 서킷브레이커가 발동됐다'), 3);
  assert.equal(urgentLevel('코스피 서킷브레이커 2단계 발동'), 4);
  assert.equal(urgentLevel('코스피 3단계 서킷브레이커 발동…장 종료'), 5);
  assert.equal(urgentLevel('코스피 사이드카 발동…서킷브레이커 우려도'), 2);
  assert.equal(urgentLevel('코스피 5% 급락, 사이드카 발동 가능성'), 1);
  assert.equal(urgentLevel('서킷브레이커 발동 기준은'), 1);
  assert.ok(urgentLevel('코스피 서킷브레이커 1단계 발동') <= URGENT_TOP_LEVEL);
});
