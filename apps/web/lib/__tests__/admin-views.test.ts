// 관리자 탭 보기(components/admin/*View.tsx)를 계약 모양의 시험 데이터로 그려 본다(2026-12-03 개편).
// 런타임 오류와 빈 값(체험 없음·세기 전·지워진 기록) 처리를 본다. 숫자는 2026-12-03 운영 값(내부 계정 뺌)을 줄여 썼다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FeaturesView } from '../../components/admin/FeaturesView';
import { MembersView } from '../../components/admin/MembersView';
import { OverviewView } from '../../components/admin/OverviewView';
import { SalesView } from '../../components/admin/SalesView';
import type { AdminFeatures, AdminHeard, AdminMembers, AdminOverview, AdminRates, AdminSales, AdminStay, Period, Trial } from '../admin-stats';

const today = '2026-12-03';
const range = { from: '2026-11-27', to: today };
const trend = { from: '2026-11-04', to: today };
const NOW = '2026-12-03T06:00:00Z';
const days = (n: number, from = '2026-11-04') =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
const D30 = days(30);
const guests = [null, null, null, null, 21, 10, 24, 18, 45, 240, 6, 7, 2, 30, 5, 3, 1, 7, 252, 32, 8, 5, 268, 52, 8, 55, 44, 28, 23, 26];
const signups = [0, 0, 2, 1, 0, 1, 0, 1, 3, 1, 1, 0, 0, 1, 0, 2, 0, 1, 0, 1, 0, 0, 3, 0, 0, 5, 2, 5, 3, 2];
const active = [0, 0, 2, 3, 1, 2, 1, 5, 4, 3, 2, 0, 1, 1, 0, 4, 1, 3, 1, 1, 2, 0, 2, 3, 4, 7, 9, 10, 9, 8];

const period = (p: Partial<Period> = {}): Period => ({ guests: 0, members: 0, signups: 0, active: 0, dauAvg: 0, returning: 0, trials: 0, cancels: 0, krw: 0, usd: 0, costUsd: 0, ...p });
const trials: Trial[] = [
  { start: '2026-12-03T01:08:08Z', store: 'play_store', cancelAt: '2026-12-03T01:20:00Z', cancelReason: 'UNSUBSCRIBE', uncanceled: false, endsAt: '2026-12-10T01:08:00Z', expiredAt: null, converted: false },
  { start: '2026-12-01T03:59:52Z', store: 'app_store', cancelAt: '2026-12-02T03:13:12Z', cancelReason: 'UNSUBSCRIBE', uncanceled: false, endsAt: '2026-12-08T03:59:48Z', expiredAt: null, converted: false },
  { start: '2026-11-19T10:14:08Z', store: 'app_store', cancelAt: '2026-11-26T10:14:15Z', cancelReason: 'PRICE_INCREASE', uncanceled: false, endsAt: '2026-11-26T10:14:04Z', expiredAt: '2026-11-26T10:14:15Z', converted: false },
];

const overview: AdminOverview = {
  today,
  range: { from: range.from, to: range.to, prevFrom: '2026-11-20', prevTo: '2026-11-26' },
  cur: period({ guests: 236, members: 23, signups: 17, active: 23, dauAvg: 7.1, returning: 5, trials: 2, cancels: 2, costUsd: 1.677 }),
  prev: period({ guests: 573, members: 8, signups: 5, active: 8, dauAvg: 1.6, returning: 4, costUsd: 1.69 }),
  now: { paying: 0, trialing: 2, cancelPending: 2 },
  flow: { guests: 236, signups: 17 },
  trials,
  daily: D30.map((date, i) => ({ date, guests: guests[i]!, signups: signups[i]!, active: active[i]! })),
};

const heard: AdminHeard = {
  n: 87,
  listened: 39,
  period: { n: 17, listened: 11 },
  weeks: [
    { week: '2026-11-30', n: 12, listened: 8 },
    { week: '2026-11-23', n: 9, listened: 0 },
  ],
};

const stay: AdminStay = {
  first: { from: '2026-12-02', to: '2026-12-15', heard: { n: 17, back: 7 }, quiet: { n: 17, back: 1 } },
  weeks: [
    { to: '2026-11-23', old: 4, new: 5, core: 1 },
    { to: '2026-11-30', old: 4, new: 9, core: 3 },
    { to: '2026-12-07', old: 10, new: 25, core: 6 },
    { to: '2026-12-14', old: 16, new: 11, core: 9 },
    { to: '2026-12-21', old: 14, new: 9, core: 7 },
    { to: '2026-12-28', old: 11, new: 4, core: 4 },
  ],
  leave: { from: '2026-11-09', to: '2026-12-15', n: 61, day0: 27, week: 14, stay: 20, twoWeeks: 16 },
};

const rates: AdminRates = {
  revisit: { to: '2026-12-02', cur: { base: 8, back: 5 }, prev: { base: 4, back: 2 }, daily: D30.map((date, i) => ({ date, base: active[i]!, back: Math.floor(active[i]! / 2) })) },
  retention: { from: '2026-10-13', n: 40, d1Base: 38, d1: 15, d7Base: 30, d7: 8, d30Base: 12, d30: 2 },
  conversion: { members: 45, payers: 2, trials: 4, trialsEnded: 1, trialPaid: 0, payersNoTrial: 2 },
};

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

test('한눈에: 전체 가입자 중 들은 사람, 기간 숫자, 단계, 체험, 흐름', () => {
  const html = render(
    createElement(OverviewView, { data: overview, heard, stay, rates, range, today, trend, salesHref: '/admin?tab=sales', nowIso: NOW }),
  );
  for (const s of ['전체 가입자 중 들은 사람', '/ 87명', '45%', '가입한 17명 중 65%', '최근 7일 동안', '259명', '+12명', '7.1명', '방문의 7%', '12분 만에', '23시간 만에', '7일 만에', '가격 인상에 동의 안 함, 결제 안 됨', '튄 날', '11월 8일부터 셉니다', '매출 탭에서 보기', '2,348원']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
  // 다음 날 다시 들은 비율은 뺐다(2026-12-29 '의미 없어보인다')
  assert.ok(!html.includes('다음 날 다시 들은'));
  // 첫날 들은 사람이 더 남나·매주 온 회원·언제 떠나나(2026-12-29 '1안으로해.'). 가입한 주별은 회원 탭에만
  for (const s of ['첫날 들은 사람이 더 남나', '17명 중 7명', '41%', '17명 중 1명', '>6%<', '첫날 비교는 12월 2일부터 12월 15일까지 가입한 34명. 원래 관심이 커서 들은 것일 수도 있어요', '매주 온 회원', '−8명', '한 주 전 23명', '~11/23', '~12/28', '온 단골', '가입하고 언제 떠나나', '11월 9일부터 12월 15일까지 가입한 61명', '44%', '23%', '33%', '그중 2주 넘게 16명']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
  assert.ok(!html.includes('가입한 주별'));
  // 튄 날 값은 막대 위에 적는다
  assert.ok(html.includes('>268<'));
  // 재방문율·리텐션·결제 전환율(2026-12-08): 앞 7일 8명 중 5명(63%, 앞 기간 50%에서 +13%p), 곡선 넷, 가입 45명 중 2명(4%)
  for (const s of ['재방문율·리텐션·결제 전환율', '앞 7일에 온 8명 중 5명이 다시 왔어요', '63%', '+13%p', '10월 13일 주부터 가입한 40명', '39%', '27%', '17%', '7~13일 사이', '30~36일 사이', '한 주 전에는 50%', '어제까지 7일 63%', '4%', '체험이 끝난 1명 중 0명, 체험 중 3명', '>2명<', '날마다 그날까지 7일']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
  assert.ok(html.includes('<polyline'), '점이 셋 이상이면 꺾은선');
  // 재방문율은 고른 기간을 따라가지 않는다(2026-12-29): '오늘'을 골라도 어제까지 7일이다. 하루로 세면 3명 중 1명처럼 한 명에 33%p씩 움직인다
  const oneDay = render(createElement(OverviewView, { data: overview, heard, rates, range: { from: today, to: today }, today, trend, salesHref: '#', nowIso: NOW }));
  for (const s of ['재방문율, 어제까지 7일', '앞 7일에 온 8명 중 5명이 다시 왔어요']) assert.ok(oneDay.includes(s), `없음: ${s}`);
  assert.ok(!oneDay.includes('전날에 온'));
  // 겹치던 칸은 뺐다
  assert.ok(!html.includes('두 주 연속 온 회원'));
});

test('한눈에: 비율을 못 읽었거나 셀 사람이 적으면', () => {
  const none = render(createElement(OverviewView, { data: overview, rates: null, range, today, trend, salesHref: '#', nowIso: NOW }));
  assert.ok(none.includes('admin_rates가 운영에 들어갔는지'));
  assert.ok(none.includes('admin_heard가 운영에 들어갔는지'), '들은 사람을 못 읽어도 나머지는 그린다');
  assert.equal(none.split('admin_stay가 운영에 들어갔는지').length - 1, 3, '남는 사람 숫자를 못 읽으면 세 자리 모두 안내한다');
  const thin: AdminRates = {
    revisit: { to: '2026-12-02', cur: { base: 0, back: 0 }, prev: { base: 0, back: 0 }, daily: [] },
    retention: { from: '2026-10-13', n: 3, d1Base: 2, d1: 1, d7Base: 0, d7: 0, d30Base: 0, d30: 0 },
    conversion: { members: 3, payers: 0, trials: 0, trialsEnded: 0, trialPaid: 0, payersNoTrial: 0 },
  };
  const html = render(createElement(OverviewView, { data: overview, rates: thin, range, today, trend, salesHref: '#', nowIso: NOW }));
  for (const s of ['앞 7일에 온 회원이 없어요', '아직 체험한 회원이 없어요', '아직']) assert.ok(html.includes(s), `없음: ${s}`);
  // 점이 둘(가입한 날·다음 날)이면 선을 긋지 않는다
  assert.ok(!html.includes('<polyline'));
});

test('한눈에: 빈 값(가입자·체험·방문 기록 없음)도 그린다', () => {
  const empty: AdminOverview = {
    ...overview,
    cur: period({ guests: null }),
    prev: period({ guests: null }),
    now: { paying: 0, trialing: 0, cancelPending: 0 },
    flow: { guests: null, signups: 0 },
    trials: [],
    daily: [],
  };
  const html = render(createElement(OverviewView, { data: empty, range: { from: today, to: today }, today, trend, heard: { n: 0, listened: 0, period: { n: 0, listened: 0 }, weeks: [] }, stay: { first: { ...stay.first, heard: { n: 0, back: 0 }, quiet: { n: 0, back: 0 } }, weeks: stay.weeks.map((w) => ({ ...w, old: 0, new: 0, core: 0 })), leave: { ...stay.leave, n: 0, day0: 0, week: 0, stay: 0, twoWeeks: 0 } }, salesHref: '#', nowIso: NOW }));
  assert.ok(!html.includes('NaN') && !html.includes('원래 관심이 커서'));
  for (const s of ['가입하고 2주가 지난 회원이 아직 없어요', '아직 가입자가 없어요', '아직 실제 체험이 없어요', '로그인 전 세기 전', '오늘']) assert.ok(html.includes(s), `없음: ${s}`);
});

const members: AdminMembers = {
  daily: D30.map((date, i) => ({ date, guests: guests[i]!, members: active[i]! })),
  guestPlatforms: { web: 193, ios: 20, android: 23 },
  memberPlatforms: { web: 0, ios: 9, android: 14 },
  signups: 17,
  prevSignups: 5,
  total: 45,
  pushOn: 19,
  providers: { google: 37, apple: 8, other: 0 },
  cohorts: [
    { week: '2026-11-30', n: 12, d1Base: 7, d1: 2, d1Listen: 0, d7Base: 0, d7: 0, d30Base: 0, d30: 0 },
    { week: '2026-11-23', n: 9, d1Base: 9, d1: 6, d1Listen: 5, d7Base: 1, d7: 0, d30Base: 0, d30: 0 },
    { week: '2026-11-09', n: 7, d1Base: 7, d1: 1, d1Listen: null, d7Base: 7, d7: 1, d30Base: 0, d30: 0 },
  ],
  states: { new: 17, continuing: 5, back: 1, resting: 13, gone: 9 },
  activeDays: [19, 11, 8, 1, 2, 3, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  abilities: [
    [30, 30, 30, 30, 30, 30, 0, 0, 0],
    [30, 30, 30, 30, 30, 34, 3, 0, 1],
  ],
  abilityNone: 43,
};

test('회원: 방문자·가입·재방문(기록 지워짐·아직)·상태·온 날 수', () => {
  const html = render(createElement(MembersView, { data: members, heard, range, today, trend }));
  for (const s of ['로그인 전 방문자', '회원 방문자', '82%', '구글 37', '42%', '6 / 9', '8 / 12', '기록 지워짐', '아직', '회원 45명은 지금', '신규 회원', '계속 오는 회원', '돌아온 회원', '쉬는 회원', '이탈 회원', '19명은 14일 동안 한 번도 안 왔고', '5일 이상 온 사람은 4명']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
  assert.ok(html.includes('class="outcome-mark"'), '30% 넘은 칸은 형광펜');
});

test('회원: 빈 값', () => {
  const html = render(
    createElement(MembersView, {
      data: { ...members, daily: [], cohorts: [], abilities: [], abilityNone: 0, activeDays: Array(15).fill(0), guestPlatforms: { web: 0, ios: 0, android: 0 }, memberPlatforms: { web: 0, ios: 0, android: 0 } },
      range,
      today,
      trend,
    }),
  );
  assert.ok(html.includes('아직 가입한 회원이 없어요'));
  assert.ok(!html.includes('등급별 회원'), '등급 칸은 2026-12-25에 없앴다');
});

const features: AdminFeatures = {
  active: 23,
  features: [
    { key: 'listen', users: 15, count: 158, extra: null, since: '2026-10-09' },
    { key: 'read', users: 11, count: 19, extra: null, since: '2026-10-09' },
    { key: 'report', users: 8, count: 8, extra: 22, since: '2026-11-10' },
    { key: 'stamp_pm', users: 4, count: 4, extra: null, since: '2026-12-02' },
    { key: 'insight', users: 3, count: 4, extra: 227, since: '2026-11-11' },
    { key: 'stamp_am', users: 2, count: 2, extra: null, since: '2026-12-02' },
    { key: 'bookmark', users: 1, count: 1, extra: null, since: null },
    { key: 'ask', users: 0, count: 0, extra: null, since: '2026-11-03' },
    { key: 'quiz', users: 0, count: 0, extra: null, since: '2026-12-02' },
    { key: 'follow', users: 0, count: 0, extra: null, since: '2026-12-01' },
    { key: 'notif', users: 0, count: 0, extra: 34, since: '2026-12-02' },
  ],
  push: [
    { slot: 'am', sent: 86, opened: null, muted: 90, had: 25, failed: 6, noDevice: 3, prevSent: 14 },
    { slot: 'pm', sent: 105, opened: null, muted: 98, had: 0, failed: 0, noDevice: 7, prevSent: 15 },
  ],
  pushOther: null,
  pushOpensSince: null,
  devices: [
    { platform: 'ios', version: '1.3.2', n: 8 },
    { platform: 'android', version: '1.3.2', n: 7 },
    { platform: 'web', version: null, n: 1 },
  ],
};

test('기능: 쓴 기능·안 쓴 기능·알림·기기', () => {
  const html = render(createElement(FeaturesView, { data: features, range, today }));
  for (const s of ['활동한 회원 23명이 쓴 기능', '브리핑 듣기', '158번', '22개 받음', '227개 만들어 4번 열림', '아무도 안 쓴 기능', '맹고 AI 질문', '출근길 7:10', '퇴근길 17:10', '86번', '이번 개편 배포한 날부터 쌓여요', '알림 꺼짐 90번', 'iOS 1.3.2', '웹 알림', '16대']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
});

test('기능: 지워진 기록과 알림 눌러 들어옴 숫자', () => {
  const html = render(
    createElement(FeaturesView, {
      data: { ...features, features: [{ key: 'listen', users: null, count: null, extra: null, since: '2026-10-09' }], push: [{ ...features.push[0]!, opened: 12 }], pushOther: 3, pushOpensSince: '2026-12-04', devices: [] },
      range: { from: '2026-12-01', to: '2026-12-10' },
      today: '2026-12-10',
    }),
  );
  for (const s of ['셀 수 없는 기능: 브리핑 듣기', '12번', '12월 4일부터 셈', '다른 알림을 눌러 들어온 것은 3번', '알림을 켠 기기가 없어요']) assert.ok(html.includes(s), `없음: ${s}`);
});

const sales: AdminSales = {
  cur: { krw: 0, usd: 0, unpriced: 0, payers: 0, subscriptions: 0, refunds: 0, costUsd: 1.677 },
  prev: { krw: 0, usd: 0, costUsd: 1.69 },
  now: { paying: 0, trialing: 2, cancelPending: 2, mrr: { krw: 0, usd: 0 } },
  trials,
  cancelReasons: { UNSUBSCRIBE: 2 },
  boosters: { made: 7, shown: 3, paid: 0, byReason: { listen: 3, report: 4 } },
  cost: {
    daily: D30.map((date, i) => ({ date, usd: [0.05, 0.159, 0.226, 0.059, 0.159, 0.072, 0.108, 0.199, 0.247, 0.22, 0.16, 0.171, 0.163, 0.176, 0.119, 0.229, 0.222, 0.187, 0.183, 0.256, 0.198, 0.289, 0.355, 0.262, 0.198, 0.2, 0.163, 0.314, 0.265, 0.275][i]! })),
    monthByKind: { 'google:tts': 0.92, 'gemini:tts': 0.32, 'openai:insight': 0.29, 'gemini:summary': 0.18, 'gemini:embed': 0.04, 'openai:report': 0.01 },
    ttsMonthChars: 30_525,
  },
};

test('매출: 숫자·타임라인·빈 매출·핫부스터·비용', () => {
  const html = render(createElement(SalesView, { data: sales, range, today, trend, nowIso: NOW }));
  for (const s of ['유료 구독자(지금)', '체험이 취소 예약되기까지', '12분 만에', '직접 취소 2건', '가운데 값 23시간', '아직 실제 결제가 없어요', '핫부스터', '듣기 3명, 일정 4명', '2,348원', '12월 항목별', 'Gemini 음성', '기록상 1,288원', '3%']) {
    assert.ok(html.includes(s), `없음: ${s}`);
  }
});

test('매출: 결제가 있으면 줄로, 체험이 없으면 안내', () => {
  const html = render(
    createElement(SalesView, {
      data: { ...sales, cur: { ...sales.cur, krw: 4900, usd: 2.99, payers: 2, subscriptions: 2, refunds: 1 }, trials: [], cancelReasons: {}, boosters: { made: 0, shown: 0, paid: 0, byReason: {} }, cost: { daily: [], monthByKind: {}, ttsMonthChars: 0 } },
      range,
      today,
      trend,
      nowIso: NOW,
    }),
  );
  for (const s of ['9,086원', '결제한 사람 2명', '정산 예상', '최근 90일 안에 시작한 체험이 없어요', '취소 예약 없음', '이번 달 비용이 없어요']) assert.ok(html.includes(s), `없음: ${s}`);
});
