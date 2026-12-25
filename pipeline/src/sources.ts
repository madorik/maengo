// 수집 출처. collect 단계가 시작할 때 sources 테이블에 upsert 한다(url 기준, active·실패 횟수는 건드리지 않는다).
// 2026-10-09(개발)·10-10(주식, 코인·반도체·로봇)·10-11(뉴스 분야)에 모두 열어 보고 넣었다. 봇을 막는 곳(우아한형제들 403)은 넣지 않았다.
// 목록에서 빼도 DB sources 행은 남는다. 그만 받을 출처는 마이그레이션에서 active = false로 끈다(부동산: …_topics_v2.sql).
// weight: 출처 가중치(랭킹의 sourceWeight). 공식·큐레이션은 높게, 기사량이 많은 매체는 낮게. 요약 프롬프트는 1.0 이상을 '신뢰도 높음'으로 보여 준다(core/feed/quality.ts의 credibilityLabel).
// section: 뉴스 분야(core NEWS_SECTIONS의 id). 이 피드의 글이 여러 언론사가 같이 다룬 소식에 끼면 그 분야 헤드라인이 된다(tag.ts의 tagHeadlines).
//   DB에는 넣지 않고 코드에서 url로 찾는다.
// 2026-10-11: K-Pop·K-뷰티·K-푸드 출처는 뺐다(DB에서는 …_news_sections.sql이 끈다).
// 2026-11-29: 경제·부동산만 다루게 되어 스포츠·연예·생활/문화 출처 17곳을 뺐다(DB에서는 …20261129160000_sources_off_non_economy.sql이 끈다).
//   정치·사회·세계·IT 출처는 남긴다: 지난 7일 보낸 경제 소식의 11%(국제유가·중국 증시·신용등급·관세·예산안)가 그 출처에서만 왔다
// 2026-12-04: 개발·AI·클라우드·보안·로봇·전기차 블로그와 해외 테크 매체 80곳을 뺐다(사용자 '개발 블로그 등 다 해', DB에서는 …20261204190000_sources_off_tech.sql이 끈다).
//   11-30~12-04 그 출처 글이 든 소식을 한 번도 보내지 않았다(그 관심사를 고른 회원이 없다). 긱뉴스·Hacker News·OpenAI·EE Times(반도체 기술지)도 같이 뺐다.
//   남은 것: 뉴스 분야(section) 출처, 주식·코인 출처, 디일렉(IT 분야·반도체)
// 2026-12-24: 부동산 출처 4곳을 뺐다(사용자 '부동산 빼줘', DB에서는 …20261224120000_common_briefing.sql이 끈다)

export interface SourceSeed {
  kind: 'rss' | 'youtube' | 'hn';
  url: string;
  name: string;
  weight: number;
  lang: 'ko' | 'en';
  section?: NewsSectionId;
  /**
   * 이 출처가 다루는 관심사(core 토픽 id). 그 분야를 누가 골랐으면 글을 낱말 거름 없이 모두 임베딩한다(lib/source-topic.ts).
   * 한 분야만 다루는 곳(공식 블로그·기술 블로그·보안 매체)에만 단다. AI·과학처럼 여러 분야를 다루는 매체는 비워 둔다
   */
  topic?: 'ai' | 'dev' | 'dev-release' | 'cloud' | 'security' | 'stock' | 'coin' | 'semiconductor' | 'robot' | 'ev-battery';
}

export type NewsSectionId = 'politics' | 'economy' | 'society' | 'life-culture' | 'it-science' | 'world' | 'sports' | 'entertainment' | 'real-estate';

export const SOURCES: SourceSeed[] = [
  // 국내 IT 매체(IT/과학 분야로 센다)
  { kind: 'rss', url: 'https://byline.network/feed/', name: '바이라인네트워크', weight: 0.9, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://www.aitimes.com/rss/allArticle.xml', name: 'AI타임스', weight: 0.8, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://feeds.feedburner.com/zdkorea', name: 'ZDNet Korea', weight: 0.8, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://www.bloter.net/rss/allArticle.xml', name: '블로터', weight: 0.8, lang: 'ko', section: 'it-science' },
  // 주식·금리(2026-10-10 추가)
  { kind: 'rss', url: 'https://www.hankyung.com/feed/finance', name: '한국경제 증권', weight: 1.0, lang: 'ko', topic: 'stock' },
  { kind: 'rss', url: 'https://www.mk.co.kr/rss/50200011/', name: '매일경제 증권', weight: 0.9, lang: 'ko', topic: 'stock' },
  { kind: 'rss', url: 'https://www.yna.co.kr/rss/market.xml', name: '연합뉴스 마켓', weight: 1.0, lang: 'ko', topic: 'stock' },
  { kind: 'rss', url: 'https://www.yna.co.kr/rss/economy.xml', name: '연합뉴스 경제', weight: 0.9, lang: 'ko', section: 'economy' },
  { kind: 'rss', url: 'https://kr.investing.com/rss/news.rss', name: '인베스팅닷컴', weight: 0.8, lang: 'ko', topic: 'stock' },
  // 2026-12-25 추가: 한국경제 피드 7곳이 12-11부터 운영 수집에서만 HTTP 403이다(같은 코드·같은 UA로 다른 곳에선 받힌다 → 운영 주소를 막은 것이라 우회하지 않고 둔다, 풀리면 다시 받는다).
  //   국내 증시 출처가 연합뉴스 마켓·매일경제 증권·인베스팅닷컴만 남아 같은 소식을 다룬 매체 수(묶음 크기)가 줄었다. 아침 국장 브리핑에 쓰려고 증권면 두 곳을 더했다.
  //   두 사이트는 부동산 피드를 12-24까지 운영에서 받던 곳이다. 아시아경제 증권은 robots.txt가 모든 봇을 막아 넣지 않았다
  { kind: 'rss', url: 'https://www.sedaily.com/rss/market', name: '서울경제 증권', weight: 0.9, lang: 'ko', topic: 'stock' },
  { kind: 'rss', url: 'https://www.fnnews.com/rss/r20/fn_realnews_stock.xml', name: '파이낸셜뉴스 증권', weight: 0.8, lang: 'ko', topic: 'stock' },
  { kind: 'rss', url: 'https://www.cnbc.com/id/15839069/device/rss/rss.html', name: 'CNBC', weight: 1.0, lang: 'en', topic: 'stock' },
  // 코인(2026-10-10 추가)
  { kind: 'rss', url: 'https://www.blockmedia.co.kr/feed', name: '블록미디어', weight: 1.0, lang: 'ko', topic: 'coin' },
  { kind: 'rss', url: 'https://www.tokenpost.kr/rss', name: '토큰포스트', weight: 0.8, lang: 'ko', topic: 'coin' },
  { kind: 'rss', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', name: 'CoinDesk', weight: 1.0, lang: 'en', topic: 'coin' },
  { kind: 'rss', url: 'https://cointelegraph.com/rss', name: 'Cointelegraph', weight: 0.8, lang: 'en', topic: 'coin' },
  // 반도체(2026-10-10 추가)
  { kind: 'rss', url: 'https://www.thelec.kr/rss/allArticle.xml', name: '디일렉', weight: 1.0, lang: 'ko', section: 'it-science', topic: 'semiconductor' },
  // 뉴스 분야 헤드라인(2026-10-11). 네이버 뉴스처럼 여러 언론사가 같이 다룬 소식만 헤드라인으로 고른다(tag.ts의 tagHeadlines).
  // 네이버 뉴스는 robots.txt로 모든 봇을 막고 AI·RAG 수집을 금지해서, 언론사가 직접 내는 섹션 RSS를 받는다.
  // 2026-10-11에 모두 열어 보고 넣었다(JTBC RSS는 2024년에 멈춰 뺐다. 조선일보 경제·문화 RSS는 하루 1~2개라 뺐다).
  // 정치
  { kind: 'rss', url: 'https://www.yna.co.kr/rss/politics.xml', name: '연합뉴스 정치', weight: 1.0, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://rss.donga.com/politics.xml', name: '동아일보 정치', weight: 0.9, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://www.khan.co.kr/rss/rssdata/politic_news.xml', name: '경향신문 정치', weight: 0.9, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://www.chosun.com/arc/outboundfeeds/rss/category/politics/?outputType=xml', name: '조선일보 정치', weight: 0.9, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=01', name: 'SBS 정치', weight: 0.9, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://www.hankyung.com/feed/politics', name: '한국경제 정치', weight: 0.8, lang: 'ko', section: 'politics' },
  { kind: 'rss', url: 'https://www.newsis.com/RSS/politics.xml', name: '뉴시스 정치', weight: 0.8, lang: 'ko', section: 'politics' },
  // 경제(연합뉴스 경제는 위 주식·금리에 있다)
  { kind: 'rss', url: 'https://rss.donga.com/economy.xml', name: '동아일보 경제', weight: 0.9, lang: 'ko', section: 'economy' },
  { kind: 'rss', url: 'https://www.khan.co.kr/rss/rssdata/economy_news.xml', name: '경향신문 경제', weight: 0.9, lang: 'ko', section: 'economy' },
  { kind: 'rss', url: 'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=02', name: 'SBS 경제', weight: 0.9, lang: 'ko', section: 'economy' },
  { kind: 'rss', url: 'https://www.hankyung.com/feed/economy', name: '한국경제 경제', weight: 0.9, lang: 'ko', section: 'economy' },
  { kind: 'rss', url: 'https://www.newsis.com/RSS/economy.xml', name: '뉴시스 경제', weight: 0.8, lang: 'ko', section: 'economy' },
  // 사회
  { kind: 'rss', url: 'https://www.yna.co.kr/rss/society.xml', name: '연합뉴스 사회', weight: 1.0, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://rss.donga.com/national.xml', name: '동아일보 사회', weight: 0.9, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://www.khan.co.kr/rss/rssdata/society_news.xml', name: '경향신문 사회', weight: 0.9, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://www.chosun.com/arc/outboundfeeds/rss/category/national/?outputType=xml', name: '조선일보 사회', weight: 0.9, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=03', name: 'SBS 사회', weight: 0.9, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://www.hankyung.com/feed/society', name: '한국경제 사회', weight: 0.8, lang: 'ko', section: 'society' },
  { kind: 'rss', url: 'https://www.newsis.com/RSS/society.xml', name: '뉴시스 사회', weight: 0.8, lang: 'ko', section: 'society' },
  // 생활/문화(네이버 생활/문화처럼 건강도 여기에)
  // IT/과학(ZDNet Korea·블로터·바이라인네트워크·AI타임스·디일렉도 이 분야로 센다)
  { kind: 'rss', url: 'https://rss.donga.com/science.xml', name: '동아일보 IT/의학', weight: 0.9, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://www.khan.co.kr/rss/rssdata/science_news.xml', name: '경향신문 과학·환경', weight: 0.9, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://www.hankyung.com/feed/it', name: '한국경제 IT·과학', weight: 0.9, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://www.newsis.com/RSS/health.xml', name: '뉴시스 IT·바이오', weight: 0.8, lang: 'ko', section: 'it-science' },
  { kind: 'rss', url: 'https://rss.etnews.com/Section901.xml', name: '전자신문', weight: 0.9, lang: 'ko', section: 'it-science' },
  // 세계
  { kind: 'rss', url: 'https://www.yna.co.kr/rss/international.xml', name: '연합뉴스 세계', weight: 1.0, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://rss.donga.com/international.xml', name: '동아일보 국제', weight: 0.9, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://www.khan.co.kr/rss/rssdata/kh_world.xml', name: '경향신문 국제', weight: 0.9, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://www.chosun.com/arc/outboundfeeds/rss/category/international/?outputType=xml', name: '조선일보 국제', weight: 0.9, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=07', name: 'SBS 국제', weight: 0.9, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://www.hankyung.com/feed/international', name: '한국경제 국제', weight: 0.8, lang: 'ko', section: 'world' },
  { kind: 'rss', url: 'https://www.newsis.com/RSS/international.xml', name: '뉴시스 국제', weight: 0.8, lang: 'ko', section: 'world' },
  // 스포츠·엔터(2026-11-10 사용자: 분야 8개). 11-10에 열어 보고 하루 글이 넉넉하고 대표 이미지가 붙는 곳만 넣었다.
  // 경향신문(스포츠 하루 3건·연예 피드 멈춤)·한국경제(하루 3~8건, 이미지 없음)는 뺐다
  // 부동산 출처 4곳(한국경제·서울경제·파이낸셜뉴스·아시아경제 부동산, 2026-11-11)은 2026-12-24에 뺐다(사용자 '부동산 빼줘', DB에서는 …20261224120000_common_briefing.sql이 끈다)
  // 유튜브 채널 99곳은 2026-10-23에 뺐다(사용자 결정: 영상은 요약하지 않는다). 서버가 영상을 요약하지 않아 거의 배송되지 않으면서
  // 임베딩 상한의 19%를 차지했다. DB에서는 …_youtube_off.sql이 끈다.
];
