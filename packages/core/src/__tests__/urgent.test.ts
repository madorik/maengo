import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PREVIEW_TAIL } from '../briefing-script';
import { cleanUrgentBody, composeUrgent, haltNote, URGENT_CLOSE, urgentPreviewSpeech, urgentPrompt, urgentTimeLabel } from '../urgent';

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

test('원고 붙이기: 첫 문장·풀이·끝 문장, Free는 첫머리와 끝 한 마디', () => {
  const script = composeUrgent(['코스피가 약 5% 떨어지면서 매도 사이드카가 발동됐습니다.', '오늘 장이 어디서 마감할지가 관심입니다.'], '오후 2시 15분', '[속보] 코스피 매도 사이드카 발동');
  assert.equal(script[0], '오후 2시 15분, 1분 긴급 브리핑입니다. 코스피가 약 5% 떨어지면서 매도 사이드카가 발동됐습니다.');
  assert.match(script[1]!, /^사이드카는/);
  assert.equal(script.at(-1), URGENT_CLOSE);
  assert.equal(composeUrgent(['가.'], '오전 10시', '코스피 3% 급등').length, 2);
  const preview = urgentPreviewSpeech(script);
  assert.equal(preview.at(-1), PREVIEW_TAIL);
  assert.ok(preview.slice(0, -1).join(' ').length <= 230);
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
  assert.equal(cleanUrgentBody({ paragraphs: ['코스피가 크게 떨어졌습니다.'] }, source), null);
  assert.equal(cleanUrgentBody(null, source), null);
});
