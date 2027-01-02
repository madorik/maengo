import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromeIntentHref, isInAppBrowser } from '../app-install';
import { alertDates, captionAt, captionsOf, commonAlert, joinHeadline } from '../join-alert';

const at = (s: string) => new Date(`${s}+09:00`);

test('알림이 나간 아침만 찾는다(토·일·공휴일 빼고)', () => {
  assert.deepEqual(alertDates(at('2026-12-29T09:00:00')).slice(0, 4), ['2026-12-29', '2026-12-28', '2026-12-24', '2026-12-23']);
  // 신정 연휴의 일요일: 마지막 알림은 12-31
  assert.equal(alertDates(at('2027-01-03T12:00:00'))[0], '2026-12-31');
});

test('모두가 받은 알림만 바깥에 보인다', () => {
  const same = { title: '나스닥 0.38% 하락, 반도체 규제 우려', body: '쿠바 공습 여파까지 투자심리 위축' };
  assert.deepEqual(commonAlert([same, same, same, { title: '내 종목 급등', body: '' }]), same);
  // 사람마다 다른 날·한두 명뿐인 날은 보이지 않는다
  assert.equal(commonAlert([same, { title: 'a', body: '' }, { title: 'b', body: '' }]), null);
  assert.equal(commonAlert([same, same]), null);
  assert.equal(commonAlert([]), null);
});

test('큰 글은 알림이 온 날과 다음 알림에 맞춘다', () => {
  assert.deepEqual(joinHeadline('2026-12-29', at('2026-12-29T20:00:00')), ['오늘 아침에 온 알림이에요', '내일도 알려 드릴까요?']);
  // 자정이 지나 아침 알림이 나가기 전
  assert.deepEqual(joinHeadline('2026-12-29', at('2026-12-30T01:00:00')), ['어제 아침에 온 알림이에요', '오늘도 알려 드릴까요?']);
  // 다음 날이 공휴일·주말이면 그다음 평일
  assert.deepEqual(joinHeadline('2026-12-31', at('2026-12-31T09:00:00')), ['오늘 아침에 온 알림이에요', '월요일에도 알려 드릴까요?']);
  assert.deepEqual(joinHeadline('2026-12-31', at('2027-01-03T09:00:00')), ['목요일 아침에 온 알림이에요', '내일도 알려 드릴까요?']);
  assert.equal(joinHeadline('2026-12-29', at('2027-02-01T09:00:00'))[0], '12월 29일 아침에 온 알림이에요');
});

test('자막은 문장마다, 긴 문장은 나누고 글은 빠뜨리지 않는다', () => {
  const script = [
    '12월 29일 화요일 출근길 경제 브리핑입니다. 뉴욕 나스닥지수는 대중 반도체 수출 규제 우려 속에 0.38% 하락 마감했습니다.',
    '한은은 물가상승률이 상당 기간 목표 수준을 웃돌고, 수출 호조와 내수 회복에 힘입어 성장세는 견조할 것으로 내다봤고, 수도권 주택시장과 가계부채도 함께 살피겠다고 밝혔습니다.',
  ];
  const caps = captionsOf(script);
  assert.equal(caps[0]!.text, '12월 29일 화요일 출근길 경제 브리핑입니다.');
  // 숫자와 그 뒤 말은 갈라지지 않는다
  assert.ok(caps.some((c) => /0\.38% 하락/.test(c.text)), caps.map((c) => c.text).join(' | '));
  assert.ok(caps.every((c) => c.text.length <= 40), caps.map((c) => c.text.length).join());
  assert.equal(caps.map((c) => c.text).join(' '), script.join(' '));
  assert.equal(captionAt(caps, 0, 0), 0);
  assert.equal(captionAt(caps, 0, 30_000), 0);
  assert.equal(captionAt(caps, 30_000, 30_000), caps.length - 1);
  // 뒤로 갈수록 뒤 자막
  const seen = Array.from({ length: 31 }, (_, s) => captionAt(caps, s * 1000, 30_000));
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
  assert.equal(new Set(seen).size, caps.length);
});

test('다른 앱 안에서 열린 브라우저를 가른다', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
  const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  assert.equal(isInAppBrowser(`${ios} NAVER(inapp; search; 2000; 12.14.40; 15PRO)`), true);
  assert.equal(isInAppBrowser(`${chrome} NAVER(inapp; blog; 100; 8.10.0)`), true);
  // 스레드 앱 안 브라우저(2027-01-02: 맹고 소식 계정의 링크가 여기서 열리는데 빠져 있었다)
  assert.equal(isInAppBrowser(`${ios} Barcelona 361.0.0.30.109 (iPhone15,2; iOS 18_1)`), true);
  assert.equal(isInAppBrowser(ios), false);
  assert.equal(isInAppBrowser(chrome), false);
  assert.equal(isInAppBrowser(null), false);
  // 주소 줄 뒤(#)가 없어야 intent 주소가 깨지지 않는다
  assert.equal(
    chromeIntentHref('https://watalabs.com/maengo/join?utm_source=naver_blog&go=google'),
    'intent://watalabs.com/maengo/join?utm_source=naver_blog&go=google#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwatalabs.com%2Fmaengo%2Fjoin%3Futm_source%3Dnaver_blog%26go%3Dgoogle;end',
  );
});
