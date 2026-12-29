import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ppDelta,
  retentionPoints,
  revisitSeries,
  type AdminFeatures,
  type Trial,
  avgLabel,
  bars,
  cancelReasonLabel,
  clipMax,
  costKinds,
  costKrw,
  dayKo,
  deltaLabel,
  durationLabel,
  featureRows,
  flowSteps,
  heardIn,
  leaveParts,
  stayWeeks,
  gapLabel,
  medianCancelMinutes,
  niceMax,
  periodLabels,
  platformSplit,
  ratio,
  storeLabel,
  toKrw,
  trialRow,
  trialTimeline,
  ttsOverUsd,
} from '../admin-stats';

test('모수가 0이면 비율은 null', () => {
  assert.equal(ratio(0, 0), null);
  assert.equal(ratio(1, 4), 0.25);
});

test('원화에 달러를 환율로 더한다', () => {
  assert.equal(toKrw({ krw: 3800, usd: 2.5 }), 7300);
  assert.equal(toKrw({ krw: 0, usd: 0 }), 0);
});

test('Google TTS는 무료 100만 자를 넘은 만큼만, 100만 자당 $30', () => {
  assert.equal(ttsOverUsd(30_525), 0);
  assert.equal(ttsOverUsd(1_500_000), 15);
  assert.equal(costKrw(1.677), 2348);
  assert.equal(costKrw(0, 2_000_000), 42000);
});

test('앞 기간과의 차이는 사람 수로', () => {
  assert.deepEqual(deltaLabel(17, 5), { text: '+12명', dir: 'up' });
  assert.deepEqual(deltaLabel(4, 5), { text: '−1명', dir: 'down' });
  assert.deepEqual(deltaLabel(3, 3), { text: '그대로', dir: 'same' });
  assert.deepEqual(deltaLabel(1234, 0), { text: '+1,234명', dir: 'up' });
});

test('날짜·기간 이름', () => {
  assert.equal(dayKo('2026-12-03'), '12월 3일');
  const today = '2026-12-03';
  assert.deepEqual(periodLabels({ from: today, to: today }, today), { cur: '오늘', prev: '전날', days: 1 });
  assert.deepEqual(periodLabels({ from: '2026-12-02', to: '2026-12-02' }, today), { cur: '어제', prev: '전날', days: 1 });
  assert.deepEqual(periodLabels({ from: '2026-11-27', to: today }, today), { cur: '최근 7일', prev: '앞 7일', days: 7 });
  assert.equal(periodLabels({ from: '2026-11-01', to: '2026-11-30' }, today).cur, '11월 1일 ~ 11월 30일');
  assert.equal(avgLabel(7.14), '7.1');
  assert.equal(avgLabel(7), '7');
  assert.equal(avgLabel(12.6), '13');
});

test('눈금 꼭대기는 보기 좋은 수로', () => {
  assert.equal(niceMax(0), 1);
  assert.equal(niceMax(5), 5);
  assert.equal(niceMax(7), 8);
  assert.equal(niceMax(10), 10);
  assert.equal(niceMax(55), 60);
  assert.equal(niceMax(497), 500);
  assert.equal(niceMax(1234), 1500);
});

test('튄 날은 빼고 눈금을 잡아 잘라 그린다', () => {
  // 실제 로그인 전 방문자(11-08 ~ 12-03): 11-13 240, 11-22 252, 11-26 268은 사람이 아닌 날
  const guests = [null, null, 21, 10, 24, 18, 45, 240, 6, 7, 2, 30, 5, 3, 1, 7, 252, 32, 8, 5, 268, 52, 8, 55, 44, 28, 23, 26];
  assert.deepEqual(clipMax(guests), { max: 60, clipped: true });
  assert.deepEqual(clipMax([1, 2, 3]), { max: 3, clipped: false });
  assert.deepEqual(clipMax([null, 0]), { max: 1, clipped: false });
  // 사람이 늘어 평소 값이 커지면 눈금도 커진다(고정 60이 아니라)
  assert.equal(clipMax([400, 420, 380, 2900, 410]).max, 500);
});

test('막대: 꼭대기를 넘으면 자르고, 고른 기간만 진하게, 세기 전은 null', () => {
  const b = bars(
    [
      { date: '2026-11-30', v: null },
      { date: '2026-12-01', v: 240 },
      { date: '2026-12-02', v: 30 },
    ],
    60,
    { from: '2026-12-02', to: '2026-12-02' },
  );
  assert.deepEqual(b[0], { date: '2026-11-30', value: null, h: null, over: false, on: false });
  assert.deepEqual(b[1], { date: '2026-12-01', value: 240, h: 1, over: true, on: false });
  assert.deepEqual(b[2], { date: '2026-12-02', value: 30, h: 0.5, over: false, on: true });
});

test('방문 → 듣기 단계: 막대는 앞 단계에서 남은 비율', () => {
  const s = flowSteps({ guests: 236, signups: 17 }, { n: 17, listened: 11 });
  assert.deepEqual(
    s.map((x) => [x.label, x.n, x.share === null ? null : Math.round(x.share * 100)]),
    [
      ['로그인 전 방문', 236, 100],
      ['가입', 17, 7],
      ['들은 사람', 11, 65],
    ],
  );
  assert.equal(s[1]!.note, '방문의 7%');
  assert.equal(s[2]!.note, '가입한 17명 중 65%');
  // 세기 전·가입자 없음·못 읽음
  const none = flowSteps({ guests: null, signups: 0 }, { n: 0, listened: 0 });
  assert.deepEqual(none.map((x) => x.share), [null, null, null]);
  assert.equal(none[2]!.note, '가입자 없음');
  assert.deepEqual(flowSteps({ guests: 10, signups: 1 }, null)[2], { label: '들은 사람', note: '못 읽음', n: null, share: null });
});

test('가입한 주별 들은 사람(회원 탭): 기록이 지워진 12월 2일 전 주는 모름', () => {
  // 11-23 주는 들은 기록이 14일 뒤 지워져 0명처럼 보인다. 0%로 그리면 안 된다
  const week = (w: string) => ({ week: w, n: 5, listened: 3 });
  const h = { n: 87, listened: 39, period: { n: 5, listened: 3 }, weeks: ['2026-12-28', '2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30', '2026-11-23', '2026-11-16'].map(week) };
  // 지워진 주만 null('기록 지워짐'). 가입자가 없어 줄이 없는 주는 0(그 칸은 '아직')
  assert.deepEqual([heardIn(h, '2026-12-21'), heardIn(h, '2026-11-30'), heardIn(h, '2026-11-23'), heardIn(h, '2027-01-04'), heardIn(null, '2026-12-21')], [3, 3, null, 0, null]);
});

test('매주 온 회원: 가장 많은 7일이 꼭대기, 둘을 더하면 전체', () => {
  const w = stayWeeks([{ to: '2026-12-07', old: 10, new: 25, core: 6 }, { to: '2026-12-28', old: 11, new: 0, core: 4 }], 140);
  assert.deepEqual(w.map((x) => [x.label, x.total, x.oldH, x.newH]), [['~12/7', 35, 40, 100], ['~12/28', 11, 44, 0]]);
  // 아무도 안 온 기간도 나누기 0이 되지 않는다
  assert.deepEqual(stayWeeks([{ to: '2026-12-28', old: 0, new: 0, core: 0 }], 140).map((x) => [x.oldH, x.newH]), [[0, 0]]);
});

test('언제 떠나나: 떠난 둘 중 많은 쪽에만 형광펜, 남은 사람이 많아도 거기엔 안 긋는다', () => {
  const l = { from: '2026-11-09', to: '2026-12-15', n: 61, day0: 27, week: 14, stay: 20, twoWeeks: 16 };
  assert.deepEqual(leaveParts(l).map((p) => [p.id, p.n, Math.round(p.share! * 100), p.most]), [['day0', 27, 44, true], ['week', 14, 23, false], ['stay', 20, 33, false]]);
  assert.deepEqual(leaveParts({ ...l, day0: 5, week: 10, stay: 46 }).map((p) => p.most), [false, true, false]);
  assert.ok(leaveParts({ ...l, day0: 0, week: 0, stay: 61 }).every((p) => !p.most));
});

test('체험 → 취소 예약까지 걸린 시간 문구', () => {
  assert.equal(gapLabel('2026-12-03T01:08:08Z', '2026-12-03T01:20:00Z'), '12분 만에');
  assert.equal(gapLabel('2026-12-01T03:59:52Z', '2026-12-02T03:13:12Z'), '23시간 만에');
  assert.equal(gapLabel('2026-11-19T10:14:08Z', '2026-11-26T10:14:15Z'), '7일 만에');
  assert.equal(gapLabel('2026-12-03T01:08:08Z', '2026-12-03T01:08:30Z'), '1분 안에');
  assert.equal(durationLabel(null), '—');
  assert.equal(durationLabel(30), '30분');
  assert.equal(durationLabel(1393), '23시간');
  assert.equal(durationLabel(2880), '2일');
});

test('취소 이유·스토어 이름', () => {
  assert.equal(cancelReasonLabel('UNSUBSCRIBE'), '직접 취소');
  assert.equal(cancelReasonLabel('PRICE_INCREASE'), '가격 인상에 동의 안 함');
  assert.equal(cancelReasonLabel('BILLING_ERROR'), '결제 실패');
  assert.equal(cancelReasonLabel('CUSTOMER_SUPPORT'), '고객센터');
  assert.equal(cancelReasonLabel('DEVELOPER_INITIATED'), '운영자 처리');
  assert.equal(cancelReasonLabel('UNKNOWN'), '이유 모름');
  assert.equal(cancelReasonLabel(null), '이유 모름');
  assert.equal(cancelReasonLabel('NEW_REASON'), 'NEW_REASON');
  assert.equal(storeLabel('app_store'), 'App Store');
  assert.equal(storeLabel('play_store'), 'Google Play');
  assert.equal(storeLabel('play'), 'Google Play');
  assert.equal(storeLabel('stripe'), 'stripe');
});

const trial = (t: Partial<Trial>): Trial => ({
  start: '2026-12-03T01:08:08Z',
  store: 'play_store',
  cancelAt: null,
  cancelReason: null,
  uncanceled: false,
  endsAt: '2026-12-10T01:08:00Z',
  expiredAt: null,
  converted: false,
  ...t,
});
const NOW = '2026-12-03T06:00:00Z';

test('체험 한 줄: 취소 예약·끝남·되돌림·체험 중·유료', () => {
  assert.deepEqual(trialRow(trial({ cancelAt: '2026-12-03T01:20:00Z', cancelReason: 'UNSUBSCRIBE' }), NOW), {
    day: '12월 3일',
    store: 'Google Play',
    gap: '12분 만에',
    what: '취소 예약',
    after: '직접 취소, 12월 10일까지 체험',
    bad: true,
  });
  const ended = trialRow(
    trial({ start: '2026-11-19T10:14:08Z', store: 'app_store', cancelAt: '2026-11-26T10:14:15Z', cancelReason: 'PRICE_INCREASE', endsAt: '2026-11-26T10:14:04Z', expiredAt: '2026-11-26T10:14:15Z' }),
    NOW,
  );
  assert.deepEqual([ended.day, ended.store, ended.gap, ended.what, ended.after], ['11월 19일', 'App Store', '7일 만에', '끝남', '가격 인상에 동의 안 함, 결제 안 됨']);
  assert.equal(trialRow(trial({ cancelAt: '2026-12-03T01:20:00Z', uncanceled: true }), NOW).what, '취소했다가 되돌림');
  assert.deepEqual(trialRow(trial({}), NOW), { day: '12월 3일', store: 'Google Play', gap: null, what: '체험 중', after: '12월 10일에 결제 예정', bad: false });
  assert.equal(trialRow(trial({ converted: true, endsAt: '2026-11-01T00:00:00Z' }), NOW).what, '유료 결제로 이어짐');
  // 끝날이 지났는데 EXPIRATION을 아직 못 받았어도 끝남
  assert.equal(trialRow(trial({ endsAt: '2026-12-02T00:00:00Z' }), NOW).what, '끝남');
});

test('취소 예약까지 걸린 시간의 가운데 값', () => {
  const ts = [
    trial({ cancelAt: '2026-12-03T01:20:00Z' }),
    trial({ start: '2026-12-01T03:59:52Z', cancelAt: '2026-12-02T03:13:12Z' }),
    trial({ start: '2026-11-19T10:14:08Z', cancelAt: '2026-11-26T10:14:15Z' }),
    trial({ cancelAt: null }),
  ];
  assert.equal(Math.round(medianCancelMinutes(ts)!), 1393);
  assert.equal(medianCancelMinutes([trial({})]), null);
});

test('체험 타임라인: 축은 이틀 앞뒤, 눈금 7일, 위치는 0~100%', () => {
  const t = trialTimeline(
    [
      trial({ cancelAt: '2026-12-03T01:20:00Z', cancelReason: 'UNSUBSCRIBE' }),
      trial({ start: '2026-11-19T10:14:08Z', store: 'app_store', cancelAt: '2026-11-26T10:14:15Z', endsAt: '2026-11-26T10:14:04Z', expiredAt: '2026-11-26T10:14:15Z' }),
    ],
    NOW,
  );
  assert.deepEqual(
    t.ticks.map((x) => x.date),
    ['2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08'],
  );
  assert.equal(t.ticks[0]!.left, 0);
  assert.ok(t.today > 60 && t.today < 65);
  const [a, b] = t.rows;
  assert.ok(a!.cancel !== null && a!.cancel - a!.left < 0.1);
  assert.ok(b!.kept > 25 && b!.kept < 28);
  assert.ok(t.rows.every((r) => r.left >= 0 && r.left + r.width <= 100));
  assert.deepEqual(trialTimeline([], NOW), { ticks: [], today: 0, rows: [] });
});

test('기능 줄: 쓴 것은 많은 순, 0명은 따로, 셀 수 없는 것도 따로', () => {
  const f: AdminFeatures = {
    active: 23,
    features: [
      { key: 'read', users: 11, count: 19, extra: null, since: '2026-10-09' },
      { key: 'listen', users: 15, count: 158, extra: null, since: '2026-10-09' },
      { key: 'report', users: 8, count: 8, extra: 22, since: '2026-11-10' },
      { key: 'insight', users: 3, count: 4, extra: 227, since: '2026-11-11' },
      { key: 'bookmark', users: 1, count: 1, extra: null, since: null },
      { key: 'ask', users: 0, count: 0, extra: null, since: '2026-11-03' },
      { key: 'stamp_am', users: null, count: null, extra: null, since: '2026-12-02' },
    ],
    push: [],
    pushOther: null,
    pushOpensSince: null,
    devices: [],
  };
  const r = featureRows(f);
  assert.deepEqual(
    r.used.map((x) => [x.name, x.users, x.count]),
    [
      ['브리핑 듣기', 15, '158번'],
      ['글 읽기', 11, '19번'],
      ['이번 주 경제 일정 열기', 8, '22개 받음'],
      ['이슈 분석 자세히 보기', 3, '4번'],
      ['북마크', 1, '1개'],
    ],
  );
  assert.equal(r.used[0]!.note, '한 사람 평균 11번');
  assert.equal(r.used[3]!.note, '227개 만들어 4번 열림');
  assert.equal(r.used[0]!.since, '10월 9일');
  assert.equal(r.used[4]!.since, '—');
  assert.equal(Math.round(r.used[0]!.share! * 100), 65);
  assert.deepEqual(
    r.unused.map((x) => x.name),
    ['맹고 AI 질문'],
  );
  // 출퇴근 도장은 2026-12-25에 없앴다(DB가 아직 세도 줄로 보이지 않는다)
  assert.deepEqual(r.unknown, []);
});


test('플랫폼 나눔은 웹·iOS·Android 순서 고정', () => {
  assert.deepEqual(
    platformSplit({ web: 193, ios: 20, android: 23 }).map((p) => [p.label, p.n, Math.round((p.share ?? 0) * 100)]),
    [
      ['웹', 193, 82],
      ['iOS', 20, 8],
      ['Android', 23, 10],
    ],
  );
  assert.ok(platformSplit({ web: 0, ios: 0, android: 0 }).every((p) => p.share === null));
});

test('이번 달 항목별 비용: 큰 것부터, Google TTS는 무료 한도 안이면 0원', () => {
  const k = costKinds({ 'google:tts': 0.92, 'gemini:tts': 0.32, 'openai:insight': 0.29, 'gemini:embed': 0.04 }, 30_525);
  assert.deepEqual(
    k.map((x) => [x.name, x.krw]),
    [
      ['Gemini 음성', 448],
      ['OpenAI 이슈 분석', 406],
      ['Gemini 임베딩', 56],
      ['Google 음성(Chirp)', 0],
    ],
  );
  assert.equal(k[3]!.note, '기록상 1,288원, 무료 한도 안은 0원');
  assert.equal(costKinds({ 'new:kind': 0.01 }, 0)[0]!.name, 'new:kind');
});

test('재방문율·리텐션: %p 차이, 곡선 점, 날마다 비율(2026-12-08)', () => {
  assert.deepEqual(ppDelta(6 / 11, 0.5), { text: '+5%p', dir: 'up' });
  assert.deepEqual(ppDelta(0.5, 0.5), { text: '그대로', dir: 'same' });
  assert.equal(ppDelta(null, 0.5), null);
  const pts = retentionPoints({ from: '2026-10-19', n: 40, d1Base: 38, d1: 15, d7Base: 30, d7: 8, d30Base: 0, d30: 0 });
  assert.deepEqual(pts.map((p) => p.label), ['가입한 날', '다음 날', '7~13일 사이', '30~36일 사이']);
  assert.deepEqual(pts.map((p) => (p.share === null ? null : Math.round(p.share * 100))), [100, 39, 27, null]);
  assert.equal(retentionPoints({ from: '2026-10-19', n: 0, d1Base: 0, d1: 0, d7Base: 0, d7: 0, d30Base: 0, d30: 0 })[0]!.share, null);
  assert.deepEqual(revisitSeries([{ date: '2026-12-07', base: 11, back: 6 }, { date: '2026-12-08', base: 0, back: 0 }]), [
    { date: '2026-12-07', v: 55 },
    { date: '2026-12-08', v: null },
  ]);
});
