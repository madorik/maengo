import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aheadDue, aheadPreview, aheadPrompt, aheadPushBody, aheadStart, pushTitleEvent, cleanAhead, cleanOutlook, cleanPaths, cleanWatch, eventDateLabel, expectSplit, keyCandidate, markIn, mergeBetter, moodClash, outlookStyleIssues, withSplit, interestTags, outlookCandidates, outlookPrompt,
  majorEvent, pickOutlookNews, pickTeaser, UNCHECKABLE_EVENT, type NewsLine, type Outlook, laterLines, pathRecordLine, recordFactLines, type OutlookEvent,
} from '../outlook';
import { watchFollowable } from '../calendar';

const START = '2026-11-30'; // 월

const news = (id: number, title: string, extra: Partial<NewsLine> = {}): NewsLine => ({
  id, date: '2026-11-27', title, short: '', category: 'etc', impact: 'routine', size: 1, ...extra,
});

test('이번 주 리포트의 주와 만드는 날: 그 주 월요일, 아침 작업은 월~목', () => {
  assert.equal(aheadStart('2026-12-03'), START);
  assert.equal(aheadStart('2026-11-29'), START); // 일 → 내일 시작하는 주
  assert.equal(aheadStart('2026-12-05'), START); // 토 → 그 주 월
  assert.equal(aheadDue('2026-11-30'), true);
  assert.equal(aheadDue('2026-12-03'), true); // 목
  assert.equal(aheadDue('2026-12-04'), false); // 금
  assert.equal(aheadDue('2026-12-06'), false); // 일
  assert.equal(eventDateLabel('2026-12-04'), '12월 4일(금)');
});

test('일정 후보: 발표 일정 먼저, 브리핑 확인거리는 같은 일정끼리 모아 센다, 이번 주 밖은 뺀다', () => {
  const list = outlookCandidates(START, {
    us: [{ id: 50, date: '2026-12-04' }, { id: 397, date: '2026-12-02' }, { id: 10, date: '2026-12-10' }],
    watches: [
      { date: '2026-11-28', text: '30일 금융시장안정회의의 증안펀드 논의' },
      { date: '2026-11-27', text: '30일 금융시장안정회의의 증안펀드 논의' },
      { date: '2026-11-28', text: '12월 4일 미국 11월 고용보고서' },
      { date: '2026-11-26', text: '12월 1일 아부다비 법원 심리' },
      { date: '2026-11-28', text: '반도체 업황 개선 여부' }, // 날짜 없음
      { date: '2026-11-28', text: '12월 9일 FOMC', due: '2026-12-09' }, // 다음 주
    ],
    news: [news(7, '오는 2일 국회 예산안 처리 시한', { date: '2026-11-28' }), news(8, '코스피 4.3% 급등')],
  });
  // 발표 일정: 목록에 없는 발표(397)·다음 주(10)는 뺀다. 매달 1일 수출입 동향은 달력이 넣는다(2026-12-26)
  // 브리핑이 다른 말로 부른 같은 지표('미국 11월 고용보고서')는 발표 일정에 합치고 횟수를 더한다(2026-12-27)
  assert.deepEqual(list.filter((c) => c.source === 'calendar').map((c) => [c.text, c.mentions]), [['미국 고용보고서 발표(한국 시간 밤 10시 30분)', 1], ['한국 11월 수출입 동향 발표(오전 9시)', 0]]);
  assert.equal(list.filter((c) => c.text.includes('고용보고서')).length, 1);
  assert.equal(list[0]!.source, 'calendar');
  const meeting = list.find((c) => c.text.includes('증안펀드'))!;
  assert.equal(meeting.mentions, 2);
  assert.equal(meeting.date, '2026-11-30');
  assert.ok(list.some((c) => c.date === '2026-12-02' && c.ids.includes(7)));
  assert.ok(!list.some((c) => c.text.includes('업황') || c.text.includes('FOMC')));
  assert.deepEqual(list.map((c) => c.ref), list.map((_, k) => `C${k + 1}`));
});

test('일정 후보: 증시를 움직이는 주요 일정만, 결과를 다음 날 확인하기 어려운 일정(편입·지수 산정 중단·분양·사내 회의)과 개별 기업 상장은 뺀다', () => {
  const list = outlookCandidates('2026-12-21', {
    us: [],
    watches: [
      { date: '2026-12-19', text: '23일 삼성전자 DS 부문 글로벌 전략회의' },
      { date: '2026-12-19', text: '24일 코스닥 4곳 상장' },
    ],
    news: [
      news(1, '대신동 542가구 21일 분양, 청약 경쟁', { date: '2026-12-18' }),
      news(2, '앤트로픽 21일 러셀 지수 편입, 3조 원 매수', { date: '2026-12-18' }),
      news(3, '18일부터 디지털자산 지수 산정 중단', { date: '2026-12-18' }),
      news(4, '23일 미국 3분기 GDP 발표, 집값 부담 속 소비 버틸까', { date: '2026-12-18' }),
      news(5, '22일 MSCI 선진지수 편입 여부 발표', { date: '2026-12-18' }),
    ],
  });
  assert.deepEqual(list.map((c) => c.text).sort(), ['22일 MSCI 선진지수 편입 여부 발표', '23일 미국 3분기 GDP 발표, 집값 부담 속 소비 버틸까']); // 개별 기업 상장은 빠진다
  for (const t of ['12월 18일 일본은행 금융정책회의 금리 결정', '삼성전자 4분기 잠정 실적', '선물·옵션 동시 만기', '11월 수출입 동향', '30일 금융시장안정회의의 증안펀드 논의']) assert.ok(majorEvent(t), t);
  for (const t of ['코스닥 4곳 상장', '정부 경제정책방향 발표', '삼성전자 DS 전략회의 실적 점검', '빗썸 피해 고객 개별 안내', 'MSCI 지수 편입 효과']) assert.ok(!majorEvent(t), t);
  for (const t of ['재건축 조합 총회', '정비사업 아파트 입주', '정부 부동산 대책 발표', '사장단 회의', '코스피200 정기 변경 편출']) assert.ok(UNCHECKABLE_EVENT.test(t), t);
  for (const t of ['미국 소비자물가 발표', '한국은행 금통위', '전세계 반도체 수출', '엔비디아 실적 발표']) assert.ok(!UNCHECKABLE_EVENT.test(t), t);
});

test('결과 알림은 날짜가 정해진 일정만: 과정·통계·결과를 못 집는 일은 뺀다(2026-12-25)', () => {
  assert.equal(watchFollowable('10일 하원 정보위원회 젠슨 황 출석', '2026-12-10'), true);
  assert.equal(watchFollowable('11일 엔키화이트햇 코스닥 거래 시작', '2026-12-11'), true);
  assert.equal(watchFollowable('2027년 1월 말 개발자들의 개선안 초안', null), false); // 날짜 없음
  assert.equal(watchFollowable('올해 남은 거래일의 업종 동반 하락 일수', '2026-12-31'), false); // 통계
  assert.equal(watchFollowable('23일 삼성전자 DS 전략회의', '2026-12-23'), false); // 비공개 회의
  assert.equal(watchFollowable('21일 대신동 분양', '2026-12-21'), false); // 부동산
  assert.equal(watchFollowable('미국 고용보고서', '12월 5일'), false); // 날짜 꼴이 아님
});

test('일정 후보: FOMC는 미국 날짜 다음 날(한국 시각 새벽)로', () => {
  const list = outlookCandidates('2026-12-07', { us: [], watches: [], news: [] });
  assert.deepEqual(list.map((c) => [c.date, c.text]), [['2026-12-10', '미국 FOMC 기준금리 결정 발표(한국 시간 새벽 4시)']]);
});

test('넘길 소식: 후보의 근거 소식은 꼭, 나머지는 무게·출처 수 차례로', () => {
  const all = [news(1, 'a'), news(2, 'b', { impact: 'major', size: 5 }), news(3, 'c', { impact: 'notable' }), news(4, 'd')];
  const picked = pickOutlookNews(all, [{ ref: 'C1', date: START, text: 'x', source: 'news', mentions: 0, ids: [4] }], 2);
  assert.deepEqual(picked.map((n) => n.id).sort(), [2, 4]);
});

const candidates = outlookCandidates(START, {
  us: [{ id: 50, date: '2026-12-04' }],
  watches: [{ date: '2026-11-28', text: '30일 금융시장안정회의의 증안펀드 논의' }],
  news: [],
}).filter((c) => !c.text.includes('수출입')).map((c, k) => ({ ...c, ref: `C${k + 1}` })); // 매달 1일 수출입 동향은 빼고 본다

test('정리 다듬기: 후보에 없는 일정은 버리고 날짜는 후보 것, 권유는 일정째 또는 이어 읽는 글만 뺀다', () => {
  const raw = {
    headline: '금요일 미국 고용보고서가 이번 주 증시의 분기점이에요',
    events: [
      { ref: 'C1', title: '미국 고용보고서, 코스피 반등을 가를 숫자', teaser: '금요일 밤 미국 11월 고용보고서가 나와요. 지난주 코스피는 4.3% 올랐지만 증권가는 반등의 분기점을 이 숫자로 봐요.', detail: '고용이 예상보다 강하면 지금 사 두세요.', tags: ['국내 주식', '없는 쪽'], ids: [11, 99] },
      { ref: 'C9', title: '지어낸 일정이에요 이건 안 돼요', teaser: '후보에 없는 일정은 날짜를 알 수 없어서 버려야 해요. 이 글은 길이를 맞추려고 쓴 글이에요.', detail: '', tags: [], ids: [] },
      { ref: 'C2', title: '증안펀드 집행, 지금 매수하세요', teaser: '30일 금융권 회의에서 증권시장안정펀드 집행 시점이 정해질 수 있어요. 규모에 따라 수급이 달라져요.', detail: '', tags: [], ids: [] },
    ],
    recap: [{ ref: 'P1', result: '한국은행이 기준금리를 3.25%로 0.25%p 올렸어요.', ids: [12] }, { ref: 'P9', result: '모르는 일정의 결과예요 버려요.', ids: [12] }],
    economy: { headline: '외국인 자금이 돌아오며 코스피가 반등한 한 주였어요', notes: [{ key: 'kospi', text: '증안펀드 기대에 외국인 매수가 들어오며 크게 올랐어요.' }, { key: 'nope', text: '모르는 지표는 버려요 길이 맞추기' }] },
  };
  const out = cleanOutlook(raw, candidates, [11, 12], ['kospi'], [{ ref: 'P1', date: '2026-11-26', title: '한국은행 기준금리 결정' }])!;
  assert.equal(out.events.length, 1);
  assert.equal(out.events[0]!.date, '2026-12-04');
  assert.equal(out.events[0]!.source, 'calendar');
  assert.equal(out.events[0]!.detail, ''); // 이어 읽는 글의 권유만 빠진다
  assert.deepEqual(out.events[0]!.tags, ['국내 주식']);
  assert.deepEqual(out.events[0]!.ids, [11]);
  assert.deepEqual(out.recap, [{ date: '2026-11-26', event: '한국은행 기준금리 결정', result: '한국은행이 기준금리를 3.25%로 0.25%p 올렸어요.', ids: [12] }]);
  assert.deepEqual(out.economy?.notes.map((n) => n.key), ['kospi']);
  assert.equal(cleanOutlook({ ...raw, events: [] }, candidates, [11], [], []), null);
  assert.equal(cleanOutlook({ ...raw, headline: '' }, candidates, [11], [], []), null);
  assert.equal(cleanOutlook({ ...raw, economy: { headline: '', notes: [] } }, candidates, [11], [], [])!.economy, undefined);
});

test('프롬프트: 후보 번호·날짜·출처, 지난주 시장과 미리 본 일정이 없으면 없음', () => {
  const p = outlookPrompt(START, candidates, [news(11, '코스피 4.3% 급등', { short: '정부 시장 안정화 기대' })], [], []);
  assert.match(p, /\[이번 주\] 11월 30일\(월\) ~ 12월 6일\(일\)/);
  assert.match(p, /C1 12월 4일\(금\) · 미국 고용보고서 발표\(한국 시간 밤 10시 30분\) · 발표 일정/);
  assert.match(p, /C2 11월 30일\(월\) · 30일 금융시장안정회의의 증안펀드 논의 · 지난주 브리핑 1번/);
  assert.match(p, /\[지난주 시장\] 없음/);
  assert.match(p, /\[지난 리포트에서 미리 본 일정\]\n없음/);
  assert.match(p, /\[11\] 코스피 4\.3% 급등 — 정부 시장 안정화 기대/);
});

const outlook: Outlook = {
  v: 1,
  start: START,
  headline: '금요일 미국 고용보고서가 이번 주 증시의 분기점이에요',
  events: [
    { date: '2026-12-04', title: '미국 고용보고서, 코스피 반등을 가를 숫자', teaser: '맛보기 글이에요.', detail: '비밀스러운 이어 읽는 글이에요.', tags: ['국내 주식', '금리·대출'], ids: [11], source: 'calendar' },
    { date: '2026-11-30', title: '증안펀드 집행 시점이 정해지는 회의', teaser: '두 번째 맛보기.', detail: '', tags: ['국내 주식'], ids: [], source: 'briefing' },
    { date: '2026-12-01', title: '비밀스러운 다른 일정 제목', teaser: '세 번째 맛보기.', detail: '다른 이어 읽기.', tags: ['부동산'], ids: [], source: 'news' },
  ],
  recap: [],
  items: {},
  model: 'test',
};

test('Free 맛보기 일정(알림 본문용): 관심이 닿는 일정을 고른다', () => {
  assert.deepEqual(interestTags(['아파트 청약을 준비해요', '반도체']), ['반도체', '부동산']);
  assert.deepEqual(interestTags(['주식을 해요']), ['국내 주식']);
  assert.equal(pickTeaser(outlook.events, ['부동산']), 2);
  assert.equal(pickTeaser(outlook.events, []), 0); // 관심을 모르면 가장 중요한 일정
});

test("Free 이번 주 리포트: 일정은 전부 날짜 차례로, '결과에 따라'는 결과 글이 있는 첫 일정의 첫 갈래 앞부분만", () => {
  const withPaths: Outlook = {
    ...outlook,
    events: [
      {
        ...outlook.events[0]!,
        detail: '갈래를 이어 붙인 글',
        paths: [
          { when: '예상보다 강하면', then: '연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있어요. 둘째 문장은 비밀스러운 뒷부분이에요.', signal: 'red' },
          { when: '예상보다 약하면', then: '다른 갈래의 비밀스러운 글이에요.', signal: 'yellow' },
        ],
      },
      outlook.events[1]!, // 결과 글 없음
      { ...outlook.events[2]!, paths: [{ when: '숨긴 조건', then: '숨긴 결과 글이에요', signal: 'green' }, { when: '숨긴 조건 둘', then: '숨긴 결과 글 둘이에요.' }] },
    ],
  };
  const p = aheadPreview(withPaths);
  assert.deepEqual(p.events.map((e) => [e.date, e.title, e.outcomes]), [
    ['2026-11-30', '증안펀드 집행 시점이 정해지는 회의', 0],
    ['2026-12-01', '비밀스러운 다른 일정 제목', 2],
    ['2026-12-04', '미국 고용보고서, 코스피 반등을 가를 숫자', 2],
  ]);
  assert.deepEqual(p.events.map((e) => e.teaser), ['두 번째 맛보기.', '세 번째 맛보기.', '맛보기 글이에요.']);
  // 날짜 차례로 결과 글이 있는 첫 일정(12-01)의 첫 갈래만
  assert.deepEqual(p.events[1]!.peek, { when: '숨긴 조건', signal: 'green', then: '숨긴 결과 글이에요. 숨긴 결과 글 둘이에요.'.slice(0, '숨긴 결과 글이에요'.length) });
  assert.equal(p.events[0]!.peek, undefined);
  assert.equal(p.events[2]!.peek, undefined);
  const sent = JSON.stringify(p);
  for (const hidden of ['이어 읽는 글', '갈래를 이어 붙인', '예상보다 강하면', '연준의 금리', '다른 갈래', '숨긴 조건 둘', '숨긴 결과 글 둘']) assert.ok(!sent.includes(hidden), hidden);
  assert.deepEqual(p.locked.map((l) => [l.label, l.count]), [['결과에 따라 달라지는 것', 2]]);
});

test("Free '결과에 따라' 앞부분: 첫 문장(짧으면 둘째까지), 72자까지", () => {
  const one = (then: string) => aheadPreview({ ...outlook, events: [{ ...outlook.events[0]!, paths: [{ when: '강하면', then }] }] }).events[0]!.peek?.then;
  assert.equal(one('연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있어요. 뒷부분은 보내지 않아요.'), '연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있어요.');
  assert.equal(one('짧은 첫 문장이에요. 둘째 문장까지 보여요. 셋째는 안 보여요.'), '짧은 첫 문장이에요. 둘째 문장까지 보여요.');
  // 두 문장짜리 갈래는 첫 문장이 짧아도 둘째(크기·기간)를 내보내지 않는다(2026-12-27 캡처에서 첫 갈래가 통째로 보였다)
  assert.equal(one('반도체주에 생산 회복 기대가 먼저 붙을 수 있습니다. 부진 우려가 이미 반영됐을 가능성이 있습니다.'), '반도체주에 생산 회복 기대가 먼저 붙을 수 있습니다.');
  assert.equal(one('가'.repeat(80))?.length, 72);
  // 일정 2~3줄(teaser)도 앞부분만(2026-12-01 사용자: 2줄까지만)
  const long = aheadPreview({ ...outlook, events: [{ ...outlook.events[0]!, teaser: '금요일 밤 미국 11월 고용보고서가 나와요. 지난주 코스피는 4,915.68에 마쳤고 반등의 분기점을 이 숫자로 봐요. 발표 뒤 달러와 미국 금리도 함께 크게 움직일 수 있어요. 다음 주 물가까지 이어 보는 사람이 많아서 한 주 내내 말이 많을 것으로 보여요.' }] });
  assert.equal(long.events[0]!.teaser, '금요일 밤 미국 11월 고용보고서가 나와요. 지난주 코스피는 4,915.68에 마쳤고 반등의 분기점을 이 숫자로 봐요.');
  assert.ok(!JSON.stringify(long).includes('발표 뒤 달러'));
  assert.equal(one(`${'가나다라 '.repeat(15)}마지막 낱말`), `${'가나다라 '.repeat(14)}가나다라`.slice(0, 72).replace(/\s\S*$/, '')); // 낱말 중간에서 자르지 않는다
  // 갈래 없는 예전 정리는 글 앞부분만(조건 없음)
  assert.deepEqual(aheadPreview({ ...outlook, events: [outlook.events[0]!] }).events[0]!.peek, { then: '비밀스러운 이어 읽는 글이에요.' });
});

test('관심사별로 보면: E번호를 일정 차례로, 권유·모르는 번호·같은 이름은 버린다', () => {
  const raw = {
    personal: [
      { about: '변동금리 대출', title: '금요일 고용 숫자에 걸린 대출 금리', text: '미국 고용이 예상보다 강하면 시장 금리가 올라 변동금리 대출 이자에도 닿을 수 있어요. 발표 뒤 국고채 금리 움직임을 보면 돼요.', refs: ['E1', 'E7'] },
      { about: '국내 주식', title: '증안펀드 회의, 지금 사 두세요', text: '이 글은 권유라서 버려져야 하는 글이에요. 길이를 맞추려고 조금 더 써요.', refs: ['E2'] },
      { about: '변동금리 대출', title: '같은 사정은 한 번만 써요', text: '같은 사정 이름이 또 나오면 뒤의 것은 버려요. 길이를 맞추려고 조금 더 써요.', refs: ['E1'] },
      { about: '반도체', title: '연결할 일정이 없어요', text: '닿는 일정 번호가 없으면 버려요. 길이를 맞추려고 조금 더 써요.', refs: ['E9'] },
    ],
  };
  assert.deepEqual(cleanAhead(raw, 3), [{ about: '변동금리 대출', title: '금요일 고용 숫자에 걸린 대출 금리', text: '미국 고용이 예상보다 강하면 시장 금리가 올라 변동금리 대출 이자에도 닿을 수 있습니다. 발표 뒤 국고채 금리 움직임을 보면 됩니다.', events: [0] }]);
  assert.deepEqual(cleanAhead({}, 3), []);
  // 형광펜 구절은 글에 그대로 있을 때만(2026-12-07)
  const marked = cleanAhead({ personal: [{ ...raw.personal[0]!, mark: '변동금리 대출 이자에도 닿을 수 있어요' }, { ...raw.personal[2]!, about: '국고채', mark: '글에 없는 구절을 지어냈어요' }] }, 3);
  assert.equal(marked[0]!.mark, '변동금리 대출 이자에도 닿을 수 있습니다');
  assert.equal(marked[1]!.mark, undefined);
  const prompt = aheadPrompt(outlook, ['변동금리 대출이 있어요'], ['반도체'], []);
  assert.match(prompt, /E1 12월 4일\(금\) 미국 고용보고서/);
  assert.match(prompt, /\[지난주 읽은 소식\] 없음/);
});

test('알림 본문: Premium은 관심사별 첫 칸, Free는 맛보기 일정의 날짜와 제목', () => {
  assert.equal(aheadPushBody(outlook, { teaser: 0, personal: [{ about: '변동금리 대출', title: '금요일 고용 숫자에 걸린 대출 금리', text: '', events: [0] }] }), '변동금리 대출 · 금요일 고용 숫자에 걸린 대출 금리');
  assert.equal(aheadPushBody(outlook, { teaser: 1 }), '11월 30일(월) 증안펀드 집행 시점이 정해지는 회의');
  assert.equal(aheadPushBody({ ...outlook, events: [] }, { teaser: 0 }), outlook.headline);
});

test('결과에 따라 갈래: 두 갈래만, 권유·오르내림 단정·모양이 틀리면 갈래째 버린다(가능성으로 쓴 건 둔다)', () => {
  const good = [
    { when: '예상보다 강하면', then: '연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있어요.', signal: 'red' },
    { when: '예상보다 약하면', then: '금리 인하 기대가 살아나지만 경기 둔화 우려가 함께 커질 수 있어요.', signal: 'yellow' },
  ];
  assert.deepEqual(cleanPaths(good), good.map((p) => ({ ...p, then: p.then.replace('있어요', '있습니다') }))); // 설명은 합쇼체로(2026-12-27)
  assert.equal(cleanPaths([good[0], { ...good[1], signal: 'blue' }])[1]!.signal, undefined); // 모르는 신호는 뺀다(갈래는 둔다)
  assert.deepEqual(cleanPaths([good[0]]), []); // 한 갈래뿐이면 없음
  assert.deepEqual(cleanPaths([good[0], { when: '예상보다 약하면', then: '지금 미국 주식을 사 두세요. 금리 인하 기대가 살아나요.' }]), []); // 권유
  assert.deepEqual(cleanPaths([good[0], { when: '예상보다 약하면', then: '금리 인하 기대가 살아나 코스피가 오를 거예요. 수출주도 힘을 받아요.' }]), []); // 오르내림 단정
  assert.equal(cleanPaths([good[0], { when: '예상보다 약하면', then: '금리 인하 기대가 살아나 코스피가 반등할 가능성이 커져요. 수출주 실적 기대도 함께 살아나요.' }]).length, 2); // 가능성으로 쓴 건 괜찮다
  assert.deepEqual(cleanPaths([good[0], { when: '예상보다 약하면', then: '짧아요' }]), []); // 너무 짧음
});

test('볼 숫자: 자료에 그대로 있는 숫자만, 자료가 없으면 버린다', () => {
  const src = '[지난주 시장] kospi 코스피 5,012.30 → 4,915.68 (-1.9%)';
  assert.deepEqual(cleanWatch({ label: '지난주 마감', value: '4,915.68' }, src), { label: '지난주 마감', value: '4,915.68' });
  assert.deepEqual(cleanWatch({ label: '지난주 마감', value: '4915.68' }, src), { label: '지난주 마감', value: '4915.68' }); // 쉼표 없이 써도
  assert.equal(cleanWatch({ label: '시장 예상', value: '4.1%' }, src), undefined); // 자료에 없는 숫자
  assert.equal(cleanWatch({ label: '기준선', value: '높음' }, src), undefined); // 숫자가 없음
  assert.equal(cleanWatch({ label: '지난주 마감', value: '4,915.68' }), undefined); // 자료를 안 주면
});

test('정리: 갈래가 있으면 detail은 갈래를 이어 붙인 글, Free에는 첫 갈래 앞부분만', () => {
  const candidates = outlookCandidates(START, { us: [{ id: 50, date: '2026-12-04' }], watches: [], news: [] }).filter((c) => !c.text.includes('수출입')).map((c, k) => ({ ...c, ref: `C${k + 1}` })); // 매달 1일 수출입 동향은 빼고 본다
  const raw = {
    headline: '금요일 미국 고용보고서가 이번 주 증시의 분기점이에요',
    events: [
      {
        ref: candidates[0]!.ref,
        title: '미국 고용보고서, 코스피 반등을 가를 숫자',
        teaser: '금요일 밤 미국 11월 고용보고서가 나와요. 지난주 코스피는 4,915.68에 마쳤고 반등의 분기점을 이 숫자로 봐요.',
        paths: [
          { when: '예상보다 강하면', then: '연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있어요.', signal: 'red' },
          { when: '예상보다 약하면', then: '금리 인하 기대가 살아나지만 경기 둔화 우려가 함께 커질 수 있어요.', signal: 'yellow' },
        ],
        watch: { label: '연준 금리 상단', value: '4,915.68' },
        tags: ['미국 주식'],
        ids: [],
      },
    ],
    recap: [],
    economy: { headline: '', notes: [] },
  };
  const out = cleanOutlook(raw, candidates, [], [], [], 'kospi 코스피 4,915.68');
  assert.ok(out);
  const e = out!.events[0]!;
  assert.equal(e.paths?.length, 2);
  assert.equal(e.detail, '예상보다 강하면 연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있습니다. 예상보다 약하면 금리 인하 기대가 살아나지만 경기 둔화 우려가 함께 커질 수 있습니다.');
  assert.deepEqual(e.watch, { label: '연준 금리 상단', value: '4,915.68' });
  // Free는 첫 갈래의 조건과 앞부분만, 둘째 갈래는 갈래 수로만(2026-12-01)
  const p = aheadPreview({ ...outlook, events: out!.events });
  assert.deepEqual(p.events[0]!.peek, { when: '예상보다 강하면', signal: 'red', then: '연준의 금리 인하 기대가 줄어 달러와 미국 금리 쪽 부담이 커질 수 있습니다.' });
  assert.equal(p.events[0]!.outcomes, 2);
  const sent = JSON.stringify(p);
  assert.ok(!sent.includes('예상보다 약하면') && !sent.includes('경기 둔화'), '둘째 갈래는 내려보내지 않는다');
});

test('형광펜 구절: 글에 글자 그대로 있고 한 줄쯤일 때만, Free에는 보내는 앞부분 안에 있을 때만', () => {
  const then = '보고서 내용과 위험 요인을 확인하는 시점이 늦어져 불확실성이 커질 가능성이 있어요. 제출 기한을 넘긴 것은 처음이에요.';
  assert.equal(markIn('불확실성이 커질 가능성이 있어요', then), '불확실성이 커질 가능성이 있어요');
  assert.equal(markIn('불확실성이 커질 가능성이 있어요.', then), '불확실성이 커질 가능성이 있어요'); // 끝 마침표는 뗀다
  assert.equal(markIn('글에 없는 구절을 지어냈어요', then), undefined);
  assert.equal(markIn('짧아요', then), undefined);
  assert.equal(markIn(then, then), undefined); // 글 전체는 형광펜이 아니다
  const two = [
    { when: '추가 지연되면', then, signal: 'red', mark: '불확실성이 커질 가능성이 있어요' },
    { when: '예정대로 내면', then: '지연 자체에 대한 불확실성은 줄고 공시를 확인할 수 있어요. 통제 논란은 이어질 수 있어요.', signal: 'yellow', mark: '없는 구절이에요 지어냄' },
  ];
  const paths = cleanPaths(two);
  assert.equal(paths[0]!.mark, '불확실성이 커질 가능성이 있습니다'); // 글을 합쇼체로 바꾸면 구절도 같이
  assert.equal(paths[1]!.mark, undefined);
  // Free: 앞부분(첫 문장) 안의 구절만 보낸다
  const p = aheadPreview({ ...outlook, events: [{ ...outlook.events[0]!, teaser: '맛보기 첫 문장은 서른 자를 넘게 길게 써서 앞부분이 여기서 끝나요. 둘째 문장의 핵심 구절은 가려져요. 셋째 문장까지 이어 써서 백열두 자를 넘긴 글이에요. 넷째 문장은 길이를 맞추려고 조금 더 이어 쓴 글이에요. 다섯째 문장도 있어요.', mark: '둘째 문장의 핵심 구절', paths: [{ ...paths[0]! }, { when: '예정대로 내면', then: '두 번째 갈래 글이에요. 충분히 길게 써요.' }] }] });
  assert.equal(p.events[0]!.mark, undefined);
  assert.equal(p.events[0]!.peek?.mark, '불확실성이 커질 가능성이 있습니다');
});

test('리포트 알림 제목: 이번 주 승부처 한 줄은 24자 안쪽 평어만(2026-12-19)', async () => {
  const { cleanReportPushTitle } = await import('../outlook');
  assert.equal(cleanReportPushTitle('급락 뒤 한 주, 물가·소비·엔화가 가른다'), '급락 뒤 한 주, 물가·소비·엔화가 가른다');
  assert.equal(cleanReportPushTitle('금리 인상 확률 95%, 운명의 한 주.'), '금리 인상 확률 95%, 운명의 한 주');
  assert.equal(cleanReportPushTitle('이번 주는 미국 물가가 가장 중요해요'), undefined);
  assert.equal(cleanReportPushTitle('이번 주 리포트 나왔다'), undefined);
  assert.equal(cleanReportPushTitle('금리 오를까, 운명의 한 주?'), undefined);
  assert.equal(cleanReportPushTitle('가'.repeat(25)), undefined);
  assert.equal(cleanReportPushTitle(''), undefined);
});

test('알림 본문은 제목(이번 주 승부처)과 같은 일정(2026-12-25: 제목 GDP·물가인데 본문이 분양이었다)', () => {
  const o = {
    ...outlook,
    pushTitle: '미국 GDP·물가, 증시 향방 가를 숫자',
    events: [
      { ...outlook.events[1]!, date: '2026-12-21', title: '대신동 542가구 분양, 청약 경쟁에 실수요 갈림' },
      { ...outlook.events[0]!, date: '2026-12-23', title: '미국 GDP·PCE, 성장과 물가에 출렁일 증시' },
    ],
  };
  assert.equal(pushTitleEvent(o.events, o.pushTitle), 1);
  assert.equal(aheadPushBody(o, { teaser: 0 }), '12월 23일(수) 미국 GDP·PCE, 성장과 물가에 출렁일 증시');
  // Premium은 그 일정에 닿는 관심사 칸이 있으면 그것, 없으면 그 일정
  const near = { about: '미국 주식', title: '미 GDP·PCE 발표, 미국 증시 금리 부담 가늠', text: '', events: [1] };
  const other = { about: '변동금리 대출', title: '분양 일정에 걸린 대출 금리', text: '', events: [0] };
  assert.equal(aheadPushBody(o, { teaser: 0, personal: [other, near] }), '미국 주식 · 미 GDP·PCE 발표, 미국 증시 금리 부담 가늠');
  assert.equal(aheadPushBody(o, { teaser: 0, personal: [other] }), '12월 23일(수) 미국 GDP·PCE, 성장과 물가에 출렁일 증시');
  // 제목이 어느 일정도 가리키지 않으면 예전대로
  assert.equal(pushTitleEvent(o.events, '운명의 한 주'), -1);
  assert.equal(aheadPushBody({ ...o, pushTitle: '운명의 한 주' }, { teaser: 0 }), '12월 21일(월) 대신동 542가구 분양, 청약 경쟁에 실수요 갈림');
});

// ---- 이번 주 일정 검토 여섯 가지(2026-12-27) ----

const YEAR_END = outlookCandidates('2026-12-28', { us: [], watches: [], news: [], earnings: [] });

test('일정 후보: 성장률과 개인소비지출 물가가 같은 날이면 한 일정으로', () => {
  const list = outlookCandidates('2026-12-21', { us: [{ id: 53, date: '2026-12-23' }, { id: 54, date: '2026-12-23' }], watches: [{ date: '2026-12-19', text: '22일 미국 3분기 GDP 확정치 발표' }], news: [], earnings: [] });
  const us = list.filter((c) => c.text.includes('GDP'));
  assert.equal(us.length, 1);
  assert.match(us[0]!.text, /^미국 GDP·개인소비지출\(PCE\) 물가 발표/);
  assert.equal(us[0]!.date, '2026-12-23'); // 하루 어긋난 브리핑 날짜가 아니라 발표 일정의 날짜
});

test('승부처: 발표 일정 가운데 증시를 가장 크게 움직여 온 것이 맨 앞, 직전 값·기준 숫자·지난 발표 뒤를 일정에 옮긴다', () => {
  const facts = { last: [{ value: '100.2% 증가', basis: '전년 대비', period: '11월' }], split: ['증가율이 100.2%보다 높으면', '100.2%보다 낮으면'] as [string, string], reaction: { days: [{ date: '2026-12-01', pct: 1.21 }, { date: '2026-11-02', pct: 2.24 }, { date: '2026-10-01', pct: 1.95 }] } };
  const list = YEAR_END.map((c) => (c.text.includes('수출입') ? { ...c, facts } : c));
  const key = keyCandidate(list)!;
  assert.match(key.text, /수출입/);
  const prompt = outlookPrompt('2026-12-28', list, [], [], [], ['12월 29일(화) 배당락일']);
  assert.match(prompt, /수출입 동향 발표\(오전 9시\) · 발표 일정 · 이번 주 승부처/);
  assert.match(prompt, /직전 값: 11월 100\.2% 증가\(전년 대비\)/);
  assert.match(prompt, /국내 증시 반영: 1월 4일\(월\) 오전 10시/);
  assert.match(prompt, /갈래 조건: '증가율이 100\.2%보다 높으면'/);
  assert.match(prompt, /\[증시 달력\]\n12월 29일\(화\) 배당락일/);
  const ref = (re: RegExp) => list.find((c) => re.test(c.text))!.ref;
  const paths = (a: string, b: string) => [{ when: a, then: '원가 부담이 줄어 유통주 실적 기대 확대', signal: 'green' }, { when: b, then: '시장금리가 올라 대출 이자 부담 확대', signal: 'red' }];
  const out = cleanOutlook(
    {
      headline: '반도체 수출 두 배 행진, 새해 첫 장 훈풍 이어지나',
      events: [
        { ref: ref(/소비자물가/), title: '한국 소비자물가, 장바구니 부담 이어질까', teaser: '먹거리 가격이 전체 물가를 끌어올린 흐름. 대출 금리 방향을 가를 숫자.', paths: paths('예상보다 높으면', '낮으면'), tags: ['물가·생활비'], ids: [] },
        // 낮은 쪽을 앞에 쓴 답도 기준 숫자에 맞춰 차례를 바로잡는다
        { ref: ref(/수출입/), title: '한국 수출입 동향, 반도체 훈풍 계속될까', teaser: '반도체가 수출을 이끈 한 해의 마지막 성적표. 새해 실적 기대의 출발점.', paths: paths('증가세가 약하면', '증가세가 강하면'), tags: ['반도체'], ids: [] },
      ],
      recap: [],
    },
    list, [], [], [], prompt,
  )!;
  assert.match(out.events[0]!.title, /수출입/);
  assert.equal(out.events[0]!.key, true);
  assert.equal(out.events[1]!.key, undefined);
  assert.deepEqual(out.events[0]!.paths!.map((p) => [p.when, p.signal]), [['증가율이 100.2%보다 높으면', 'red'], ['100.2%보다 낮으면', 'green']]);
  assert.equal(out.events[0]!.last![0]!.value, '100.2% 증가');
  assert.equal(out.events[0]!.reaction!.days.length, 3);
  // Free도 직전 값과 지난 발표 뒤 코스피는 본다. 갈래 글은 가린다
  const free = aheadPreview({ v: 1, start: '2026-12-28', ...out, dayPast: { ex_dividend: [{ date: '2025-12-29', pct: 2.2 }] }, items: {}, model: 'm' });
  const trade = free.events.find((e) => e.title.includes('수출입'))!;
  assert.equal(trade.key, true);
  assert.equal(trade.last![0]!.value, '100.2% 증가');
  assert.equal(free.dayPast!.ex_dividend!.length, 1);
  assert.ok(!JSON.stringify(free).includes('시장금리가 올라'));
});

test('갈래 조건: 시장 예상을 찾으면 예상이 기준, 조건이 이미 맞으면 차례를 바꾸지 않는다', () => {
  const p = [{ when: '2.7%보다 높으면', then: '가' }, { when: '2.7%보다 낮으면', then: '나' }];
  assert.deepEqual(withSplit(p, ['2.7%보다 높으면', '2.7%보다 낮으면']).map((x) => x.then), ['가', '나']);
  assert.deepEqual(withSplit(p, undefined), p);
  const e = { date: '2027-01-13', title: '미국 소비자물가, 금리 부담', teaser: 't', detail: 'd', tags: [], ids: [], source: 'calendar' as const, last: [{ value: '2.7%', basis: '전년 대비' }], split: ['2.7%보다 높으면', '2.7%보다 낮으면'] as [string, string], paths: p, expect: '전년 대비 2.8% 상승' };
  assert.deepEqual(expectSplit(e).paths!.map((x) => x.when), ['예상 2.8%보다 높으면', '예상 2.8%보다 낮으면']);
  assert.equal(expectSplit({ ...e, expect: undefined }).split![0], '2.7%보다 높으면');
});

const THEN = '금리 걱정을 덜게 된 건설주가 석 달 만에 반등할 수 있습니다. 다만 금리 결정이 곧 이어져서, 하루 반등에 그칠 가능성이 큽니다.';
test('남는 게 없는 말: 갈림길·시험대, 다른 지표로 읽히는 이름, 되풀이한 숫자, 무엇보다인지 모를 조건', () => {
  const ev = (title: string, teaser: string, when = '집행안이 나오면') => ({ date: '2026-12-30', title, teaser, detail: '', tags: [], ids: [], source: 'calendar' as const, paths: [{ when, then: THEN }, { when: '미뤄지면', then: '많이 오른 건설주부터 이익을 챙기려는 매물이 나오기 쉽습니다. 이틀 뒤 고용 발표가 있어 하루 흔들림에 그칠 가능성이 큽니다.' }] });
  const issues = outlookStyleIssues({
    headline: '반도체 수출, 새해 증시 갈림길',
    events: [ev('한국 산업활동, 수출 물가 부담', '지난달 생산이 21.7% 급락했습니다. 반도체 때문입니다.'), ev('한국 소비자물가, 생활비', '지난달 농산물값이 21.7% 급락한 뒤 멈췄습니다.', '예상보다 강하면')],
  });
  assert.equal(issues.length, 4);
  const trade = { ...ev('한국 수출입 동향, 반도체 독주', '반도체를 뺀 수출은 제자리입니다. 자동차·화학 실적이 숨을 고르고 있습니다.'), paths: [], last: [{ value: '100.2% 증가', basis: '전년 대비' }] };
  assert.match(outlookStyleIssues({ headline: '수출 증가율 100.2%, 반도체 기대', events: [trade] })[0]!, /지난번 숫자/);
  assert.deepEqual(outlookStyleIssues({ headline: '11월 100.2% 뛴 수출, 반도체 독주 이어지나', events: [trade] }), []);
  assert.equal(outlookStyleIssues({ headline: '두 배 뛴 수출, 새해 첫 장 훈풍', events: [ev('한국 산업활동, 두 달째 줄어들까', '생산이 뒷걸음쳤습니다. 경기 흐름을 가를 발표입니다. 제조업 실적에 닿는 지표입니다.')] }).length, 3);
  assert.deepEqual(outlookStyleIssues({ headline: '반도체 수출 두 배, 새해 첫 장 훈풍', events: [ev('한국 산업활동, 두 달째 줄어들까', '생산이 뒷걸음쳤습니다.')] }), []);
});

// 2026-12-27 사용자 '결과에 따라에 들어가는 내용이 너무 당연한거'
test('갈래 글이 조건을 뒤집은 말뿐이면 다시 쓰게 하고, 업종 위치·기간을 말하면 둔다', () => {
  const ev = (then: string) => ({ date: '2026-12-31', title: '한국 소비자물가, 장바구니 부담', teaser: '석유류가 다시 오르고 있습니다.', detail: '', tags: [], ids: [], source: 'calendar' as const, split: ['2.7%보다 높으면', '2.7%보다 낮으면'] as [string, string], paths: [{ when: '2.7%보다 높으면', then }, { when: '2.7%보다 낮으면', then: THEN }] });
  const of = (then: string) => outlookStyleIssues({ headline: '석유류 오름세, 연말 물가 부담', events: [ev(then)] });
  assert.match(of('물가 부담이 이어지고 시장금리 하락 기대가 약해집니다.')[0]!, /두 문장/);
  for (const plain of ['물가 부담이 이어집니다. 시장금리 하락 기대가 약해집니다.', '물가 부담이 지속됩니다. 금리 하락 기대가 후퇴합니다.', '수출 실적 기대가 커질 수 있습니다. 소비 부담이 줄어듭니다.']) assert.match(of(plain).join('\n'), /뒤집은 말/, plain);
  // 말끝이 합쇼체가 아니면 다시 쓰게 한다(2026-12-27)
  assert.match(of('물가 부담 속 건설주 휘청. 하루 반응에 그칠 듯')[0]!, /합니다/);
  assert.deepEqual(of('한 달 새 뒷걸음친 건설주에 금리 기대가 붙을 수 있습니다. 물가 하나로는 금리 결정까지 이어지기 어려워 하루 반응에 그칠 가능성이 큽니다.'), []);
});

test('갈래 기록 줄: 코드가 정한 조건에만 붙고, 시장 예상으로 기준이 바뀌면 떨어진다. Free는 보이는 첫 갈래만', () => {
  const e = {
    date: '2026-12-31', title: '한국 소비자물가, 장바구니 부담', teaser: '석유류가 다시 오르고 있습니다.', detail: 'x', tags: [], ids: [], source: 'calendar' as const,
    last: [{ value: '2.7%', basis: '전년 대비', period: '11월' }], split: ['2.7%보다 높으면', '2.7%보다 낮으면'] as [string, string],
    records: [{ of: 15, kospi: 11, mid: 0.4, semi: 10 }, { of: 14, kospi: 9, mid: 0.9 }] as OutlookEvent['records'],
    paths: [{ when: '2.7%보다 높으면', then: THEN }, { when: '2.7%보다 낮으면', then: THEN }],
  };
  assert.equal(pathRecordLine(e, '2.7%보다 높으면'), '지난 3년 15번 중 코스피 11번, 반도체 10번 상승');
  assert.equal(pathRecordLine(e, '예상과 비슷하면'), undefined);
  assert.match(recordFactLines(e).at(-1)!, /비슷함/);
  const moved = expectSplit({ ...e, expect: '전년 대비 2.9%' });
  assert.equal(moved.paths![0]!.when, '예상 2.9%보다 높으면');
  assert.equal(moved.records, undefined);
  const free = aheadPreview({ v: 1, start: '2026-12-28', headline: 'h', events: [e], recap: [], items: {}, model: 'm' } as unknown as Outlook);
  assert.equal(free.events[0]!.peek?.record, '지난 3년 15번 중 코스피 11번, 반도체 10번 상승');
  assert.ok(!JSON.stringify(free).includes('14번')); // 둘째 갈래 기록은 보내지 않는다
});

test('앞으로의 일정: 다음 두 주의 큰 발표와 증시 날짜', () => {
  const lines = laterLines('2026-12-28').join('\n');
  assert.match(lines, /1월 8일\(금\) 미국 고용보고서/);
  assert.match(lines, /1월 14일\(목\) 한국은행 금리 결정/);
  assert.match(lines, /10시/);
});

test('다시 쓴 글에서 나아진 칸만 가져온다: 일정 종류·차례·승부처는 처음 글 그대로', () => {
  const ev = (date: string, title: string, ids: number[] = [], key = false) => ({ date, title, teaser: '반도체를 뺀 수출은 제자리. 자동차 실적이 숨 고르는 중', detail: '', tags: [], ids, source: 'calendar' as const, ...(key ? { key: true as const } : {}) });
  const a: Pick<Outlook, 'headline' | 'pushTitle' | 'events' | 'recap'> = { headline: '새해 증시 갈림길', events: [ev('2027-01-01', '한국 수출입 동향, 반도체 시험대', [1], true), ev('2026-12-31', '한국 소비자물가, 장바구니 부담', [2])], recap: [] };
  const b = { headline: '반도체 수출 두 배, 새해 첫 장 훈풍', pushTitle: '반도체 수출, 새해 첫 관문', events: [ev('2026-12-31', '한국 소비자물가, 물가 갈림길'), ev('2027-01-01', '한국 수출입 동향, 반도체 독주', [2, 3])] };
  const m = mergeBetter(a, b);
  assert.equal(m.headline, b.headline);
  assert.equal(m.pushTitle, b.pushTitle);
  assert.deepEqual(m.events.map((e) => e.title), ['한국 수출입 동향, 반도체 독주', '한국 소비자물가, 장바구니 부담']);
  assert.equal(m.events[0]!.key, true);
  assert.deepEqual(m.events[0]!.ids, [3]); // 다른 일정이 이미 쓰는 소식은 붙이지 않는다
  assert.deepEqual(m.recap, []);
});

test('다시 쓴 글이 넣은 공식 발표는 처음에 빠졌어도 더한다(소식에서 온 일정은 아니다)', () => {
  const ev = (title: string, date: string, extra: Partial<OutlookEvent> = {}): OutlookEvent => ({ date, title, teaser: '앞서 나온 잠정치가 방향을 보여 줬습니다.', detail: '', tags: [], ids: [], source: 'calendar', ...extra });
  const last = [{ label: '생산', at: '10월', value: '0.9% 감소' }];
  const a = { headline: '12월 수출, 반도체주 되살릴까', events: [ev('한국 수출입 동향, 반도체 독주 이어질까', '2027-01-01', { key: true, ids: [3] })] };
  const b = { headline: a.headline, events: [ev('한국 수출입 동향, 반도체 독주 이어질까', '2027-01-01'), ev('한국 산업활동동향, 두 달째 줄면 경기 부담', '2026-12-30', { key: true, last, ids: [3, 4] }), ev('어느 회사 설명회, 새 제품 나올까', '2026-12-29')] };
  const m = mergeBetter(a, b);
  assert.deepEqual(m.events.map((e) => e.title), [a.events[0]!.title, b.events[1]!.title]);
  assert.equal(m.events[1]!.key, undefined);
  assert.deepEqual(m.events[1]!.ids, [4]);
});

test('아직 안 나온 결과를 나온 것처럼 끝맺은 제목은 다시 쓰게 한다', () => {
  const of = (title: string) => outlookStyleIssues({ headline: '', events: [{ date: '2026-12-31', title, teaser: '앞서 나온 잠정치가 방향을 보여 줬습니다.', detail: '', tags: [], ids: [], source: 'calendar' }] }).filter((s) => s.includes('끝맺었다')).length;
  assert.equal(of('미국 FOMC 의사록, 12월 금리 뒤 긴축 부담 재점화'), 1);
  assert.equal(of('한국 수출입 동향, 11월 100.2% 뒤 반도체주 반색'), 1);
  assert.equal(of('한국 소비자물가, 2.7% 웃돌면 대출 부담 찬바람'), 0);
  assert.equal(of('미국 고용보고서, 5,000선 탈환이냐 추락이냐'), 0);
});

test('다시 쓴 글이 같은 발표를 다른 이름으로 불러도 두 번 넣지 않는다', () => {
  const last = [{ value: '2.7%', basis: '전년 대비', period: '11월' }];
  const ev = (title: string): OutlookEvent => ({ date: '2026-12-31', title, teaser: '앞서 나온 소비심리가 약해진 상태.', detail: '', tags: [], ids: [], source: 'calendar', last });
  const m = mergeBetter({ headline: '12월 물가, 대출 이자 줄까', events: [ev('한국 12월 소비자물가, 2.7% 웃돌면 부담')] }, { headline: '', events: [ev('한국 12월 생활물가, 기름값 부담 이어질까')] });
  assert.equal(m.events.length, 1);
});

test('갈래 글은 먼저 반응하는 업종으로 시작하고, 너무 길면 줄이게 한다', () => {
  const of = (then: string) => outlookStyleIssues({ headline: '', events: [{ date: '2027-01-01', title: '한국 12월 수출, 반도체 독주 이어질까', teaser: '앞서 나온 잠정치가 방향을 보여 줬습니다.', detail: '', tags: [], ids: [], source: 'calendar', split: ['높으면', '낮으면'], paths: [{ when: '높으면', then }] }] }).filter((s) => s.startsWith('then'));
  assert.match(of('자동차·화학은 수출 비중이 작아 반응이 제한될 수 있습니다. 하루 반응에 그칠 가능성이 있습니다.').join(), /반도체/);
  assert.deepEqual(of('석 달 동안 크게 떨어진 반도체주가 먼저 반등할 수 있습니다. 하루 반등에 그칠 가능성이 큽니다.'), []);
  assert.match(of(`석 달 동안 크게 떨어진 반도체주가 먼저 반등할 수 있습니다. ${'앞서 나온 잠정치 때문에 '.repeat(8)}하루 반등에 그칠 가능성이 큽니다.`).join(), /안쪽으로 줄인다/);
});

test('금리에 닿는 일정 제목: 조건과 파장의 방향이 반대면 짚는다', () => {
  assert.equal(moodClash('미국 FOMC 의사록, 더 올리자는 말 강하면 반도체주 반색'), true);
  assert.equal(moodClash('한국 소비자물가, 2.7% 밑돌면 대출 부담 비상'), true);
  for (const t of ['미국 FOMC 의사록, 더 올리자는 말 강하면 반도체 찬바람', '한국 소비자물가, 2.7% 웃돌면 대출 부담 재점화', '한국 소비자물가, 2.7% 밑돌면 건설주 숨통', '한국 12월 수출, 100.2% 웃돌면 반도체 기대감', '미국 소비자물가, 석 달째 둔화 이어질까']) assert.equal(moodClash(t), false, t);
});

test("자료에서 쓰는 이름은 화면 글로 새지 않는다", () => {
  const [a] = cleanPaths([{ when: '높으면', then: '반도체주에 부담. 두 갈래의 과거 기록이 비슷해 방향은 가늠하기 어려움.' }, { when: '낮으면', then: '반도체주가 숨을 돌릴 여지. 과거 기록상 코스피 방향은 엇갈림.' }]);
  assert.equal(a!.then, '반도체주에 부담이 있습니다. 두 결과의 과거 기록이 비슷해 방향은 가늠하기 어렵습니다.');
});

test("공식 발표의 '결과에 따라'가 통째로 빠지면 다시 쓰게 하고, 빠진 글을 나아진 글로 치지 않는다", () => {
  const last = [{ value: '2.7%', basis: '전년 대비', period: '11월' }];
  const paths = [{ when: '2.7%보다 높으면', then: '금리 부담 지속.' }, { when: '2.7%보다 낮으면', then: THEN }];
  const ev = (over: Partial<OutlookEvent>): OutlookEvent => ({ date: '2026-12-31', title: '한국 12월 소비자물가, 2.7% 웃돌면 대출 부담', teaser: '앞서 나온 소비심리가 약해진 상태.', detail: '', tags: [], ids: [], source: 'calendar', last, ...over });
  assert.match(outlookStyleIssues({ headline: '', events: [ev({})] }).join(), /paths/);
  const m = (a: OutlookEvent, b: OutlookEvent) => mergeBetter({ headline: '', events: [a] }, { headline: '', events: [b] }).events[0]!.paths;
  assert.deepEqual(m(ev({ paths }), ev({})), paths);
  assert.deepEqual(m(ev({}), ev({ paths })), paths);
});

test('일정 후보의 미국 발표 시각은 서머타임이면 한 시간 당겨진다(3월 18일 새벽 FOMC부터)', () => {
  const march = outlookCandidates('2027-03-15', { us: [{ id: 9, date: '2027-03-16' }], watches: [], news: [] }).map((c) => c.text);
  assert.ok(march.includes('미국 FOMC 기준금리 결정 발표(한국 시간 새벽 3시)'), march.join(' / '));
  assert.ok(march.includes('미국 소매판매 발표(한국 시간 밤 9시 30분)'), march.join(' / '));
});

test('일본은행 금리 결정은 소식이 날짜를 말하지 않아도 일정 후보에 든다(2026-12-27, 공식 일정)', () => {
  const list = outlookCandidates('2027-01-18', { us: [], watches: [{ text: '일본은행 금리 결정', date: '2027-01-15', due: '2027-01-22' } as never], news: [] });
  const boj = list.filter((c) => /일본은행/.test(c.text));
  assert.equal(boj.length, 1);
  assert.equal(boj[0]!.date, '2027-01-22');
  assert.equal(boj[0]!.source, 'calendar');
  assert.ok(laterLines('2027-01-04').some((x) => /일본은행 금리 결정/.test(x)));
});
