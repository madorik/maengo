-- 내부 계정을 DB 한 곳에서 가른다(2026-12-03 사용자: 관리자 통계를 갈아엎으며 '내부 계정 기준을 DB 한 곳에').
-- 전엔 맹고 일일 분석(~/.claude/skills/maengo-daily/metrics.sql internal)만 내부 계정을 뺐고, 관리자 화면(admin_stats_*)은 테스트 결제만 뺐다.
-- 2026-12-03 운영 기준 회원 50명 중 5명이 내부인데 접속 기록의 절반(189줄 중 95줄), 맹고 AI 질문 18건 전부가 이 5명이라 관리자 숫자가 운영자 숫자였다.
--
-- 1. internal_accounts: 손으로 넣는 목록(운영자, 결제 시험에 쓴 계정 등). 메일 주소는 저장소에 남기지 않고 id의 md5 앞 6자리로 찾아 넣는다.
--    새 시험 계정이 보이면 여기에 한 줄 넣는다: insert into public.internal_accounts (user_id, note) select id, '…' from auth.users where left(md5(id::text), 6) = '……';
-- 2. internal_users 뷰(user_id, reason): metrics.sql internal과 같은 기준. 회사 메일(estsoft.com), 데모(example.com·이메일 로그인),
--    샌드박스 결제가 있는 계정(앱 심사·결제 시험), internal_accounts 목록. 한 사람이 여러 까닭에 걸리면 첫 까닭 하나만.
--    관리자 통계 함수(daily_stats 등)는 이 뷰로 내부 계정을 뺀다. 웹은 서버(service role)로만 읽는다.

create table if not exists public.internal_accounts (
  user_id     uuid primary key references auth.users on delete cascade,
  note        text,
  created_at  timestamptz not null default now()
);
alter table public.internal_accounts enable row level security;
revoke all on table public.internal_accounts from anon, authenticated;

-- 운영자(d1ae30, 관리자 메일), 결제 시험 계정(1c58ac, metrics.sql 수동 목록). 로컬·다른 DB에는 없으니 아무것도 안 넣는다
insert into public.internal_accounts (user_id, note)
select u.id, case left(md5(u.id::text), 6) when 'd1ae30' then '운영자' else '결제 시험(2026-11 metrics.sql 수동 목록)' end
  from auth.users u
 where left(md5(u.id::text), 6) in ('d1ae30', '1c58ac')
on conflict (user_id) do nothing;

-- auth.users를 읽어야 해서 뷰 주인(postgres) 권한으로 돈다. 그래서 anon·authenticated에서는 권한을 뺀다(아래)
create or replace view public.internal_users as
select u.id as user_id,
       case
         when exists (select 1 from public.internal_accounts a where a.user_id = u.id) then 'manual'
         when split_part(lower(u.email), '@', 2) = 'estsoft.com' then 'company'
         when split_part(lower(u.email), '@', 2) = 'example.com' or u.raw_app_meta_data->>'provider' = 'email' then 'demo'
         else 'sandbox'
       end as reason
  from auth.users u
 where exists (select 1 from public.internal_accounts a where a.user_id = u.id)
    or split_part(lower(u.email), '@', 2) in ('estsoft.com', 'example.com')
    or u.raw_app_meta_data->>'provider' = 'email'
    or exists (select 1 from public.purchases p where p.user_id = u.id and p.sandbox);

revoke all on table public.internal_users from public, anon, authenticated;
grant select on table public.internal_users to service_role;
grant select, insert, update, delete on table public.internal_accounts to service_role;
