-- 설정 > 플랜 '지금까지 받은 소식 N개'가 누적이 아니라 최근 14일 것만 세고 있었다(2027-01-02 점검).
-- 피드는 14일이 지나면 지우므로(prune_archive, 2026-11-12) 지운 줄 수를 회원 줄에 더해 둔다. 이미 지운 것은 되살릴 수 없어 지금부터 쌓인다.
-- 코드(apps/web/lib/server/feed.ts receivedTotal)는 이 칸이 없어도 전처럼 돈다.
alter table public.profiles add column if not exists received_past integer not null default 0;
comment on column public.profiles.received_past is '보관 기간이 지나 지운 피드 줄 수(설정 > 지금까지 받은 소식에 더한다)';

-- 20261112210000_archive_two_weeks.sql의 것에 '지운 줄 수를 회원 줄에 더하기'(counted)만 더했다
create or replace function public.prune_archive() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  keep_days int;
  cutoff date;
  n_feeds int;
  n_reads int;
  n_playlist int;
  n_days int;
begin
  select case when bool_or(archive_days is null) then null else max(archive_days) end into keep_days from public.plans;
  if keep_days is null then
    return jsonb_build_object('skipped', true);
  end if;
  cutoff := (now() at time zone 'Asia/Seoul')::date - (keep_days - 1);

  with gone as (
    delete from public.feeds f
     where f.date < cutoff
       and not exists (select 1 from public.reads s where s.user_id = f.user_id and s.cluster_id = f.cluster_id and s.starred)
    returning f.user_id, f.cluster_id
  ), counted as (
    update public.profiles p set received_past = p.received_past + g.n
      from (select user_id, count(*)::int as n from gone group by user_id) g
     where p.id = g.user_id
    returning 1
  ), dropped as (
    select distinct g.user_id, g.cluster_id from gone g
     where not exists (select 1 from public.feeds f where f.user_id = g.user_id and f.cluster_id = g.cluster_id and (f.date >= cutoff
             or exists (select 1 from public.reads s where s.user_id = f.user_id and s.cluster_id = f.cluster_id and s.starred)))
  ), r as (
    delete from public.reads x using dropped d where x.user_id = d.user_id and x.cluster_id = d.cluster_id and not coalesce(x.starred, false) returning 1
  ), p as (
    delete from public.playlist_items x using dropped d where x.user_id = d.user_id and x.cluster_id = d.cluster_id returning 1
  )
  select (select count(*) from gone), (select count(*) from r), (select count(*) from p) into n_feeds, n_reads, n_playlist;

  -- 남은 줄(북마크)이 없는 날만 지운다(보관함이 feed_days.visible과 함께 읽는다)
  delete from public.feed_days d
   where d.date < cutoff
     and not exists (select 1 from public.feeds f where f.user_id = d.user_id and f.date = d.date);
  get diagnostics n_days = row_count;

  return jsonb_build_object('before', cutoff, 'feeds', n_feeds, 'feed_days', n_days, 'reads', n_reads, 'playlist', n_playlist);
end;
$$;
revoke execute on function public.prune_archive() from public, anon, authenticated;
