-- 오늘의 이슈 분석 이슈 카드(2026-12-04 사용자 '전체 다해' — AI 품질 점검 1번).
-- 회원마다 AI를 따로 불러 같은 사건을 다르게 썼다(운영 12-04 퇴근길: 비트코인 ETF 칸 이름 4가지, 큰 숫자 2가지, 뉴욕증시 큰 숫자가 나스닥·다우로 갈림).
-- 그날 그 소식(묶음)의 이슈 부분(유형·칸 이름·큰 숫자·판단·핵심 한 줄·근거·반대 신호·수치·결과에 따라·할 일)을 처음 만든 것으로 적어 두고
-- 같은 날 같은 소식을 받은 다음 회원부터는 그 카드를 쓴다. 회원마다 다른 부분(큰 제목·나에게 미치는 의미·사정 칸)은 그대로 회원마다 만든다.
-- 웹 서버(service role)만 읽고 쓴다. 7일 뒤 지운다(스케줄러 daily, pipeline/src/scheduler.ts).

create table if not exists public.issue_cards (
  date       date not null,
  cluster_id bigint not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (date, cluster_id)
);

alter table public.issue_cards enable row level security;
