import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerVersion } from '../app-client';

// 설정 > 앱 정보 '최신으로 업데이트하기'(2026-12-03): 스토어 최신 버전이 지금 앱보다 새것인지
test('앱 버전 비교', () => {
  assert.equal(isNewerVersion('1.4.1', '1.4.0'), true);
  assert.equal(isNewerVersion('1.10.0', '1.9.9'), true);
  assert.equal(isNewerVersion('1.4.0', '1.4.0'), false);
  assert.equal(isNewerVersion('1.4', '1.4.0'), false);
  assert.equal(isNewerVersion('1.3.9', '1.4.0'), false);
  assert.equal(isNewerVersion(null, '1.4.0'), false);
  assert.equal(isNewerVersion('abc', '1.4.0'), false);
});
