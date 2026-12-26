-- 기존 회원에게 한 번 뜨는 '업데이트 소식' 팝업을 본 기록(2026-12-26 사용자 '그냥 담백하게 업데이트 소식만 추가해주자').
-- 회원·소식마다 한 줄: 다른 기기에서 다시 뜨지 않게 하고, 몇 명이 봤는지 센다. 개인 내용은 없다.
-- 읽고 쓰는 곳: lib/server/update-news.ts, app/api/update-news. 팝업은 components/app/UpdateNews.tsx

create table if not exists public.update_notices (
  user_id  uuid not null references public.profiles on delete cascade,
  notice   text not null,                       -- 어느 소식인지(lib/update-news.ts UPDATE_NEWS_ID)
  shown_at timestamptz not null default now(),
  platform text not null default 'web' check (platform in ('android', 'ios', 'web')),
  primary key (user_id, notice)
);
alter table public.update_notices enable row level security;
revoke all on table public.update_notices from anon, authenticated;
grant select, insert, update, delete on table public.update_notices to service_role;
