import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY_MAX, TITLE_MAX, bodyLine, fallbackTitle, gatherInsights, insightKey, lineWidth, morningCheck, pushCopy, pushTitle, repeatsTitle, sameDayShock, tidyPush, type PushInsight } from '../push-copy';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const insight = (over: Partial<PushInsight> = {}): PushInsight => ({ headline: '신경 쓰는 대출 이자, 내려갈 때가 늦어져요', about: '대출 이자', ...over });

test('알림 제목: 알림 한 줄(hook)이 있으면 그것', () => {
  assert.equal(pushTitle(insight({ hook: '기준금리 2년 만에 인상, 대출 이자가 올라요' })), '기준금리 2년 만에 인상, 대출 이자가 올라요');
});

test('알림 제목: 한 줄이 없으면 신문 제목 꼴 큰 제목, 큰 제목이 존댓말(12-19 이전)이면 첫 흐름(핵심 이슈)의 핵심 사실(형식 17)', () => {
  assert.equal(pushTitle(insight({ headline: '코스피 2.21% 하락 마감, 변동성 확대', fact: '코스피 2.21% 하락한 5,173.41 마감' })), '코스피 2.21% 하락 마감, 변동성 확대');
  assert.equal(pushTitle(insight({ fact: '나스닥 장중 4.6% 급락 후 낙폭 축소' })), '나스닥 장중 4.6% 급락 후 낙폭 축소');
  assert.equal(pushTitle(insight({ hook: '나스닥 장중 4.6% 급락', fact: '나스닥 장중 4.6% 급락 후 낙폭 축소' })), '나스닥 장중 4.6% 급락');
});

test('알림 제목: 한 줄도 핵심 사실도 없으면(형식 11 이전) 큰 제목. 사정에 안 닿는 큰 제목도 쓴다', () => {
  assert.equal(pushTitle(insight()), '신경 쓰는 대출 이자, 내려갈 때가 늦어져요');
  assert.equal(pushTitle(insight({ hook: '  ' })), '신경 쓰는 대출 이자, 내려갈 때가 늦어져요');
  assert.equal(pushTitle(insight({ about: '', headline: 'AI 투자 회의론, 기술주 하락 압력이 이어져요' })), 'AI 투자 회의론, 기술주 하락 압력이 이어져요');
});

test('알림 제목: 흐름이 없거나 비면 null(첫 소식 제목으로)', () => {
  assert.equal(pushTitle(null), null);
  assert.equal(pushTitle(undefined), null);
  assert.equal(pushTitle(insight({ headline: '  ' })), null);
});

test('알림 제목: 공백을 정리하고 너무 길면 자른다. 잘린 자리에 줄임표는 붙이지 않는다(…는 나쁜 소식 표시, 2026-12-25)', () => {
  assert.equal(pushTitle(insight({ hook: '코스피 장중  4.6% 급락,\n사이드카까지 발동' })), '코스피 장중 4.6% 급락, 사이드카까지 발동');
  const long = pushTitle(insight({ hook: '가'.repeat(100) }))!;
  assert.equal(long.length, TITLE_MAX);
  assert.ok(!long.includes('…'));
});

test('알림 제목: 한 줄이 없을 때 핵심 사실이 길면 자르지 않고 상한 안의 큰 제목(2026-12-23 운영 \'코스피 12월 23일 5,223.44로 0.97% 상승…\')', () => {
  assert.equal(
    pushTitle(insight({ headline: '코스피 0.97% 상승 마감, 낙폭 만회', fact: '코스피 12월 23일 5,223.44로 0.97% 상승 마감, 외국인 13거래일 연속 순매도' })),
    '코스피 0.97% 상승 마감, 낙폭 만회',
  );
});

test('알림 본문: 브리핑·소식 수 같은 안내 말 없이 핵심 이슈의 사실 한 줄(2026-11-27 사용자)', () => {
  const copy = pushCopy(insight({ hook: '코스피 5000선 붕괴', note: '장 초반 매도 사이드카까지 발동' }), { title: '첫 소식', short: '요약' });
  assert.deepEqual(copy, { title: '코스피 5000선 붕괴', body: '장 초반 매도 사이드카까지 발동' });
  // 존댓말로 끝난 본문은 쓰지 않는다(알림은 개조식, 2026-12-19)
  assert.equal(pushCopy(insight({ hook: '코스피 5000선 붕괴', note: '장 초반 매도 사이드카까지 발동했어요' }), null)!.body, '');
  assert.doesNotMatch(`${copy!.title} ${copy!.body}`, /브리핑|소식 \d+개/);
});

test('알림 본문: 짝인 사실 줄이 없으면 본문 없이 제목만(핵심 사실을 제목으로 쓸 때도)', () => {
  assert.deepEqual(pushCopy(insight({ hook: '코스피 5000선 붕괴' }), null), { title: '코스피 5000선 붕괴', body: '' });
  // 알림 한 줄이 걸러졌으면 그 짝인 본문도 쓰지 않는다(다른 사건 줄과 섞이지 않게)
  assert.deepEqual(pushCopy(insight({ fact: '나스닥 장중 4.6% 급락', note: '엔비디아 3.91% 하락' }), null), { title: '나스닥 장중 4.6% 급락', body: '' });
  assert.deepEqual(pushCopy(insight({ hook: '같은 말', note: '같은 말' }), null), { title: '같은 말', body: '' });
});

test('알림 본문: 흐름이 없으면 첫 소식 제목과 한 줄 요약(평어로), 한 줄에 안 들면 본문 없이', () => {
  assert.deepEqual(pushCopy(null, { title: '앤트로픽, 상장 4일 만에 공모가 하회', short: '주가가 공모가 아래로 내려왔어요.' }), {
    title: '앤트로픽, 상장 4일 만에 공모가 하회',
    body: '주가가 공모가 아래로 내려왔다',
  });
  assert.equal(pushCopy(null, { title: '앤트로픽, 상장 4일 만에 공모가 하회', short: '상장 첫날 급등했던 주가가 공모가 아래로 내려왔어요.' })!.body, '');
  // 평어로 못 바꾸는 해요체면 본문 없이(2026-12-19 사용자 '존댓말은 빼고')
  assert.equal(pushCopy(null, { title: '제목', short: '내년부터 청약 기준을 바꿔요.' })!.body, '');
  // 길면 문장 끝까지만, 그 안에 끝나는 문장이 없으면 빈 본문(잘린 '…주거 안정과 …'를 보내지 않는다, 2026-12-04)
  assert.equal(pushCopy(null, { title: '제목', short: '다'.repeat(100) })!.body, '');
  assert.equal(
    pushCopy(null, { title: '제목', short: '정부가 공공매입임대 3만 호를 내놓았어요. 청년과 신혼부부의 주거 안정과 전세 수요 분산을 노린 대책으로 내년 상반기부터 입주자를 모집해요.' })!.body,
    '정부가 공공매입임대 3만 호를 내놓았다',
  );
  assert.ok(pushCopy(null, { title: '제목', short: '가'.repeat(100) })!.body.length <= BODY_MAX);
  assert.deepEqual(pushCopy(null, { title: '제목', short: null }), { title: '제목', body: '' });
  assert.equal(pushCopy(null, { title: '  ' }), null);
  assert.equal(pushCopy(null, null), null);
});

test('첫 소식 제목: 길면 띄어쓰기 자리에서 자른다(2026-12-04 …발행사 비트고…)', () => {
  assert.equal(fallbackTitle('미국 스테이블코인 발행사 비트고 상장 첫날 공모가 대비 40% 급등 마감'), '미국 스테이블코인 발행사 비트고 상장 첫날 공모가 대비');
  // 쉼표 앞이 충분히 길면 뜻 덩어리 자리에서(2026-12-24 운영 '3분기 건설공사 계약액 77조 원, 전년보다 28.4%…')
  assert.equal(fallbackTitle('3분기 건설공사 계약액 77조 원, 전년보다 28.4% 늘어 역대 최대'), '3분기 건설공사 계약액 77조 원');
});

test('첫 소식 제목: 비면 null, 길면 자른다', () => {
  assert.equal(fallbackTitle(null), null);
  assert.equal(fallbackTitle('  '), null);
  assert.equal(fallbackTitle('앤트로픽, 상장 4일 만에 공모가 하회'), '앤트로픽, 상장 4일 만에 공모가 하회');
  assert.equal(fallbackTitle('나'.repeat(80))!.length, TITLE_MAX);
});

test('흐름 모으기: 사람·브리핑마다 결과를 담는다', async () => {
  const got = await gatherInsights(
    [
      { userId: 'a', slot: 'am' },
      { userId: 'a', slot: 'pm' },
      { userId: 'b', slot: 'am' },
    ],
    async (id, slot) => (id === 'b' ? null : insight({ headline: `${id}-${slot}` })),
    { totalMs: 1000, perUserMs: 500, concurrency: 2 },
  );
  assert.equal(got.get(insightKey('a', 'am'))?.headline, 'a-am');
  assert.equal(got.get(insightKey('a', 'pm'))?.headline, 'a-pm');
  assert.equal(got.get(insightKey('b', 'am')), null);
});

test('흐름 모으기: 한 사람이 던져도 다른 사람은 그대로, 그 사람은 null', async () => {
  const got = await gatherInsights(
    [
      { userId: 'a', slot: 'am' },
      { userId: 'b', slot: 'am' },
    ],
    async (id) => {
      if (id === 'a') throw new Error('Gemini 오류');
      return insight();
    },
    { totalMs: 1000, perUserMs: 500, concurrency: 2 },
  );
  assert.equal(got.get(insightKey('a', 'am')), null);
  assert.ok(got.get(insightKey('b', 'am')));
});

test('흐름 모으기: 한 사람이 너무 오래 걸리면 그 사람만 null', async () => {
  const got = await gatherInsights(
    [
      { userId: 'slow', slot: 'am' },
      { userId: 'fast', slot: 'am' },
    ],
    async (id) => {
      if (id === 'slow') await sleep(300);
      return insight({ headline: id });
    },
    { totalMs: 1000, perUserMs: 40, concurrency: 2 },
  );
  assert.equal(got.get(insightKey('slow', 'am')), null);
  assert.equal(got.get(insightKey('fast', 'am'))?.headline, 'fast');
});

test('흐름 모으기: 늦게 던진 요청이 처리되지 않은 거절이 되지 않는다', async () => {
  let unhandled = false;
  const onUnhandled = () => (unhandled = true);
  process.once('unhandledRejection', onUnhandled);
  await gatherInsights(
    [{ userId: 'slow', slot: 'am' }],
    async () => {
      await sleep(80);
      throw new Error('늦게 실패');
    },
    { totalMs: 1000, perUserMs: 20, concurrency: 1 },
  );
  await sleep(150);
  process.off('unhandledRejection', onUnhandled);
  assert.equal(unhandled, false);
});

test('흐름 모으기: 전체 시간을 다 쓰면 남은 사람은 null(첫 소식 제목으로 보낸다)', async () => {
  const got = await gatherInsights(
    [
      { userId: 'a', slot: 'am' },
      { userId: 'b', slot: 'am' },
      { userId: 'c', slot: 'am' },
    ],
    async (id) => {
      await sleep(60);
      return insight({ headline: id });
    },
    { totalMs: 80, perUserMs: 500, concurrency: 1 },
  );
  assert.equal(got.get(insightKey('a', 'am'))?.headline, 'a');
  // 둘째는 남은 시간(약 20ms) 안에 못 끝내고, 셋째는 시간이 없다
  assert.equal(got.get(insightKey('b', 'am')), null);
  assert.equal(got.get(insightKey('c', 'am')), null);
});

test('알림 제목이 핵심 사실로 내려가도 낱말 끝에서, 본문은 문장 끝에서(소수점은 문장 끝이 아니다, 2026-12-04 리뷰)', () => {
  const fact = '코스피 4.8% 급락하며 매도 사이드카 발동, 외국인 1조 원 넘게 순매도하며 낙폭 키워 장 마감';
  const t = pushTitle({ headline: '코스피 4.8% 급락하며 매도 사이드카까지 발동되고 외국인 이탈 이어져', about: '', fact })!;
  assert.ok(t.length <= TITLE_MAX && !t.endsWith('…') && !/외국$/.test(t), t);
  // 존댓말로 끝난 사실 줄은 제목 후보에서 빼고 큰 제목으로
  assert.equal(pushTitle({ headline: '큰 제목', about: '', fact: '코스피가 4.8% 급락했어요' }), '큰 제목');
  const body = pushCopy(null, { title: '제목', short: `${'가'.repeat(56)} 3.5% 올랐어요. 다음 문장이에요.` })!.body;
  assert.equal(body, '');
});

test('알림 글 다듬기: 기사 제목 화살표는 낱말로, 금액 띄어쓰기는 앱 화면과 같게(2026-12-25)', () => {
  assert.equal(tidyPush('나스닥 1.08%↓, 반도체주 약세'), '나스닥 1.08% 하락, 반도체주 약세');
  assert.equal(tidyPush('코스피 2%▲ 반등'), '코스피 2% 상승 반등');
  assert.equal(tidyPush('비트코인 4만4650달러까지'), '비트코인 4만 4,650달러까지');
  assert.equal(tidyPush('분양가 3.3㎡당 9768만원'), '분양가 3.3㎡당 9,768만 원');
  assert.equal(tidyPush('8조5000억 원 투입, 3억6300만달러 수주'), '8조 5,000억 원 투입, 3억 6,300만 달러 수주');
  assert.equal(tidyPush('디에이치 반포124 1801가구, 휘발유 1724원'), '디에이치 반포124 1,801가구, 휘발유 1,724원');
  // 해·지수 자리·이미 맞는 표기는 그대로
  assert.equal(tidyPush('2027년 6월 착공, 코스피 5000선 붕괴, 13조 6,857억 원'), '2027년 6월 착공, 코스피 5000선 붕괴, 13조 6,857억 원');
});

test('본문이 제목을 되풀이하는지(같은 숫자만 다시 말하면 되풀이)', () => {
  assert.equal(repeatsTitle('근원 PCE 3.4%, 3년 만에 최고', '근원 PCE도 3.4%로 3년 만에 최고치'), true);
  assert.equal(repeatsTitle('다우 5만선 회복', '다우 5만선 회복'), true);
  assert.equal(repeatsTitle('엔비디아 4.60% 급락, 반도체주 매도', '엔비디아 4.60% 하락, AMD도 5.80% 급락'), false);
  assert.equal(repeatsTitle('코스피 0.97% 상승 마감', '외국인 13거래일 연속 순매도, 13조 6,857억 원 규모'), false);
  assert.equal(repeatsTitle('정부, 석유 최고가격 2주 동결', '정유사 손실보전 연내 지급'), false);
});

test('알림 본문: 짝인 사실 줄이 없거나 제목을 되풀이하면 같은 핵심 이슈의 핵심 사실(2026-12-25: 본문 없는 알림이 섞였다)', () => {
  assert.deepEqual(pushCopy(insight({ hook: 'S&P500 연간 6.9% 상승', fact: '지난해 말~12월 22일 S&P500 6.9% 상승, 비트코인 45.2% 하락' }), null), {
    title: 'S&P500 연간 6.9% 상승',
    body: '비트코인 45.2% 하락',
  });
  assert.deepEqual(pushCopy(insight({ hook: '근원 PCE 3.4%, 3년 만에 최고', note: '근원 PCE도 3.4%로 3년 만에 최고치', fact: '미국 PCE 3.8%로 예상 3.7% 상회' }), null), {
    title: '근원 PCE 3.4%, 3년 만에 최고',
    body: '미국 PCE 3.8%로 예상 3.7% 상회',
  });
  // 핵심 사실도 길거나 되풀이면 제목만
  assert.equal(pushCopy(insight({ hook: '코스피 5000선 붕괴', fact: '가'.repeat(BODY_MAX + 1) }), null)!.body, '');
});

test('알림 본문: 흐름이 없을 때 첫 소식 요약은 개조식으로(2026-12-19 원고·권유 말고는 개조식)', () => {
  assert.equal(pushCopy(null, { title: '뉴욕증시 동반 상승', short: '다우지수가 5만선을 회복했어요.' })!.body, '다우지수 5만선 회복');
  assert.equal(pushCopy(null, { title: '서울 아파트 매물 8만6571건', short: '서울 아파트 매물이 8만6571건으로 집계됐어요.' })!.body, '');
});

test('흐름 모으기: leadMs면 브리핑마다 첫 사람을 혼자 먼저(공통 분석을 하나 만든 뒤 나머지는 옮겨 쓴다)', async () => {
  const order: string[] = [];
  let made = false;
  const got = await gatherInsights(
    [
      { userId: 'a', slot: 'am' },
      { userId: 'b', slot: 'am' },
      { userId: 'c', slot: 'am' },
    ],
    async (id) => {
      order.push(id);
      if (!made) {
        await sleep(60);
        made = true;
        return insight({ headline: `${id}-new` });
      }
      return insight({ headline: `${id}-copy` });
    },
    { totalMs: 1000, perUserMs: 30, concurrency: 3, leadMs: 200 },
  );
  // 첫 사람은 사람당 상한(30ms)보다 오래 걸려도 leadMs까지 기다리고, 나머지는 그 뒤에 옮겨 쓴다
  assert.equal(got.get(insightKey('a', 'am'))?.headline, 'a-new');
  assert.equal(got.get(insightKey('b', 'am'))?.headline, 'b-copy');
  assert.equal(got.get(insightKey('c', 'am'))?.headline, 'c-copy');
  assert.equal(order[0], 'a');
});

test('알림 본문은 한 줄에 사실 하나(2026-12-25 사용자 \'서브텍스트도 한줄로 핵심만\', 판단 줄은 브리핑·리포트에)', () => {
  // 운영 12/23 퇴근길·12/24 출근길: 두 사실을 쉼표로 이은 본문은 첫 마디만
  assert.equal(pushCopy(insight({ hook: '코스피 0.97% 반등 마감', note: '외국인 13거래일 연속 순매도, 13조 6,857억 원 규모' }), null)!.body, '외국인 13거래일 연속 순매도');
  assert.equal(pushCopy(insight({ hook: '다우 5만선 회복, 뉴욕증시 동반 상승', note: '전날 하락한 엔비디아 3% 상승, 브로드컴도 약 2% 반등' }), null)!.body, '전날 하락한 엔비디아 3% 상승');
  // 12/25 출근길: 마디 중간은 자르지 않고, 제목을 고쳐 쓴 사실 마디도 쓰지 않는다
  assert.equal(
    pushCopy(insight({ hook: '앤트로픽 2.7% 상승, 상장 후 최고가', note: '나스닥100 편입 뒤 이틀간 11.1% 내렸다가 이틀 새 13.9% 반등', fact: '앤트로픽 24일 2.7% 상승, 상장 후 최고 종가' }), null)!.body,
    '',
  );
  // 한 줄에 들면 쉼표가 있어도 통째로, 날짜는 뺀다
  assert.equal(bodyLine('엔비디아 3%, 브로드컴 2% 반등', '뉴욕증시 동반 상승'), '엔비디아 3%, 브로드컴 2% 반등');
  assert.equal(bodyLine('12월 23일 외국인 1조 원 순매도', '코스피 2% 급락'), '외국인 1조 원 순매도');
  assert.equal(bodyLine('3일 연속 외국인 순매도', '코스피 2% 급락'), '3일 연속 외국인 순매도');
  // 한 줄 너비: 아이폰 잠금 화면 본문 한 줄(한글 19자 안팎)
  assert.ok(lineWidth('외국인 13거래일 연속 순매도') <= BODY_MAX);
  assert.ok(lineWidth('하루 반등에도 6월 장중 고점보다 약 45% 낮은 수준') > BODY_MAX);
  assert.equal(repeatsTitle('앤트로픽 2.7% 상승, 상장 후 최고가', '상장 후 최고 종가'), true);
  assert.equal(repeatsTitle('다우 5만선 회복, 뉴욕증시 동반 상승', '반도체주 반등 주도'), false);
});

test('같은 사건은 하루 한 번: 긴급 브리핑이 나간 날 퇴근길 장 이야기는 둘째 흐름으로', () => {
  const insight: PushInsight = {
    headline: '외국인 매도에 코스피 4% 급락',
    about: '',
    hook: '코스피 4% 급락, 사이드카 발동',
    note: '외국인 1조 원 넘게 순매도',
    next: { title: '원/달러 1,480원 돌파', fact: '원/달러 1,482.30원, 8개월 만에 최고' },
  };
  const copy = pushCopy(insight, null)!;
  assert.deepEqual(sameDayShock(copy, insight, true), { title: '원/달러 1,480원 돌파', body: '원/달러 1,482.30원, 8개월 만에 최고' });
  // 긴급 알림이 없던 날, 장 이야기가 아닌 제목, 둘째 흐름도 장 이야기면 그대로
  assert.equal(sameDayShock(copy, insight, false), null);
  assert.equal(sameDayShock({ title: '미 연준 금리 동결', body: '' }, insight, true), null);
  assert.equal(sameDayShock(copy, { ...insight, next: { title: '코스닥도 5% 급락' } }, true), null);
  // 사실 줄이 해요체(12-19 이전 흐름)면 개조식으로 바꿔 본문에
  assert.deepEqual(sameDayShock(copy, { ...insight, next: { title: '12월 초 수출 역대 최대', fact: '수출이 83.4% 늘었어요' } }, true), { title: '12월 초 수출 역대 최대', body: '수출 83.4% 증가' });
});

// 2027-01-02 '응 이대로 진행하고': 퇴근길 알림 둘째 줄에 아침 예상이 맞았는지. 제목은 실제 12-28~12-31 알림
test('퇴근길 아침 예상 채점: 코스피 제목 아래에만, 반반인 날과 예상 없는 날은 원래 본문', () => {
  const copy = { title: '코스피 1.16% 하락 마감', body: '코스피 연간 22.9% 상승 마감' };
  const at = (up: number, close: number): PushInsight => ({ headline: 'h', about: '', check: { odds: { up, down: 100 - up }, close } });
  assert.deepEqual(morningCheck(copy, at(37, -1.16)), { title: copy.title, body: '아침 예상 하락 63%, 맞음' });
  assert.deepEqual(morningCheck({ title: '코스피 1.93% 반등, 5,200선 회복', body: '개인 5,171억 원 순매수' }, at(42, 1.93)), { title: '코스피 1.93% 반등, 5,200선 회복', body: '아침 예상 하락 58%, 빗나감' });
  assert.equal(morningCheck(copy, at(48, -1.16)), null); // 거의 반반
  assert.equal(morningCheck(copy, at(37, 0)), null); // 종가 그대로
  assert.equal(morningCheck(copy, { headline: 'h', about: '' }), null); // 아침 예상 없음
  assert.equal(morningCheck({ title: '트럼프, 중국차 2042년까지 금지', body: '중국 지분 25% 넘는 제조업체 적용' }, at(37, -1.16)), null);
  // 코스피라는 낱말만 있고 지수 이야기가 아닌 제목(2027-01-02 검토)
  for (const title of ['케이뱅크, 코스피 상장 첫날 12% 상승', '코스피200 편입 종목 상승', '코스피 이전 상장 추진']) assert.equal(morningCheck({ title, body: 'b' }, at(37, -1.16)), null, title);
  assert.ok(lineWidth('아침 예상 하락 63%, 빗나감') <= BODY_MAX);
});
