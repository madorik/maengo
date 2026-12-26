-- 사회·정치 출처 14곳을 끈다(2026-12-26 사용자 '사회·정치 출처 끄고 푸시하고 마이그레이션도 해').
-- 1주 13,666건 중 45%인데 증시와 닿는 제목은 사회 1~3%·정치 1~6%라 수집·임베딩 비용만 들었다. 받은 기사는 그대로 두고(보관 14일) 새로 받지만 않는다.
-- 수집은 active를 건드리지 않아 예전 코드가 돌아도 다시 켜지지 않는다. 코드 목록(pipeline/src/sources.ts)에서도 뺐다. 다시 켜려면 active = true.
update public.sources set active = false
where custom is not true and active and url in (
  'https://www.yna.co.kr/rss/politics.xml',
  'https://rss.donga.com/politics.xml',
  'https://www.khan.co.kr/rss/rssdata/politic_news.xml',
  'https://www.chosun.com/arc/outboundfeeds/rss/category/politics/?outputType=xml',
  'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=01',
  'https://www.hankyung.com/feed/politics',
  'https://www.newsis.com/RSS/politics.xml',
  'https://www.yna.co.kr/rss/society.xml',
  'https://rss.donga.com/national.xml',
  'https://www.khan.co.kr/rss/rssdata/society_news.xml',
  'https://www.chosun.com/arc/outboundfeeds/rss/category/national/?outputType=xml',
  'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=03',
  'https://www.hankyung.com/feed/society',
  'https://www.newsis.com/RSS/society.xml'
);
