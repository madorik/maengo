import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelSourceOf, cleanName, installOrigin, joinPathOf } from '../channels';

test('출처 값 다듬기: 영문·숫자·_·-만, 소문자, 40자', () => {
  assert.equal(cleanName('GeekNews'), 'geeknews');
  assert.equal(cleanName('naver_blog'), 'naver_blog');
  assert.equal(cleanName('a b<script>'), 'abscript');
  assert.equal(cleanName('x'.repeat(50))?.length, 40);
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('한글'), null);
  assert.equal(cleanName(undefined), null);
});

test('채널 이름 → utm_source 값', () => {
  assert.equal(channelSourceOf('disquiet'), 'disquiet');
  assert.equal(channelSourceOf('blog'), 'naver_blog');
  assert.equal(channelSourceOf('Shorts'), 'youtube_shorts');
  assert.equal(channelSourceOf('banner_landing'), null);
  assert.equal(channelSourceOf('toString'), null);
  assert.equal(channelSourceOf(null), null);
});

test('앱 받기를 누른 출처와 자리', () => {
  // 커뮤니티 글에 바로 건 앱 받기: 쿠키보다 링크의 채널
  assert.deepEqual(installOrigin('disquiet', 'geeknews'), { source: 'disquiet', spot: 'post' });
  // 우리 화면의 자리: 출처는 쿠키(채널 링크·UTM 주소로 들어올 때 남김)
  assert.deepEqual(installOrigin('banner_landing', 'geeknews'), { source: 'geeknews', spot: 'banner_landing' });
  assert.deepEqual(installOrigin('landing_ios', null), { source: 'none', spot: 'landing_ios' });
  assert.deepEqual(installOrigin(null, undefined), { source: 'none', spot: 'direct' });
});

test('블로그 글의 앱 받기는 가입 페이지로, 다른 자리는 그대로', () => {
  assert.equal(joinPathOf('blog_weekly'), '/join?utm_source=naver_blog&utm_medium=blog&utm_campaign=blog_weekly');
  assert.equal(joinPathOf('blog'), '/join?utm_source=naver_blog&utm_medium=blog&utm_campaign=blog');
  for (const from of ['landing_ios', 'get_android', 'disquiet', 'qr_get', 'join', 'blogger', '', null, undefined]) assert.equal(joinPathOf(from), null);
});
