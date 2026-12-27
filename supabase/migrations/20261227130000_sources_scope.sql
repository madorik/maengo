-- 과학·건강 출처 4곳을 끈다(2026-12-27 사용자 '경제, 주식, 비트코인 외에는 기사 수집 안해야지').
-- 최근 40시간 받은 글 35개 가운데 경제·증시·코인 이야기가 하나도 없었다. 남은 출처는 제목으로 거른다(packages/core/src/feed/scope.ts).
-- 받은 기사는 그대로 둔다(보관 14일). 다시 켜려면 active = true.
update public.sources set active = false
where custom is not true and active and url in (
  'https://byline.network/feed/',
  'https://rss.donga.com/science.xml',
  'https://www.khan.co.kr/rss/rssdata/science_news.xml',
  'https://www.newsis.com/RSS/health.xml'
);
