import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBrowserChallenge, PLAIN_BOT_UA, USER_AGENT } from '../http';

const err = (status: number, headers: Record<string, string> = {}) => Object.assign(new Error(`HTTP ${status}`), { status, headers });

test('브라우저 확인: Vercel 보안 검문이 challenge라고 한 429만', () => {
  assert.ok(isBrowserChallenge(err(429, { 'x-vercel-mitigated': 'challenge' })));
  // 요청이 잦아 막은 것·봇을 막은 것·그냥 429는 봇 이름을 바꿔 다시 하지 않는다
  assert.ok(!isBrowserChallenge(err(429, { 'x-vercel-mitigated': 'deny' })));
  assert.ok(!isBrowserChallenge(err(429)));
  assert.ok(!isBrowserChallenge(err(403, { 'x-vercel-mitigated': 'challenge' })));
  assert.ok(!isBrowserChallenge(new Error('timeout')));
  assert.ok(!isBrowserChallenge(null));
});

test('봇 이름만 쓴 UA는 브라우저인 척하지 않는다', () => {
  assert.ok(USER_AGENT.startsWith('Mozilla/5.0'));
  assert.ok(!PLAIN_BOT_UA.includes('Mozilla'));
  assert.ok(PLAIN_BOT_UA.startsWith('MaengoBot/'));
});
