import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorLead, previewOf, sameAmounts } from '../briefing-script';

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

test('앵커 첫 문장: 인사를 떼고 그날 핵심 한 문장, 없으면 null', () => {
  assert.equal(
    anchorLead(['12월 5일 토요일 퇴근길 경제 브리핑입니다. 서울 아파트값은 2년 8개월 만에 하락세로 돌아섰고, 미국에서는 일자리가 예상과 달리 줄었습니다.', '서울 아파트값은 이번 주 0.01% 내렸는데요.']),
    '서울 아파트값은 2년 8개월 만에 하락세로 돌아섰고, 미국에서는 일자리가 예상과 달리 줄었습니다.',
  );
  assert.equal(anchorLead(['12월 5일 출근길 경제 브리핑입니다.', '코스피가 5% 넘게 내렸습니다. 외국인이 팔았습니다.']), '코스피가 5% 넘게 내렸습니다.');
  assert.equal(anchorLead([]), null);
  assert.equal(anchorLead(null), null);
});
