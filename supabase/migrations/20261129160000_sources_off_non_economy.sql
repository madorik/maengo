-- 경제·부동산만 다루게 되어(2026-11-29 사용자 '사람 관심사에 있어도 경제 관련된 게 아니면 데이터 수집 안 하는지 확인해')
-- 경제 기사가 없는 스포츠·연예·생활/문화 출처 17곳을 끈다: 연합뉴스 문화(life-culture), 연합뉴스 건강(life-culture), 동아일보 문화(life-culture), 경향신문 문화(life-culture), SBS 문화/라이프(life-culture), 한국경제 생활(life-culture), 뉴시스 문화(life-culture), 연합뉴스 스포츠(sports), 동아일보 스포츠(sports), SBS 스포츠(sports), 조선일보 스포츠(sports), 뉴시스 스포츠(sports), 연합뉴스 연예(entertainment), 동아일보 연예(entertainment), SBS 연예(entertainment), 조선일보 연예(entertainment), 뉴시스 연예(entertainment).
-- 정치·사회·세계·IT/과학 출처는 끄지 않는다. 지난 7일 실제로 보낸 경제 관심사 소식 155개 중 17개(국제유가·중국 증시·S&P 신용등급·USTR 관세·예산안 등)가
-- 그 출처에서만 왔고, 231개는 그 출처가 같이 다뤄 '여러 언론사가 다룬 소식' 판정에 들어간다.
-- 코드 목록(pipeline/src/sources.ts)에서도 뺐다. 다시 켜려면 active = true.
update public.sources set active = false
where not custom and url in (
  'https://www.yna.co.kr/rss/culture.xml',
  'https://www.yna.co.kr/rss/health.xml',
  'https://rss.donga.com/culture.xml',
  'https://www.khan.co.kr/rss/rssdata/culture_news.xml',
  'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=08',
  'https://www.hankyung.com/feed/life',
  'https://www.newsis.com/RSS/culture.xml',
  'https://www.yna.co.kr/rss/sports.xml',
  'https://rss.donga.com/sports.xml',
  'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=09',
  'https://www.chosun.com/arc/outboundfeeds/rss/category/sports/?outputType=xml',
  'https://www.newsis.com/RSS/sports.xml',
  'https://www.yna.co.kr/rss/entertainment.xml',
  'https://rss.donga.com/entertainment.xml',
  'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=14',
  'https://www.chosun.com/arc/outboundfeeds/rss/category/entertainments/?outputType=xml',
  'https://www.newsis.com/RSS/entertain.xml'
);
