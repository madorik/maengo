import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contextFactItems } from '@maengo/core/context';
import { basisLabel, factBases, findLinks, fixClaims, politicsToMarket, recentBases, sectionBases, trimVague, whenOf, cleanRowTitle, usShockRules, usSessionOvernight, staleHeadRules, DOMESTIC_CALL, marketLinkRules, overnightResultRules, sideStoryRules, cameOut, carryLines, carryRules, uncarried } from '../insight-rules';
import { reachFor } from '../market-preview';

// 2026-11-13 맞춤 인사이트 품질 검토에서 운영에 실제로 나간 문장들로 시험한다

const at = (v: string) => ({ value: v, updatedAt: '2026-11-13T00:00:00Z' });

test('때: 브리핑 날짜에서 본 오늘 아침·오늘·어제·그제·n일 전(한국 시각)', () => {
  assert.deepEqual(whenOf('2026-11-12T23:18:00Z', '2026-11-13'), { when: '오늘 아침', days: 0 }); // 11-13 08:18
  assert.deepEqual(whenOf('2026-11-13T06:40:00Z', '2026-11-13'), { when: '오늘', days: 0 }); // 15:40
  assert.deepEqual(whenOf('2026-11-11T05:56:00Z', '2026-11-13'), { when: '그제', days: 2 });
  assert.deepEqual(whenOf('2026-11-12T14:00:00Z', '2026-11-13'), { when: '어제', days: 1 }); // 11-12 23:00
  assert.deepEqual(whenOf('2026-11-08T10:12:00Z', '2026-11-13'), { when: '5일 전', days: 5 });
});

test('최근 소식 꼬리표: 때와 한 일을 서버가, 대상 이름만 AI가', () => {
  const [b] = recentBases([{ clusterId: 24347, title: '엔비디아 이사회, 젠슨 황 CEO 해임 논의', at: '2026-11-12T23:18:00Z', listened: true, read: true, starred: false }], '2026-11-13');
  assert.equal(b!.line, '(오늘 아침, 끝까지 들음·열어 봄) 엔비디아 이사회, 젠슨 황 CEO 해임 논의');
  assert.equal(basisLabel(b!, '엔비디아'), '오늘 아침 들은 엔비디아 소식');
  assert.equal(basisLabel(b!, '엔비디아 소식'), '오늘 아침 들은 엔비디아 소식');
  assert.equal(basisLabel(b!, ''), '오늘 아침 들은 소식');
  const [s] = recentBases([{ clusterId: 20625, title: '코스피 5,000선 붕괴', at: '2026-11-08T10:12:00Z', listened: true, read: false, starred: true }], '2026-11-13');
  assert.equal(basisLabel(s!, '코스피'), '5일 전 북마크한 코스피 소식');
});

test('분야 꼬리표: 본 게 적으면 자주 보는이 아니라 고른 분야', () => {
  assert.equal(sectionBases(['정치'], false)[0]!.label, '고른 정치 분야');
  assert.equal(sectionBases(['경제'], true)[0]!.label, '자주 보는 경제');
});

test('사정: 신경 쓰는 것·일이 먼저, 안 해요는 참고로, 분야를 통째로 고른 관심은 뺀다', () => {
  const ctx = {
    int_economy: at('kr_stock,us_stock,fx_rate,crypto,deposit,dividend,tax'), // 카드 한 번 = 통째
    int_real_estate: at('rebuild'), // 설정에서 하나만 고름
    focus: at('loan,house_price'),
    stock: at('no'),
    loan: at('fixed'),
    job: at('maker'),
    carrier: at('skt'),
  };
  const { bases, notes } = factBases(contextFactItems(ctx));
  assert.deepEqual(
    bases.map((b) => b.label),
    ['신경 쓰는 대출 이자', '신경 쓰는 집값', '제조 일', '고정금리 대출', '관심 있는 재건축·재개발', 'SKT'],
  );
  assert.equal(bases[0]!.id, 'F1');
  assert.deepEqual(notes, ['주식은 안 해요']);
});

test('막연한 끝맺음 잘라 내기(검토에서 27개 중 25개)', () => {
  assert.equal(
    trimVague('엔비디아 젠슨 황 CEO 사임으로 기술주 전반에 경영진 리스크가 퍼졌어요. 미국 주식을 하고 있다면, 보유한 빅테크 기업의 경영 안정성이나 관련 산업의 변동성을 면밀히 살펴보세요.'),
    '엔비디아 젠슨 황 CEO 사임으로 기술주 전반에 경영진 리스크가 퍼졌어요.',
  );
  assert.equal(trimVague('은행지주 CEO 연임 요건이 강화되면 은행의 경영 안정성에도 변화가 생겨요. 관심 있는 금융주나 예금 환경에 어떤 영향을 줄지 지켜보세요.'), '은행지주 CEO 연임 요건이 강화되면 은행의 경영 안정성에도 변화가 생겨요.');
  assert.equal(trimVague('앤스로픽의 자금 조달이 AI 데이터센터 인프라 투자의 지속성으로 어떻게 이어질지 확인해 보세요.'), '');
  assert.equal(trimVague('지난번 야권의 정부 책임론 제기 소식을 본 적 있죠. 정치권에서 어떤 대응책이 나오는지 관심을 두고 지켜보세요.'), '지난번 야권의 정부 책임론 제기 소식을 본 적 있죠.');
  // 구체적인 확인거리는 남긴다
  const concrete = '주택담보대출 금리가 오르면 매달 이자가 늘어요. 은행별 금리 공지를 확인해 보세요.';
  assert.equal(trimVague(concrete), concrete);
  assert.equal(trimVague('KB캐피탈 이용자라면 홈페이지 보안 공지를 확인해 보세요.'), 'KB캐피탈 이용자라면 홈페이지 보안 공지를 확인해 보세요.');
  // 숫자 속 마침표에서 자르지 않는다
  assert.equal(trimVague('코스피가 5342.73으로 0.6% 내렸어요.'), '코스피가 5342.73으로 0.6% 내렸어요.');
});

test('정치 소식을 증시로 잇는 말은 요약에 증시 얘기가 있을 때만', () => {
  assert.equal(politicsToMarket('politics', '이재명 대통령 국정 지지율 39%…부정 평가 50%', '정치적 불확실성이 커지면 국내 증시의 투자 심리가 더욱 위축될 수 있어요.'), true);
  assert.equal(politicsToMarket('politics', '이재명 대통령, 국내 증시 저평가 강조하며 자본시장 개혁 예고', '주주 환원 확대가 국내 주식에 닿아요.'), false);
  assert.equal(politicsToMarket('finance', '코스피 하락', '증시가 흔들려요.'), false);
});

test('근거에 없는 때·분야 말 바로잡기', () => {
  assert.equal(fixClaims('지난주 들은 엔비디아 관련 소식이 결국 CEO 사임으로 이어졌어요.', { seen: true, oldest: 0 }), '들은 엔비디아 관련 소식이 결국 CEO 사임으로 이어졌어요.');
  assert.equal(fixClaims('지난주 들은 소식이에요.', { seen: true, oldest: 6 }), '지난주 들은 소식이에요.');
  assert.equal(fixClaims('부동산 분야를 자주 보는 만큼', { seen: false, oldest: 0 }), '부동산 분야를 고른 만큼');
});

test('이어지는 이야기: 묶음 중심 벡터 코사인 0.72부터', () => {
  const v = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const links = findLinks(
    [
      { id: 1, vec: v(0) },
      { id: 2, vec: v(80) },
      { id: 3, vec: null },
    ],
    [
      { basisId: 'R1', vec: v(30) }, // 1과 cos 0.87, 2와 0.64
      { basisId: 'R2', vec: v(50) }, // 1과 cos 0.64, 2와 0.87
    ],
  );
  assert.deepEqual([...links], [[1, ['R1']], [2, ['R2']]]);
});

test('글 속 ○○ 들은/읽은은 근거의 때·한 일대로, 가졌다고 알려 주지 않았으면 보유한을 뺀다', async () => {
  const { alignReadClaim, dropOwnership } = await import('../insight-rules');
  const [today] = recentBases([{ clusterId: 1, title: '엔비디아 해임 논의', at: '2026-11-13T06:40:00Z', listened: true, read: false, starred: false }], '2026-11-13');
  assert.equal(alignReadClaim('어제 들은 엔비디아의 다음 장', today), '오늘 들은 엔비디아의 다음 장');
  const [old] = recentBases([{ clusterId: 2, title: '코스피 5,000선 붕괴', at: '2026-11-07T12:33:00Z', listened: false, read: true, starred: false }], '2026-11-13');
  assert.equal(alignReadClaim('6일 전 들은 코스피 하락 소식이 더 깊어지고 있어요.', old), '6일 전 읽은 코스피 하락 소식이 더 깊어지고 있어요.');
  const keyword = { id: 'K1', kind: 'keyword' as const, label: '내 키워드 세금·정책', line: '' };
  assert.equal(dropOwnership('보유한 부동산의 세 부담이 달라질 수 있어요.', keyword), '부동산의 세 부담이 달라질 수 있어요.');
  const owns = { id: 'F1', kind: 'fact' as const, label: '1주택', line: '집이 한 채 있어요' };
  assert.equal(dropOwnership('보유한 집의 세 부담이 달라질 수 있어요.', owns), '보유한 집의 세 부담이 달라질 수 있어요.');
});

test("화면 글에 '돈 쪽'은 '경제 쪽'으로", async () => {
  const { plainWords } = await import('../insight-rules');
  assert.equal(plainWords('엔비디아 CEO 사임 여파와 시장의 흐름, 오늘 돈 쪽 소식'), '엔비디아 CEO 사임 여파와 시장의 흐름, 오늘 경제 쪽 소식');
  // 지수처럼 소수점 있는 큰 수는 쉼표를 넣고, 해·지수 선·이미 쉼표가 있는 수는 그대로(2026-12-07 '5223.94에 마감')
  assert.equal(plainWords('장중 5128.12까지 밀렸다가 5223.94에 끝났어요'), '장중 5,128.12까지 밀렸다가 5,223.94에 끝났어요');
  assert.equal(plainWords('2026년 코스피 5000선, 나스닥 23,456.78, 환율 1473.5원, 0.34%'), '2026년 코스피 5000선, 나스닥 23,456.78, 환율 1,473.5원, 0.34%');
});

test('AI 카드를 예전에(로봇 없이 5개) 누른 회원도 통째로 고른 관심으로 본다', () => {
  const old = factBases(contextFactItems({ int_ai: at('model,invest,service,work,rules') }));
  assert.equal(old.bases.length, 0);
  const picked = factBases(contextFactItems({ int_ai: at('robot') }));
  assert.deepEqual(picked.bases.map((b) => b.label), ['관심 있는 로봇']);
});

test('신경 쓰는 경제 부문은 많이 골라도 하나하나가 근거(카드처럼 통째로 버리지 않는다)', () => {
  const { bases } = factBases(contextFactItems({ focus: at('kr_stock,us_stock,crypto,fx,deposit,loan,home,house_price') }));
  assert.equal(bases.length, 8);
  assert.equal(bases[0]!.line, '요즘 국내 주식을 신경 써요');
});

test('내 계정 오늘 퇴근길(11-13)에서 본 것: 확인한도 근거대로, 지켜볼 필요가 있어요도 자른다', async () => {
  const { alignReadClaim } = await import('../insight-rules');
  const [b] = recentBases([{ clusterId: 1, title: '앤트로픽 IPO 로드쇼 시작', at: '2026-11-11T00:34:00Z', listened: true, read: false, starred: false }], '2026-11-13');
  assert.equal(alignReadClaim('3일 전 확인한 앤스로픽 IPO 추진이 흥행으로 이어졌어요.', b), '그제 들은 앤스로픽 IPO 추진이 흥행으로 이어졌어요.');
  assert.equal(trimVague('사임으로 이어지며 주가가 14% 폭락 후 내림세로 마감했어요. 새로운 경영진이 핵심 사업을 안정적으로 이끌지 지켜볼 필요가 있어요.'), '사임으로 이어지며 주가가 14% 폭락 후 내림세로 마감했어요.');
});

// 형식 13(2026-11-16 사용자: 오늘 뉴스가 나한테 무슨 영향인지 알려 줘야 인사이트, '나에게' 같은 꼬리표 말고 글로)
test('큰 제목: 회원 꾸밈말(하시는·신경 쓰는·관심 있는·어제 들은)은 빼고 사정 이름만, 사정 이름이 글에 있는지, 지어낸 숫자', async () => {
  const { plainHeadline, mentionsBasis, unknownNumber } = await import('../insight-rules');
  // 2026-12-01 사용자: '하시는, 신경 쓰는 이런 걸로 핵심 요약 타이틀에 넣지 마'
  assert.equal(plainHeadline('하시는 미국 주식, 이번 하락은 엔비디아만의 악재예요'), '미국 주식, 이번 하락은 엔비디아만의 악재예요');
  assert.equal(plainHeadline('신경 쓰는 대출 이자, 내려갈 때가 늦어져요'), '대출 이자, 내려갈 때가 늦어져요');
  assert.equal(plainHeadline('관심 있는 반도체, 수출이 실적 기대를 키워요'), '반도체, 수출이 실적 기대를 키워요');
  assert.equal(plainHeadline('어제 들은 엔비디아 소식, 청문회가 이틀 남았어요'), '엔비디아 소식, 청문회가 이틀 남았어요');
  assert.equal(plainHeadline('경제 분야, 급락장에도 실적 안정주는 올랐어요'), '급락장에도 실적 안정주는 올랐어요');
  assert.equal(plainHeadline('어제 들은 소식, 해임 논의가 사임으로 이어졌어요'), '해임 논의가 사임으로 이어졌어요');
  // 사정 이름이 없는 일반 제목은 그대로
  assert.equal(plainHeadline('엔비디아 악재, 반도체 전체로 번지진 않았어요'), '엔비디아 악재, 반도체 전체로 번지진 않았어요');
  assert.equal(plainHeadline('비트코인 5만 달러 탈환… 코인 투자 숨통'), '비트코인 5만 달러 탈환, 코인 투자 숨통');
  assert.equal(plainHeadline('연준 또 인상…대출 이자 내릴 날 멀어져', true), '연준 또 인상…대출 이자 내릴 날 멀어져');
  assert.equal(plainHeadline('연준 또 인상…대출 이자 내릴 날 멀어져', false), '연준 또 인상, 대출 이자 내릴 날 멀어져');

  assert.equal(mentionsBasis('하시는 미국 주식, 이번 하락은 엔비디아만의 악재예요', '국내·미국 주식'), true);
  assert.equal(mentionsBasis('하시는 IT·개발 일, 반복 코딩 시간을 줄일 모델이 나왔어요', 'IT·개발 일'), true);
  assert.equal(mentionsBasis('반도체 밖 업종은 이익 전망이 내려갔어요', '제조 일'), false);
  assert.equal(mentionsBasis('해임 논의 뒤 엔비디아 경영 공백이 길어져요', '어제 들은 소식'), true);

  const src = '젠슨 황 사임 후 엔비디아 4.34% 하락 마감. AMD와 브로드컴은 5% 넘게 올랐다. 수도권 4만 4천 가구, 2,077억 원';
  assert.equal(unknownNumber('엔비디아는 4.34% 내렸고, AMD·브로드컴은 5% 넘게 올랐어요.', src), false);
  assert.equal(unknownNumber('롯데건설 영업이익 2077억 원', src), false);
  assert.equal(unknownNumber('엔비디아 7% 급락', src), true);
});

test('알림 한 줄: 단정형 줄은 그대로, 느낌표·따옴표는 뺀다(형식 16)', async () => {
  const { cleanPushLine } = await import('../insight-rules');
  const source = '한국은행이 기준금리를 3.00%에서 3.25%로 0.25%p 올렸어요. 엔비디아와 AMD가 8% 넘게 내렸어요.';
  assert.equal(cleanPushLine('기준금리 0.25%p 인상, 이자 오른다', source), '기준금리 0.25%p 인상, 이자 오른다');
  assert.equal(cleanPushLine('"엔비디아 8% 급락"!! 반도체 휘청', source), '엔비디아 8% 급락 반도체 휘청');
  // 존댓말 끝은 버린다(2026-12-19 사용자 '존댓말은 빼고 기사 제목처럼')
  assert.equal(cleanPushLine('기준금리 0.25%p 인상, 이자가 올라요', source), '');
  assert.equal(cleanPushLine('기준금리 0.25%p 올렸습니다', source), '');
  // 말줄임표는 나쁜 소식에만(2026-12-10 '나쁜 소식에만 ... 붙여도 돼'), 좋은 소식은 쉼표로
  assert.equal(cleanPushLine('기준금리 0.25%p 인상… 대출 이자 공포', source), '기준금리 0.25%p 인상…대출 이자 공포');
  assert.equal(cleanPushLine('엔비디아 8% 급락 뒤 반등… 개미 안도', source), '엔비디아 8% 급락 뒤 반등, 개미 안도');
});

test('알림 한 줄: 물음이면 버린다(사용자: 왜 이렇게 물음표로 끝내)', async () => {
  const { cleanPushLine } = await import('../insight-rules');
  const source = '한국은행이 기준금리를 3.25%로 올렸어요.';
  assert.equal(cleanPushLine('금리 3.25%로 인상, 국내 주식엔 악재일까요?', source), '');
  assert.equal(cleanPushLine('기준금리 인상, 대출 이자는？', source), '');
});

test('알림 한 줄: 길거나, 소식에 없는 숫자, 투자 권유, 낚시 말이면 버린다', async () => {
  const { cleanPushLine, PUSH_MAX } = await import('../insight-rules');
  const source = '엔비디아와 AMD가 8% 넘게 내렸어요.';
  assert.equal(cleanPushLine('가'.repeat(PUSH_MAX + 1), source), '');
  assert.equal(cleanPushLine('엔비디아 12% 급락했어요', source), '');
  assert.equal(cleanPushLine('엔비디아 급락, 지금 매수할 때예요', source), '');
  assert.equal(cleanPushLine('엔비디아 8% 급락, 지금 사야 할 때', source), '');
  assert.equal(cleanPushLine('경악 엔비디아 8% 급락', source), '');
  // 결과를 일부러 가리는 말·부호와 같은 뜻 동사 겹침(2026-12-19 제목 점검)
  assert.equal(cleanPushLine('엔비디아 8% 급락, 알고 보니', source), '');
  assert.equal(cleanPushLine('엔비디아 8% 급락, 이유는', source), '');
  assert.equal(cleanPushLine('엔비디아 -8% 떨어졌다', source), '');
  assert.equal(cleanPushLine('엔비디아 8% 떨어졌다', source), '엔비디아 8% 떨어졌다');
  // 경제 헤드라인 말은 쓴다(2026-12-10 사용자 '자극적인 타이틀을 걸어')
  assert.equal(cleanPushLine('엔비디아 8% 급락, 반도체 쇼크', source), '엔비디아 8% 급락, 반도체 쇼크');
  assert.equal(cleanPushLine('엔비디아 8% 급락…내 돈 어쩌나', source), '');
  assert.equal(cleanPushLine('엔비디아 8% 급락…돈 빠진다', source), '');
  assert.equal(cleanPushLine('   ', source), '');
});

test('알림 한 줄: 매도 사이드카 같은 사실은 권유가 아니다', async () => {
  const { cleanPushLine } = await import('../insight-rules');
  const source = '코스피가 장중 4.6% 급락해 매도 사이드카가 발동됐어요.';
  assert.equal(cleanPushLine('코스피 4.6% 급락, 매도 사이드카 발동', source), '코스피 4.6% 급락, 매도 사이드카 발동');
});

test('알림 한 줄: 핵심 이슈만(형식 17) — 사정 이름 머리말은 떼고, 사정에 주는 해석·앱 안내 말이면 버린다', async () => {
  const { cleanPushLine } = await import('../insight-rules');
  const source = '코스피가 장중 4.6% 급락했어요. SK하이닉스는 하루 만에 11% 넘게 내렸어요.';
  const labels = ['국내 주식', '대출 이자'];
  assert.equal(cleanPushLine('국내 주식, 코스피 4.6% 급락', source, labels), '코스피 4.6% 급락');
  assert.equal(cleanPushLine('국내 주식에 AI주 변동성 커졌어요', source, labels), '');
  assert.equal(cleanPushLine('SK하이닉스 하루 11% 급락', source, labels), 'SK하이닉스 하루 11% 급락');
  assert.equal(cleanPushLine('출근길 브리핑 · 소식 10개', source, labels), '');
  assert.equal(cleanPushLine('코스피 급락 소식이 도착했어요', source, labels), '');
});

test('알림 본문: 같은 이슈의 사실 한 줄, 길거나 제목과 같거나 안내 말이면 비운다(형식 17)', async () => {
  const { cleanPushNote, PUSH_NOTE_MAX } = await import('../insight-rules');
  const source = '코스피가 장중 4.6% 급락해 매도 사이드카가 발동됐어요. 외국인은 2조 원 넘게 순매도했어요.';
  assert.equal(cleanPushNote('장 초반 매도 사이드카까지 발동했다!', source, '코스피 4.6% 급락'), '장 초반 매도 사이드카까지 발동했다');
  assert.equal(cleanPushNote('장 초반 매도 사이드카까지 발동했어요', source, '코스피 4.6% 급락'), '');
  assert.equal(cleanPushNote('코스피 4.6% 급락', source, '코스피 4.6% 급락'), '');
  // 쉼표·띄어쓰기만 다른 되풀이도 비운다(2026-12-27 연습)
  assert.equal(cleanPushNote('코스피 장중 4.6% 급락', source, '코스피, 장중 4.6% 급락'), '');
  assert.equal(cleanPushNote('가'.repeat(PUSH_NOTE_MAX + 1), source, '제목'), '');
  assert.equal(cleanPushNote('출근길 브리핑 · 소식 10개', source, '제목'), '');
  assert.equal(cleanPushNote('외국인 7조 원 순매도', source, '제목'), '');
  assert.equal(cleanPushNote('왜 이렇게 빠졌을까요?', source, '제목'), '');
});

test('알림 본문: 저가 매수세는 사실이라 남기고, 저가 매수 권유는 버린다', async () => {
  const { cleanPushNote } = await import('../insight-rules');
  const source = '나스닥은 장중 4.6% 급락했다가 저가 매수세가 들어와 0.62% 하락으로 마감했어요.';
  assert.equal(cleanPushNote('저가 매수세가 들어와 0.62% 하락 마감했다', source, '나스닥 장중 4.6% 급락'), '저가 매수세가 들어와 0.62% 하락 마감했다');
  assert.equal(cleanPushNote('지금이 저가 매수 기회예요', source, '나스닥 장중 4.6% 급락'), '');
});

test('형식 21 품질: 제도 풀이 근거·막연한 끝맺음·마침표 제목·막연한 확인거리(2026-12-04 운영)', async () => {
  const { DEFINITION, VAGUE_RESULT, plainHeadline: head, vagueWatch: vague } = await import('../insight-rules');
  assert.ok(DEFINITION.test('사이드카는 시장 급변 때 매매를 일시 중단하는 장치예요'));
  assert.ok(DEFINITION.test('이번 조치는 시장 안정과 투자자 보호를 위한 장치예요'));
  assert.ok(!DEFINITION.test('외국인이 반도체주를 1조 원 넘게 순매도했어요'));
  assert.ok(VAGUE_RESULT.test('국내 주식 가격 변동이 커지고 있어요.'));
  assert.ok(!VAGUE_RESULT.test('대출 금리가 내려갈 때가 늦어져요'));
  assert.equal(head('국내 주식, 변동이 커졌어요.'), '국내 주식, 변동이 커졌어요');
  assert.ok(vague('코스피 급락 뒤 시장 안정 여부'));
  assert.ok(!vague('12월 10일 미국 11월 소비자물가'));
});

test('이슈 카드: 같은 사건은 카드로, 숫자가 이 회원 소식에 없으면 그대로(2026-12-04)', async () => {
  const { issueCardOf, mergeIssueCard } = await import('../insight-rules');
  const first = {
    text: '자금이 빠졌어요',
    title: '비트코인 ETF',
    claim: '현물 ETF에서 자금이 빠져나갔어요',
    figure: { value: '-2억4,500만달러', label: '하루 순유출' },
    reasons: ['FBTC에서 2억 355만 달러가 빠졌어요'],
    effect: '코인 쪽 수요가 약해져요',
    tag: '신경 쓰는 코인',
  };
  const card = issueCardOf(first);
  assert.equal('effect' in card, false);
  assert.equal('tag' in card, false);
  const other = { text: '다른 글', title: '미국 가상자산 ETF', claim: '다른 한 줄', figure: { value: '-2억355만달러', label: 'FBTC' }, counter: '남는 반대 신호', effect: '이 회원 의미', tag: '신경 쓰는 미국 주식' };
  const src = '피델리티 FBTC에서 2억 355만 달러, 합계 2억4,500만 달러가 빠졌어요';
  const merged = mergeIssueCard(other, card, src);
  assert.equal(merged.title, '비트코인 ETF');
  assert.equal(merged.figure?.value, '-2억4,500만달러');
  assert.equal(merged.text, '현물 ETF에서 자금이 빠져나갔어요');
  assert.equal(merged.counter, undefined);
  // 회원마다 다른 부분은 그대로
  assert.equal(merged.effect, '이 회원 의미');
  assert.equal(merged.tag, '신경 쓰는 미국 주식');
  // 카드 숫자가 이 회원 소식 글에 없으면 바꾸지 않는다
  assert.equal(mergeIssueCard(other, card, '숫자 없는 글').title, '미국 가상자산 ETF');
});

test('알림 한 줄: 소식 글이 배경으로 다시 짚은 지난 일이면 버린다(2026-12-07 월요일 아침 "코스피 5.01% 급락")', async () => {
  const { stalePush } = await import('../insight-rules');
  const source =
    '코스피 급락장서 실적 안정주 20종목 평균 5.6% 상승\n실적 안정성이 높은 20개 종목은 코스피가 10월 30일부터 11월 25일까지 18.03% 하락하는 동안 평균 5.60% 상승했어요. 기사에 따르면 코스피는 12월 4일 5.01% 하락해 5241.55에 마감했고, 장중에는 매도 사이드카가 발동됐어요.';
  assert.equal(stalePush('코스피 5.01% 급락', source, '2026-12-07'), true);
  assert.equal(stalePush('코스피 12월 4일 5.01% 하락', source, '2026-12-07'), true);
  // 그 기사가 새로 알린 것은 그대로
  assert.equal(stalePush('하락장에 실적 안정주 5.6% 상승', source, '2026-12-07'), false);
  // 이틀 안의 날짜(어제·오늘)와 앞으로의 날짜는 지난 일이 아니다
  assert.equal(stalePush('코스피 5.01% 급락', source, '2026-12-05'), false);
  assert.equal(stalePush('12월 10일 FOMC 금리 결정', '미국 연준은 12월 10일 금리를 결정해요.', '2026-12-07'), false);
  // '지난 D일'도 날짜로 본다(오늘이 7일이면 지난 28일은 지난달)
  assert.equal(stalePush('엔비디아 8% 급락', '엔비디아는 지난 3일 8% 내렸어요.', '2026-12-07'), true);
  assert.equal(stalePush('엔비디아 8% 급락', '엔비디아는 지난 6일 8% 내렸어요.', '2026-12-07'), false);
  assert.equal(stalePush('지난 28일 금리 동결', '한국은행은 지난 28일 금리를 동결했어요.', '2026-12-07'), true);
  // 숫자가 날짜 없는 문장에도 나오면 오늘 소식이다
  assert.equal(stalePush('코스피 5.01% 급락', '코스피가 5.01% 내렸어요. 12월 4일에도 5.01% 내린 적이 있어요.', '2026-12-07'), false);
  // 숫자 없는 줄은 날짜로만 본다
  assert.equal(stalePush('기준금리 2년 만에 인상', '한국은행이 기준금리를 올렸어요.', '2026-12-07'), false);
  // 1월 브리핑의 12월 날짜는 지난해
  assert.equal(stalePush('12월 30일 코스피 3% 급락', '코스피는 12월 30일 3% 내렸어요.', '2027-01-05'), true);
});

test('오늘의 이슈 줄 제목: 헤드라인 꼴은 그대로, 소식에 없는 숫자·물음·낚시 말이면 이름표로', () => {
  const source = '테슬라와 스페이스X의 합병 협상이 결렬되며 테슬라 주가가 10.36% 하락했어요. 비트코인이 5만1000달러선을 회복했어요.';
  const back = ['테슬라 주가', '하락 전환', '테슬라, 합병 무산에 급락'];
  assert.equal(cleanRowTitle('테슬라 합병 결렬 쇼크!', source, back), '테슬라 합병 결렬 쇼크');
  assert.equal(cleanRowTitle('비트코인 5만1000달러 탈환', source, back), '비트코인 5만1000달러 탈환');
  // 소식에 없는 숫자(12%)
  assert.equal(cleanRowTitle('테슬라 12% 폭락', source, back), '테슬라 주가');
  // 물음·낚시 말
  assert.equal(cleanRowTitle('테슬라 어디까지 떨어지나?', source, back), '테슬라 주가');
  assert.equal(cleanRowTitle('테슬라 역대급 쇼크', source, back), '테슬라 주가');
  // 이름표가 비면 다음 것
  assert.equal(cleanRowTitle('', source, ['', '하락 전환']), '하락 전환');
  // 말줄임표는 나쁜 소식에만(2026-12-10 '나쁜 소식에만 ... 붙여도 돼'), 대신 쓰는 기사 제목도 같은 기준. 흐름이 부담(minus)이 아니면 쉼표
  assert.equal(cleanRowTitle('테슬라 합병 결렬… 쇼크', source, back), '테슬라 합병 결렬…쇼크');
  assert.equal(cleanRowTitle('테슬라 합병 결렬… 쇼크', source, back, false), '테슬라 합병 결렬, 쇼크');
  assert.equal(cleanRowTitle('비트코인 5만1000달러 탈환… 코인 숨통', source, back), '비트코인 5만1000달러 탈환, 코인 숨통');
  assert.equal(cleanRowTitle('', source, ['', '비트코인 회복…ETF 유입']), '비트코인 회복, ETF 유입');
});

test("밤사이 미국 급변(2026-12-17): 화~토 출근길 소식에 있으면 규칙, 퇴근길·일요일·월요일·미국 휴장 뒤·없으면 빈 문자열", () => {
  const items = [
    { clusterId: 1, title: "연준 2027년 추가 인상 시사", short: "파월 의장이 내년에도 인상 가능성을 열어 뒀어요" },
    { clusterId: 2, title: "뉴욕증시, 추가 긴축·AI 투자 불안에 일제히 급락…다우 3.1%↓", short: "" },
  ];
  const rule = usShockRules(items, "2026-12-11", false);
  assert.match(rule, /소식 id 2\)/);
  assert.match(rule, /headline·push·첫 흐름은 이 급변으로/);
  assert.equal(usShockRules(items, "2026-12-11", true), "");
  assert.equal(usShockRules(items, "2026-12-13", false), "", "일요일 아침: 토요일엔 미국 장이 없다");
  assert.equal(usShockRules(items, "2026-12-14", false), "", "월요일 아침");
  assert.equal(usShockRules(items, "2026-12-26", false), "", "12-25 미국 휴장 다음 날");
  assert.notEqual(usShockRules(items, "2026-12-12", false), "", "토요일 아침: 금요일 미국 장");
  assert.equal(usShockRules([items[0]!, { clusterId: 3, title: "뉴욕증시, 엔비디아 부진에 하락…나스닥 2.4%↓" }], "2026-12-11", false), "");
  assert.notEqual(usShockRules([{ clusterId: 4, title: "미국 주식 휘청", short: "나스닥 3.2% 급락했어요" }], "2026-12-16", false), "", "한 줄 요약으로도");
  assert.ok(usSessionOvernight("2026-12-15") && !usSessionOvernight("2026-12-14"));
});

test('출근길 큰 제목에 하루 지난 소식을 쓰지 않는다(2026-12-19, 12-18 출근길 실제 목록)', () => {
  const items = [
    { clusterId: 1, publishedAt: '2026-12-16T21:14:00Z' }, // 12-17 06:14 애플·마이크론 계약에 뉴욕증시 상승(미국 12-16 장)
    { clusterId: 2, publishedAt: '2026-12-17T12:18:00Z' }, // 12-17 21:18 영국 금리 동결
    { clusterId: 3, publishedAt: '2026-12-17T21:34:00Z' }, // 12-18 06:34 미국 가치주 PER
    { clusterId: 4, publishedAt: null },
  ];
  const rule = staleHeadRules(items, '2026-12-18', false);
  assert.match(rule, /소식 id 1는/);
  assert.doesNotMatch(rule, /id 1, 2/);
  // 월요일 아침(밤사이 미국 장 없음)엔 붙이지 않는다
  assert.equal(staleHeadRules(items, '2026-12-14', false), '');
  // 퇴근길(평일)은 그날 출근길(07:10) 전 소식을 가린다(2026-12-25). 주말 오후는 붙이지 않는다
  assert.match(staleHeadRules([...items, { clusterId: 5, publishedAt: '2026-12-18T05:00:00Z' }], '2026-12-18', true), /소식 id 1, 2, 3는 퇴근길 기준 10시간/);
  assert.equal(staleHeadRules(items, '2026-12-18', true), '', '새 소식이 없으면 붙이지 않는다');
  assert.equal(staleHeadRules([...items, { clusterId: 5, publishedAt: '2026-12-19T05:00:00Z' }], '2026-12-19', true), '', '토요일 오후');
  // 새 소식이 하나도 없으면 붙이지 않는다(고를 게 없다)
  assert.equal(staleHeadRules([items[0]!], '2026-12-18', false), '');
});

test('지수 숫자 짝 대조: 이름 뒤 등락률이 숫자판과 다르면 그 이름, 반올림·%대는 맞음(2026-12-24 화인 에이전트에서 옮김)', async () => {
  const { levelMismatch } = await import('../insight-rules');
  const am = ['뉴욕 12월 23일(현지) 마감: 나스닥 25,028.96(+1.14%) · 다우 49,100.10(−0.63%) · 필라델피아 반도체 9,831.27(+1.75%)', '전 거래일 코스피 12월 23일 순매수(잠정): 외국인 −3,987억 원'];
  assert.deepEqual(levelMismatch('나스닥 1.14% 상승, 반도체 훈풍', am), []);
  assert.deepEqual(levelMismatch('나스닥 1.1% 올라 코스피 상승 출발 예상', am), []);
  assert.deepEqual(levelMismatch('나스닥 1%대 상승·필라델피아 반도체 1.75%↑', am), []);
  // 반도체 지수 등락률을 나스닥 자리에 썼다
  assert.deepEqual(levelMismatch('나스닥 1.75% 급등, 코스피 강세 출발 예상', am), ['나스닥']);
  // 숫자판에 없는 지수(출근길 코스피)는 보지 않는다
  assert.deepEqual(levelMismatch('코스피 3% 급락', am), []);
  const pm = ['코스피 5,246.43 마감(+0.44%, +22.99포인트), 12월 24일 15:30 기준'];
  assert.deepEqual(levelMismatch('코스피 0.4% 상승 마감', pm), []);
  assert.deepEqual(levelMismatch('코스피 장중 2.1% 급등', pm), ['코스피']);
  assert.deepEqual(levelMismatch('코스피200 선물 1.2% 상승', pm), []);
});

test('오늘의 증시 예상(2026-12-25): 출근길 큰 제목에 남은 오늘 국내 장 예상 마디만 찾고, 예상은 흐름이 아닌 preview로 쓰게 한다', () => {
  assert.ok(DOMESTIC_CALL.test('뉴욕 3대 지수 동반 상승, 국내 증시 안도'));
  assert.ok(DOMESTIC_CALL.test('반도체 훈풍, 코스피 상승 출발 예상'));
  assert.ok(!DOMESTIC_CALL.test('코스피 반등에도 외국인 13일 연속 매도'));
  assert.ok(!DOMESTIC_CALL.test('국민연금 주식 허용폭 조정, 국내 증시 수급 완충 축소'));
  assert.ok(!DOMESTIC_CALL.test('코스피 5000선 붕괴'));
  const am = marketLinkRules('2026-12-23', false, { tape: true, odds: true });
  assert.match(am, /preview/);
  // 비율은 서버가 계산하고 AI는 방향을 말하지 않는다(2026-12-29 사용자 '예상해주지말자, 퍼센트로하자'): 계산이 없는 아침엔 그 칸을 쓰라는 말도 없다
  assert.match(am, /어느 쪽으로 갈지는 말하지 않는다/);
  // 비율과 이유 두 줄은 서버가 쓴다: 까닭·한마디를 AI에게 받지 않는다(2026-12-29 '보합빼고 상승, 하락 비율로')
  assert.doesNotMatch(am, /· (?:focus|claim): 오늘|비율이 그렇게 나온|보합/);
  assert.doesNotMatch(marketLinkRules('2026-12-23', true, { tape: true }), /아침 예상/);
  assert.doesNotMatch(marketLinkRules('2026-12-23', false, { tape: true }), /preview/);
  // 12-29 출근길: 오른 AMD를 '반도체주 약세'에 넣었다
  assert.match(marketLinkRules('2026-12-23', false, { tape: true }), /오른 회사를 '약세'에/);
  assert.match(am, /flows에 오늘 장 예상 흐름을 따로 만들지 않는다/);
  assert.doesNotMatch(am, /첫 흐름\(flows\[0\]\)은 kind market/);
  // 장이 쉬는 날·숫자판이 없으면 붙이지 않는다
  assert.equal(marketLinkRules('2026-12-25', false, { tape: true }), '');
  assert.equal(marketLinkRules('2026-12-23', false, { tape: false }), '');
});

test('밤사이 나온 일정 결과: 있을 때만 규칙을 붙이고 이름을 모두 적는다(2026-12-26)', () => {
  assert.equal(overnightResultRules([]), '');
  const rules = overnightResultRules(['FOMC 기준금리 결정', '미국 소비자물가']);
  assert.match(rules, /FOMC 기준금리 결정 \/ 미국 소비자물가/);
  assert.match(rules, /흐름 하나를 꼭/);
});

test('증시와 먼 소식은 큰 제목·흐름에 쓰지 않는다: 증시 소식이 둘 이상일 때만, 일요일 오전은 빼고(2026-12-26)', () => {
  const list = ['친환경차 세제 혜택 축소, 전기차 취득세 감면은 공백 우려', '둘째 출산크레딧 국민연금 인정기간 15개월로 확대', '달러지수 7.9% 상승, 4년 만 최대 상승률 눈앞', '정부, 석유 최고가격 2주 동결, 정상화 검토'].map((title, k) => ({ clusterId: k + 1, title }));
  assert.match(sideStoryRules(list, '2026-12-25', true), /소식 id 1, 2는/);
  assert.equal(sideStoryRules(list.slice(0, 3), '2026-12-25', true), '');
  assert.equal(sideStoryRules(list, '2026-12-27', false), '');
});

test('숫자판 대조: 한 주 등락과 차례로 붙는 숫자는 하루 등락과 견주지 않는다(2026-12-27)', async () => {
  const { levelMismatch } = await import('../insight-rules');
  const tape = ['코스피 5,246.43(+0.44%)', 'S&P500 7,430.93(+0.71%)', '나스닥 24,000.11(+0.63%)'];
  assert.deepEqual(levelMismatch('코스피 한 주 1.86% 상승', tape), []);
  assert.deepEqual(levelMismatch('S&P500과 나스닥이 각각 0.71%, 0.63% 올라', tape), []);
  assert.deepEqual(levelMismatch('코스피 1.86% 상승, 미중 반도체 갈등 변수', tape), ['코스피']);
});

test('쉬는 날 뒤 첫 출근길: 쉬는 사이 소식은 지난 이야기로 보지 않고, 묵은 큰 제목 규칙도 쉰다', async () => {
  const { stalePush } = await import('../insight-rules');
  const source = '12월 25일 트럼프 대통령이 법안에 서명하겠다고 밝혔다.';
  assert.equal(stalePush('12월 25일 수출통제법 서명 예고', source, '2026-12-28'), true);
  assert.equal(stalePush('12월 25일 수출통제법 서명 예고', source, '2026-12-28', '2026-12-25'), false);
  assert.equal(stalePush('12월 20일 수출통제법 발의', source, '2026-12-28', '2026-12-25'), true);
  const items = [{ clusterId: 1, publishedAt: '2026-12-26T00:00:00Z' }, { clusterId: 2, publishedAt: '2026-12-27T21:00:00Z' }];
  assert.equal(staleHeadRules(items, '2026-12-28', false), '');
});

test("결과에 따라의 조건은 '…면'까지, 낱말 가운데서 자르지 않는다(2026-12-27 오전)", async () => {
  const { branchWhen } = await import('../insight-rules');
  assert.equal(branchWhen('산업활동이 개선되면, 경기 흐름 확인에 참고할 지표 추가 확인 필요'), '산업활동이 개선되면');
  assert.equal(branchWhen('10만 명 이상이면'), '10만 명 이상이면');
  assert.equal(branchWhen('화면 결함이 다시 나오면'), '화면 결함이 다시 나오면');
  // 명사 꼴은 '~면'으로, 이미 조건이거나 명사가 아닌 끝은 말이 안 되게 붙이지 않는다(12-27 검토)
  for (const [was, want] of [['추가 인상 의견 우세', '추가 인상 의견 우세하면'], ['예상치 상회', '예상치 상회면'], ['법안 통과', '법안 통과면'], ['거부권 행사 결정', '거부권 행사 결정이면'], ['예상보다 높게', '예상보다 높게 나오면'], ['예상보다 낮음', '예상보다 낮으면'], ['물가 부담이 커짐', '물가 부담이 커지면'], ['20만 명을 넘을 땐', '20만 명을 넘을 땐'], ['예상을 밑돌 경우에', '예상을 밑돌 경우에'], ['기준금리를 동결하고', '기준금리를 동결하고']] as const) assert.equal(branchWhen(was), want);
  // 명사로 끝난다고 아는 말에만 붙인다: '빠르게면'·'밑도는이면'이 됐다(2026-12-27 검토)
  for (const t of ['예상보다 빠르게', '10% 넘게', '예상 웃돌고', '내년 인하 횟수 줄여', '반대 많아', '예상 밑도는']) assert.equal(branchWhen(t), t);
  assert.equal(branchWhen('조건을 끝없이 길게 늘어놓아 서른 글자를 훌쩍 넘기는 바람에 맺지 못한 말'), '');
});

test('알림 제목: 넘친 줄은 앞 마디로, 다 안 되면 첫 이슈 줄 제목으로', async () => {
  const { pickPushLine } = await import('../insight-rules');
  const source = '코스피 2.72% 상승 마감, 기관 1조 2,962억 원 순매수. 현대차 15.23% 상승, 5,290.34';
  assert.equal(pickPushLine(['코스피 2.72% 껑충, 기관이 끌었다'], '코스피 2.72% 반등', source), '코스피 2.72% 껑충, 기관이 끌었다');
  assert.equal(pickPushLine(['현대차 15.23% 급등, 코스피 2.72%↑ 마감'], '코스피 2.72% 반등', source), '현대차 15.23% 급등');
  // 말이 이어지다 만 앞 마디는 쓰지 않는다(2026-12-27 검토)
  for (const t of ['현대차 15.23% 급등에도, 코스피는 2.72% 반등에 그쳐', '현대차 15.23% 급등했지만, 코스피는 2.72% 반등에 그쳐', '현대차 15.23% 급등했는데, 코스피는 2.72% 반등에 그쳐', '현대차 15.23% 급등 속, 코스피는 2.72% 반등에 그쳐']) assert.equal(pickPushLine([t], '코스피 2.72% 반등', source), '코스피 2.72% 반등', t);
  assert.equal(pickPushLine(['코스피 2.72% 뛰며 사상 최고, 현대차 15.23% 급등'], '코스피 2.72% 반등', source), '코스피 2.72% 뛰며 사상 최고');
  assert.equal(pickPushLine(['코스피 9% 급등!', ''], '코스피 2.72% 반등', source), '코스피 2.72% 반등');
  assert.equal(pickPushLine(['코스피 2.72% 껑충'], '코스피 2.72% 반등', source, [], () => true), '');
});

test('알림 한 줄: 연말에 적은 새해 날짜는 지난 일이 아니다', async () => {
  const { stalePush } = await import('../insight-rules');
  assert.equal(stalePush('1월 4일 증시 10시 개장', '새해 첫 거래일은 1월 4일, 10시 개장', '2026-12-30'), false);
  assert.equal(stalePush('2027년 1월 10일 휴전 종료', '미중 휴전은 2027년 1월 10일까지', '2026-12-30'), false);
  assert.equal(stalePush('12월 4일 코스피 5.01% 하락', '코스피는 12월 4일 5.01% 하락', '2026-12-07'), true);
});

test('자료가 천을 섞어 적어도 같은 수면 지어낸 숫자로 보지 않는다(2026-12-27)', async () => {
  const { unknownNumber } = await import('../insight-rules');
  const src = '비트코인은 4만4천619달러, 휘발유는 2천500원, 배달비는 1만2천원';
  for (const s of ['4만 4,619달러', '2,500원', '1만 2,000원', '12,000원']) assert.equal(unknownNumber(s, src), false, s);
  for (const s of ['4만 9,619달러', '2,900원', '1만 7,000원']) assert.equal(unknownNumber(s, src), true, s);
});

test('코인 전망은 일요일 오전에도 앞에 세우지 않고, 코인이 크게 움직인 날은 둔다(12-20 연습)', () => {
  const rest = ['산타 랠리 기대 속 PCE 물가 주목', '외국인 11거래일 연속 순매도'];
  const list = (first: string) => [first, ...rest].map((title, k) => ({ clusterId: k + 1, title }));
  assert.match(sideStoryRules(list('맥글론 “S&P500 20% 하락세 길어지면 비트코인 1만달러 가능”(종합)'), '2026-12-20', false), /소식 id 1는/);
  assert.equal(sideStoryRules(list('비트코인 하루 새 9% 급락, 4만 달러 붕괴'), '2026-12-20', false), '');
  // 시세가 아닌 코인 숫자(채굴·거래량·기간 등락)는 급변으로 보지 않는다(12-27 오후 연습: 해시레이트가 일요일 큰 제목이 됐다)
  for (const t of ['비트코인 해시레이트 14% 하락, 채굴업체 매각 이어져', '코인 거래량 31% 하락', '비트코인 한 달 새 19% 하락']) assert.match(sideStoryRules(list(t), '2026-12-27', true), /소식 id 1는/, t);
  assert.equal(sideStoryRules(list('이더리움 12% 폭락'), '2026-12-27', true), '');
  // 일요일 오전의 정책·생활 소식은 전처럼 주인공이 될 수 있다
  assert.equal(sideStoryRules(list('출산 가구 국민연금 가입 기간 더 인정'), '2026-12-20', false), '');
});

test('바뀐 소식·놓친 소식(2026-12-28): 지금 상태로 쓰게 하고, 지난 소식으로 가리지 않고, 놓친 것은 언제 나왔는지 밝힌다', () => {
  const items = [
    { clusterId: 1, title: '트럼프, 수출통제법 서명 않겠다', publishedAt: '2026-12-27T21:35:00Z' },
    { clusterId: 2, title: '미중 무역휴전 6개월 연장', publishedAt: '2026-12-27T20:56:00Z' },
    { clusterId: 3, title: '코스피 1% 상승 마감', publishedAt: '2026-12-28T06:40:00Z' },
  ];
  const carry = new Map([
    [1, { kind: 'changed' as const, before: '트럼프, 수출통제법 서명 방침', told: 'today' as const }],
    [2, { kind: 'missed' as const }],
  ]);
  const pm = carryRules(items, carry, '2026-12-28', true);
  assert.match(pm, /소식 id 1 [^\n]*오늘 출근길에는 '트럼프, 수출통제법 서명 방침'로 전했는데/);
  assert.match(pm, /소식 id 2 [^\n]*오늘 아침 나온 큰 소식/);
  assert.equal(carryRules(items, new Map(), '2026-12-28', true), '');
  assert.ok(!carryRules(items, carry, '2026-12-28', false).includes('소식 id 2'), '출근길엔 놓친 소식이 없다');
  assert.equal(carryLines(items, carry, '2026-12-28', true).length, 2);
  assert.match(staleHeadRules(items, '2026-12-28', true, new Set([1])), /소식 id 2는 퇴근길/);
  assert.match(staleHeadRules(items, '2026-12-28', true), /소식 id 1, 2는 퇴근길/);
  assert.deepEqual(['2026-12-27T10:00:00Z', '2026-12-27T18:00:00Z', '2026-12-27T21:35:00Z', '2026-12-28T01:00:00Z', null].map((t) => cameOut(t, '2026-12-28')), ['간밤', '간밤', '오늘 아침', '오늘 오전', '오늘 오전']);
  assert.deepEqual(uncarried([1, 2], [{ ids: [1, 3] }]), [2]);
});

test('포인트 지시문의 예시도 거르기를 지난다: 한 예시에 힘과 부담을 같이 두지 않는다(2026-12-29: 예시 "수출주엔 힘, 외국인 수급엔 부담"을 AI가 따라 했다)', () => {
  const line = marketLinkRules('2026-12-29', false, { tape: true, odds: true }).split('\n').find((l) => l.includes('- reach:'))!;
  const examples = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
  assert.ok(examples.length >= 2);
  for (const e of examples) assert.ok(reachFor(e, 'up') === e || reachFor(e, 'down') === e, e);
});
