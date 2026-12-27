import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainEnd, plainText } from '../util/josa';

// 알림에 쓰는 존댓말 끝을 평어로(2026-12-19 사용자 '존댓말은 빼고 기사 제목처럼')
test('평어: 틀림없이 바꿀 수 있는 끝만 바꾼다', () => {
  assert.equal(plainEnd('예상보다 높게 나왔어요'), '예상보다 높게 나왔다');
  assert.equal(plainEnd('예상대로 동결됐어요'), '예상대로 동결됐다');
  assert.equal(plainEnd('대출 이자 부담이 커질 수 있어요.'), '대출 이자 부담이 커질 수 있다.');
  assert.equal(plainEnd('수출이 많아요'), '수출이 많다');
  assert.equal(plainEnd('올해 세 번째 인상이에요'), '올해 세 번째 인상이다');
  assert.equal(plainEnd('세계 낙폭 1위예요'), '세계 낙폭 1위다');
  assert.equal(plainEnd('금리 부담이 커져요'), '금리 부담이 커진다');
  assert.equal(plainEnd('기준금리를 내려요'), '기준금리를 내린다');
  assert.equal(plainEnd('예산안이 통과돼요'), '예산안이 통과된다');
  assert.equal(plainEnd('결정을 내렸습니다'), '결정을 내렸다');
  assert.equal(plainEnd('첫 사례입니다'), '첫 사례이다');
  // 못 바꾸는 해요체·물음은 null, 존댓말 끝이 아니면 그대로
  assert.equal(plainEnd('청약 기준을 바꿔요'), null);
  assert.equal(plainEnd('셈법이 어려워요'), null);
  assert.equal(plainEnd('금리를 올릴까요?'), null);
  assert.equal(plainEnd('코스피 5000선 붕괴'), '코스피 5000선 붕괴');
});

test('평어: 여러 문장은 못 바꾸는 문장 앞까지, 끝 마침표는 뗀다', () => {
  assert.equal(plainText('코스피가 3% 내렸어요. 외국인이 2조 원 팔았어요.'), '코스피가 3% 내렸다. 외국인이 2조 원 팔았다');
  assert.equal(plainText('코스피가 3% 내렸어요. 내일 결과를 봐요.'), '코스피가 3% 내렸다');
  assert.equal(plainText('내일 결과를 봐요.'), '');
});

test('주말 원고: 출근길·퇴근길을 그 브리핑 이름으로(2026-12-19 사용자 "주말인데 무슨 출근길이야")', async () => {
  const { slotWords } = await import('../briefing-script');
  const p = ['12월 19일 토요일 출근길 경제 브리핑입니다. 출퇴근길에 듣기 좋은 소식입니다.', '지금까지 출근길 경제 브리핑이었습니다.'];
  assert.deepEqual(slotWords(p, '오전'), ['12월 19일 토요일 오전 경제 브리핑입니다. 출퇴근길에 듣기 좋은 소식입니다.', '지금까지 오전 경제 브리핑이었습니다.']);
  assert.deepEqual(slotWords(['지금까지 퇴근길 경제 브리핑이었습니다.'], '오후'), ['지금까지 오후 경제 브리핑이었습니다.']);
  assert.deepEqual(slotWords(p, '출근길'), p);
  // 토·일엔 방금 끝난 거래 주가 '이번 주'(2026-12-26 '지난주 코스닥은 12월 17일보다 0.8% 낮은 수준에서 마감했습니다')
  assert.deepEqual(slotWords(['지난주 코스닥은 0.8% 낮은 수준에서 마감했습니다. 한편 지난주 기관은 코스피에서 순매수했습니다.'], '오전'), [
    '이번 주 코스닥은 0.8% 낮은 수준에서 마감했습니다. 한편 이번 주 기관은 코스피에서 순매수했습니다.',
  ]);
  // 견주는 말·다른 일은 그대로
  const kept = ['코스피는 지난주보다 2% 올랐습니다. 지난주 발표된 고용지표가 영향을 줬습니다.'];
  assert.deepEqual(slotWords(kept, '오전'), kept);
  // 12-26 오후 연습 첫 문장
  assert.deepEqual(slotWords(['지난주 S&P500은 약 2% 상승했습니다. 지난주 필라델피아 반도체 지수는 11% 올랐습니다.'], '오후'), ['이번 주 S&P500은 약 2% 상승했습니다. 이번 주 필라델피아 반도체 지수는 11% 올랐습니다.']);
  // 평일 원고는 손대지 않는다(평일의 '지난주'는 정말 앞 주)
  const weekday = ['지난주 코스닥은 0.8% 내렸습니다.'];
  assert.deepEqual(slotWords(weekday, '출근길'), weekday);
});

test('개조식: 끝을 떼어 명사로(2026-12-19 사용자 "매매가격 상승세 유지. 뭐 이런 문체로")', async () => {
  const { briefEnd, briefText } = await import('../util/josa');
  assert.equal(briefEnd('실거주 의무가 이어져 임대 목적 매입이 제한돼요.'), '실거주 의무가 이어져 임대 목적 매입 제한');
  assert.equal(briefEnd('대동과 제주대동이 법원에 회생절차를 신청했어요.'), '대동과 제주대동이 법원에 회생절차 신청');
  assert.equal(briefEnd('매매가격은 상승세를 유지했다'), '매매가격 상승세 유지');
  assert.equal(briefEnd('국제유가 하락했어요'), '국제유가 하락');
  assert.equal(briefEnd('정부가 대책을 논의하고 있어요.'), '정부 대책 논의 중');
  assert.equal(briefEnd('한국은행이 금리를 발표할 예정이에요.'), '한국은행 금리 발표 예정');
  assert.equal(briefEnd('환율이 1,480원을 넘었어요.'), '환율 1,480원 돌파');
  assert.equal(briefEnd('대출 이자 부담이 커졌어요.'), '대출 이자 부담 확대');
  assert.equal(briefEnd('올해 본예산보다 93조 원 많아요'), '올해 본예산보다 93조 원 많음');
  assert.equal(briefEnd('두 지표가 비슷해요'), '두 지표가 비슷함');
  assert.equal(briefEnd('3년 만에 처음이에요'), '3년 만에 처음');
  assert.equal(briefEnd('늘어날 것이에요'), null);
  assert.equal(briefEnd('이자가 늘어요'), null);
  assert.equal(briefEnd('엔비디아와 AMD가 각각 11% 넘게 오르며 AI 반도체주가 상승을 이끌었어요.'), '엔비디아와 AMD가 각각 11% 넘게 오르며 AI 반도체주가 상승 주도');
  assert.equal(briefEnd('구체적인 연구 결과는 아직 공개하지 않았어요.'), '구체적인 연구 결과는 아직 공개 안 함');
  assert.equal(briefEnd('시가총액은 1조 6,900억달러였어요.'), '시가총액은 1조 6,900억달러');
  assert.equal(briefEnd('가격이 끌어올랐어요'), null);
  assert.equal(briefEnd('10월 회의에서는 1.25%를 유지했어요.'), '10월 회의에서는 1.25% 유지');
  assert.equal(briefEnd('발표 뒤 물가 경계가 주식시장 해석에 반영되는지 봐요.'), '발표 뒤 물가 경계가 주식시장 해석에 반영되는지 확인');
  assert.equal(briefEnd('추가 인상은 한 차례에 그칠 것으로 봐요.'), '추가 인상은 한 차례에 그칠 것으로 전망');
  assert.equal(briefEnd('긴축 우려를 키우는지도 함께 확인해야 해요.'), '긴축 우려 키우는지도 함께 확인 필요');
  assert.equal(briefEnd('소비 체력을 가를 수 있어요.'), '소비 체력을 가를 수 있음');
  assert.equal(briefEnd('최종 결정으로 확정된 것은 아니에요.'), '최종 결정으로 확정된 것은 아님');
  assert.equal(briefEnd('전월세 상승률이 매매가격 상승률을 웃돌아'), '전월세 상승률이 매매가격 상승률 상회');
  // 사용자가 짚은 문장
  assert.equal(briefText('전셋값은 9.79%, 월세는 9.61% 올라 매매가격 상승률을 웃돌았어요.'), '전셋값 9.79%, 월세 9.61% 올라 매매가격 상승률 상회');
  assert.equal(briefText('외국인 매도가 확대됐어요. 코스피는 2.1% 내렸어요.'), '외국인 매도 확대, 코스피 2.1% 하락');
  assert.equal(briefText('이자가 늘어요'), '이자가 늘어요');
  // 마디 첫 낱말 조사도 뗀다(사용자 예: '매매가격 상승세 유지')
  assert.equal(briefText('매매가격은 상승세를 유지했어요.'), '매매가격 상승세 유지');
  assert.equal(briefText('일본은행이 기준금리를 예상대로 1.5%로 인상했어요'), '일본은행 기준금리 예상대로 1.5%로 인상');
  assert.equal(briefText('위례과천선은 28.25㎞, CTX는 64.4㎞ 구간을 연결할 계획이에요.'), '위례과천선 28.25㎞, CTX 64.4㎞ 구간 연결 계획');
  // 한 글자 줄기 꾸밈꼴은 그대로
  assert.equal(briefText('물가가 예상보다 더 오를 가능성을 경계해요.'), '물가 예상보다 더 오를 가능성 경계');
});

test('개조식 문단·형광펜(2026-12-19 사용자 "리포트 안에 내용도 개조식이 맞는듯")', async () => {
  const { briefText, briefMarked } = await import('../util/josa');
  assert.equal(briefText('외국인 매도가 확대됐어요. 코스피는 2.1% 내렸어요.', true), '외국인 매도 확대. 코스피 2.1% 하락.');
  const m = briefMarked('금리 인하 기대가 후퇴했어요. 대출 이자 부담이 커질 가능성이 커져요.', '금리 인하 기대가 후퇴했어요', true);
  assert.equal(m.text.startsWith('금리 인하 기대 후퇴.'), true);
  assert.equal(m.mark, '금리 인하 기대 후퇴');
  // 바꾼 글에서 구절을 못 찾으면 글·구절 그대로
  const keep = briefMarked('대출 이자 부담이 커져요.', '이자 부담이', true);
  assert.deepEqual(keep, { text: '대출 이자 부담이 커져요.', mark: '이자 부담이' });
  assert.equal(briefText('대출 이자 부담이 커질 가능성이 커져요.'), '대출 이자 부담이 커질 가능성 커짐');
  assert.equal(briefText('환율 부담이 어디로 향할지에 시선이 모여요.'), '환율 부담이 어디로 향할지에 시선 모임');
  assert.equal(briefText('구체적인 원인은 공개되지 않았어요.'), '구체적인 원인은 공개되지 않음');
});

test('평일 공휴일 원고: 이름은 오전·오후로, 정말 지난주인 말은 그대로(2026-12-27)', async () => {
  const { slotWords } = await import('../briefing-script');
  assert.deepEqual(slotWords(['2월 9일 화요일 출근길 경제 브리핑입니다. 지난주 코스닥은 0.8% 내렸습니다.'], '오전', false), ['2월 9일 화요일 오전 경제 브리핑입니다. 지난주 코스닥은 0.8% 내렸습니다.']);
});
