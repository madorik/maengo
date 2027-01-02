import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appLinkPath, authReturnPath } from '../app-client';

test('위젯 딥링크 → 앱 안 경로', () => {
  assert.equal(appLinkPath('kr.maengo.app://open/article/123?from=widget'), '/article/123?from=widget');
  assert.equal(appLinkPath('kr.maengo.app://open/article/in5MELeGyAf_hiJzRitkEw'), '/article/in5MELeGyAf_hiJzRitkEw');
  assert.equal(appLinkPath('kr.maengo.app://open/today'), '/today');
  assert.equal(appLinkPath('kr.maengo.app://open/report'), '/report');
  assert.equal(appLinkPath('kr.maengo.app://open/library?from=widget'), '/library?from=widget');
});

test('열면 안 되는 주소는 null', () => {
  assert.equal(appLinkPath('kr.maengo.app://auth/callback?code=x'), null);
  assert.equal(appLinkPath('kr.maengo.app://open/settings'), null);
  assert.equal(appLinkPath('kr.maengo.app://open/article/12x'), null);
  assert.equal(appLinkPath('https://evil.example/open/today'), null);
  assert.equal(appLinkPath('kr.maengo.app://open//evil.example'), null);
  assert.equal(appLinkPath('kr.maengo.app://open/today?from=<script>'), '/today');
  assert.equal(appLinkPath('not a url'), null);
});

// 2026-12-01 휴대폰 웹의 '앱에서 열기'(lib/app-install.ts): 안드로이드 intent 주소, 앱에서 열 화면, 휴대폰 웹 가르기
test('앱에서 열기: intent 주소·열 화면·휴대폰 웹', async () => {
  const { androidIntentHref, appScreenOf, isMobileWebUa } = await import('../app-install');
  assert.equal(
    androidIntentHref('/today', 'https://watalabs.com/maengo/go/app?from=web_login'),
    'intent://open/today#Intent;scheme=kr.maengo.app;package=kr.maengo.app;S.browser_fallback_url=https%3A%2F%2Fwatalabs.com%2Fmaengo%2Fgo%2Fapp%3Ffrom%3Dweb_login;end',
  );
  assert.equal(appScreenOf('/today'), '/today');
  assert.equal(appScreenOf('/report'), '/report');
  assert.equal(appScreenOf('/article/in5MELeGyAf_hiJzRitkEw'), '/article/in5MELeGyAf_hiJzRitkEw');
  // 앱 딥링크로 못 여는 화면은 오늘로
  assert.equal(appScreenOf('/settings'), '/today');
  assert.equal(appScreenOf('/onboarding'), '/today');
  // 핫부스터 시트가 휴대폰 웹에서 앱의 결제 페이지를 연다(2026-12-01)
  assert.equal(appScreenOf('/premium'), '/premium');
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const pc = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  assert.equal(isMobileWebUa(iphone), true);
  assert.equal(isMobileWebUa(android), true);
  assert.equal(isMobileWebUa(pc), false);
  assert.equal(isMobileWebUa(null), false);
});

test('로그인 중 앱이 꺼졌다 켜져도 실행 주소로 로그인을 마친다(2027-01-02)', () => {
  assert.equal(authReturnPath('kr.maengo.app://auth/callback?code=a%2Fb'), '/auth/callback?code=a%2Fb');
  assert.equal(authReturnPath('kr.maengo.app://auth/callback?gcode=x&code=y'), '/auth/callback?gcode=x');
  assert.equal(authReturnPath('kr.maengo.app://auth/callback?error=denied'), null);
  assert.equal(authReturnPath('kr.maengo.app://open/today'), null);
  assert.equal(authReturnPath('https://evil.example/auth/callback?code=x'), null);
});
