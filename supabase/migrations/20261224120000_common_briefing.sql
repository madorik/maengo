-- 공통 브리핑과 부동산 빼기(2026-12-24 사용자 '전부 공통으로 바꾸고 부동산 빼줘', '지금은 비용 세이브가 우선이야', '나중에 사용자 늘면 다시 맞춤으로 할게').
-- 규칙은 packages/core/src/sections.ts COMMON_BRIEFING·FOCUS_SECTIONS. 코드(배송·이슈 분석·앵커)를 먼저 배포하고 이 파일을 넣어도, 이 파일을 먼저 넣어도 된다:
-- 표가 없으면 배송이 회원마다 고르는 예전 방식으로 간다(pipeline/src/lib/common-feed.ts).
--
-- 1) briefing_common: 그날 그 브리핑(출근길·퇴근길)의 공통 소식 목록. 배송이 브리핑마다 한 번 골라 적고, 회원마다 같은 목록을 feeds에 넣는다.
--    웹의 '오늘 맹고 받기'(처음 온 회원)와 배송이 못 만든 날의 오늘 피드도 이 목록을 옮겨 쓴다. 먼저 적은 것이 남는다(insert … on conflict do nothing 뒤 다시 읽는다).
--    웹 서버·스케줄러(service role)만 읽고 쓴다. 보관은 오늘의 흐름과 같이 14일(스케줄러 daily, pipeline/src/scheduler.ts).
-- 2) 부동산 분야 비중을 지운다(모든 회원 같은 목록이라 공통 목록에는 원래 안 쓰지만, 맞춤으로 되돌릴 때 부동산이 섞이지 않게). 다시 켜려면
--    20261129130000_focus_economy.sql 2)처럼 ('real-estate')를 넣는다.
-- 3) 부동산 출처 4곳을 끈다(수집·임베딩 비용). 코드 목록(pipeline/src/sources.ts)에서도 뺐다. 다시 켜려면 active = true.

begin;

create table if not exists public.briefing_common (
  date       date not null,                                  -- 브리핑 날짜(한국)
  slot       text not null check (slot in ('am', 'pm')),
  items      jsonb not null,                                 -- [{c: 묶음 id, t: 토픽 id}] 보여 줄 차례대로
  created_at timestamptz not null default now(),
  primary key (date, slot)
);

alter table public.briefing_common enable row level security;
revoke all on table public.briefing_common from anon, authenticated;
grant select, insert, update, delete on table public.briefing_common to service_role;

delete from public.user_topics where topic_id = 'real-estate';

update public.sources set active = false
where custom is not true and active and url in (
  'https://www.hankyung.com/feed/realestate',
  'https://www.sedaily.com/rss/realestate',
  'https://www.fnnews.com/rss/r20/fn_realnews_realestate.xml',
  'https://www.asiae.co.kr/rss/realestate.htm'
);

commit;
