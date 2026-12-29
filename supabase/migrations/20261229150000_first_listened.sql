-- 전체 가입자 중 들은 사람(2026-12-29 사용자 '가입 다음날 다시들은 사람 통계는 의미 없어보인다. 그냥 전체 가입자중에 들은 사람 수를 보여주는게 낫지 않나?').
-- 가입이 하루 한두 명이라 '다음 날 다시 들은 비율'은 한 사람에 0%와 100%를 오갔고, 그 숫자로 보던 4주 관찰도 12-24에 끝났다.
-- 들은 기록은 14일 뒤 지워져(reads·anchor_listens) 전체 가입자 기준으로는 셀 수 없었다. 그래서 처음 들은 때를 회원 줄에 남긴다.
--
-- profiles.first_listened_at: 소식이든 앵커 브리핑이든 처음 들은 때. 들음이 남을 때 트리거가 한 번만 채운다(지우지 않는다).
--   지난 것은 남아 있는 기록으로 채운다: reads·anchor_listens(14일) + ability_log 'listen'(2026-12-02 ~ 12-25).
--   그래서 12-02 전에만 듣고 떠난 회원은 비어 있다(실제보다 적게 센다). usage_log voice는 미리 만든 음성이 섞여 쓰지 않는다.
-- admin_heard(p_from, p_to): 관리자 한눈에·회원 탭이 부른다. 내부 계정(internal_users)은 뺀다.

alter table public.profiles add column if not exists first_listened_at timestamptz;

create or replace function public.note_first_listen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  heard timestamptz := case when tg_table_name = 'reads' then (to_jsonb(new)->>'listened_at')::timestamptz else (to_jsonb(new)->>'heard_at')::timestamptz end;
begin
  if heard is not null then
    update public.profiles set first_listened_at = heard where id = new.user_id and first_listened_at is null;
  end if;
  return null;
end;
$$;
revoke all on function public.note_first_listen() from public, anon, authenticated;

drop trigger if exists reads_first_listen on public.reads;
create trigger reads_first_listen after insert or update of listened_at on public.reads
  for each row when (new.listened_at is not null) execute function public.note_first_listen();
drop trigger if exists anchor_first_listen on public.anchor_listens;
create trigger anchor_first_listen after insert on public.anchor_listens
  for each row execute function public.note_first_listen();

with known as (
  select user_id, listened_at as t from public.reads where listened_at is not null
  union all
  select user_id, heard_at from public.anchor_listens
  union all
  select user_id, created_at from public.ability_log where key like 'listen%'
), firsts as (select user_id, min(t) as t from known group by user_id)
update public.profiles p set first_listened_at = f.t
  from firsts f where f.user_id = p.id and (p.first_listened_at is null or p.first_listened_at > f.t);

create or replace function public.admin_heard(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (
    select (p.created_at at time zone 'Asia/Seoul')::date as sd, p.first_listened_at is not null as heard
      from public.profiles p where not exists (select 1 from public.internal_users i where i.user_id = p.id)
  ),
  weeks as (
    select date_trunc('week', m.sd)::date as week, count(*) as n, count(*) filter (where m.heard) as listened
      from m where m.sd >= date_trunc('week', (now() at time zone 'Asia/Seoul'))::date - 49
     group by 1
  )
  select jsonb_build_object(
    'n', (select count(*) from m),
    'listened', (select count(*) from m where m.heard),
    'period', (select jsonb_build_object('n', count(*), 'listened', count(*) filter (where m.heard)) from m where m.sd between p_from and p_to),
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('week', w.week, 'n', w.n, 'listened', w.listened) order by w.week desc), '[]') from weeks w)
  );
$$;
revoke all on function public.admin_heard(date, date) from public, anon, authenticated;
grant execute on function public.admin_heard(date, date) to service_role;
