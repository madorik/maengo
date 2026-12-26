-- 증시 메뉴(2026-12-26 사용자 '1안으로 하자, 2번은 추천대로 해'): 하루 한 시장의 마감 값과 움직인 까닭 한 줄.
-- 출근길 브리핑 뒤엔 뉴욕·금리·유가, 퇴근길 브리핑 뒤엔 국내 지수·환율을 적는다(apps/web/lib/server/market-notes.ts). 소식 보관과 같이 14일만 둔다(적을 때 지운다).
create table if not exists public.market_notes (
  day        date not null,
  key        text not null,
  value      numeric not null,
  pct        numeric not null default 0,
  change     numeric,
  why        text not null default '',
  tag        text not null default '',
  sources    jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (day, key)
);
alter table public.market_notes enable row level security;
revoke all on table public.market_notes from anon, authenticated;
grant select, insert, update, delete on table public.market_notes to service_role;
