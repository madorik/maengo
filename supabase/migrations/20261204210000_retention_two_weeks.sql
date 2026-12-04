-- 보관 기간 14일(2026-12-04 사용자 '2주 지난거 다 삭제해. 그리고 보관기간 14일이야. 2주').
-- 30일이던 것을 14일로: 요약·피드·피드백·읽음·플레이리스트 어디에도 안 쓰인 묶음과 그 글, 묶음에 안 든 글, 묶음 벡터. 글 벡터 7일은 그대로.
-- 보관함(14일, 북마크는 끌 때까지)·오늘 피드 채우기(14일)와 같은 기간이 된다. 같이 바꾼 것(코드, 다음 배포):
--   배송이 고를 게 모자랄 때 찾는 기간 한 달 → 14일(pipeline/src/deliveries.ts WINDOWS_H), 리포트 깊게 보기 기사 3주 → 14일(report-deep.ts LOOKBACK_DAYS),
--   오늘의 흐름 30일 → 14일(scheduler.ts daily, 처리방침 3조), 알림 목록 30일 → 14일(pipeline/src/lib/push.ts KEEP_DAYS).
-- 그대로 두는 것: 요약된 묶음(북마크·공유 링크가 열린다)과 피드·피드백·읽음·플레이리스트가 가리키는 묶음, '이미 알아요'를 누른 묶음의 중심 벡터.
-- 함수 모양(prune_storage(p_limit))은 그대로라 지금 배포된 스케줄러가 그대로 부른다(매일 00:05 daily).
-- 2026-12-04 운영에 적용하고 밀린 것(14일 지난 묶음 13,844개·글 약 5.1만 개, 글 102,050 → 50,850)은 prune_storage(5000)를 되풀이해 지웠다.
-- 지운 자리는 새 글이 다시 쓰지만 DB 크기 숫자는 VACUUM FULL(표를 잠근다)을 해야 줄어든다. 사람이 안 쓰는 새벽에 사용자 확인 뒤 따로 한다.

create or replace function public.prune_storage(p_limit int default 500) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  week  timestamptz := now() - interval '7 days';
  keep  timestamptz := now() - interval '14 days';
  cluster_limit int := greatest(1, p_limit / 2);
  gone  bigint[];
  n_item_vecs int;
  n_items int;
  n_orphans int;
  n_clusters int;
  n_cluster_vecs int;
begin
  -- 글 벡터: 받은 지 7일 지난 것(부분 인덱스 items_embedded_fetched_idx)
  update public.items set embedding = null
   where id in (select i.id from public.items i where i.embedding is not null and i.fetched_at < week order by i.fetched_at limit p_limit);
  get diagnostics n_item_vecs = row_count;

  -- 요약·피드·피드백·읽음·플레이리스트 어디에도 안 쓰인 14일 지난 묶음과 그 글.
  -- 발행일이 최근이거나 없는 글은 남기고 묶음만 뗀다(피드가 날짜 없는 글을 새 글로 다시 넣지 않게 주소를 기억한다)
  select coalesce(array_agg(g.id), '{}') into gone from (
    select c.id from public.clusters c
     where c.last_seen_at < keep
       and not exists (select 1 from public.summaries s where s.cluster_id = c.id)
       and not exists (select 1 from public.feeds f where f.cluster_id = c.id)
       and not exists (select 1 from public.feedback b where b.cluster_id = c.id)
       and not exists (select 1 from public.reads r where r.cluster_id = c.id)
       and not exists (select 1 from public.playlist_items p where p.cluster_id = c.id)
     order by c.last_seen_at
     limit cluster_limit) g;

  delete from public.items i
   where i.cluster_id = any(gone) and i.fetched_at < keep and i.published_at < keep;
  get diagnostics n_items = row_count;

  update public.items set cluster_id = null where cluster_id = any(gone);
  delete from public.clusters where id = any(gone);
  get diagnostics n_clusters = row_count;

  -- 묶음이 없는 14일 지난 글
  delete from public.items
   where id in (select i.id from public.items i where i.cluster_id is null and i.fetched_at < keep and i.published_at < keep limit p_limit);
  get diagnostics n_orphans = row_count;

  -- 14일 지난 묶음 벡터. '이미 알아요'를 누른 묶음의 centroid는 남긴다(비슷한 새 소식을 빼는 데 쓴다)
  update public.clusters c
     set centroid = case when exists (select 1 from public.feedback b where b.cluster_id = c.id and b.kind = 'known') then c.centroid end,
         summary_vec = null
   where c.id in (
     select x.id from public.clusters x
      where x.last_seen_at < keep
        and (x.summary_vec is not null
             or (x.centroid is not null and not exists (select 1 from public.feedback b where b.cluster_id = x.id and b.kind = 'known')))
      order by x.last_seen_at
      limit p_limit);
  get diagnostics n_cluster_vecs = row_count;

  return jsonb_build_object(
    'item_vecs', n_item_vecs, 'items', n_items + n_orphans, 'clusters', n_clusters, 'cluster_vecs', n_cluster_vecs,
    'more', n_item_vecs >= p_limit or n_clusters >= cluster_limit or n_orphans >= p_limit or n_cluster_vecs >= p_limit);
end;
$$;

revoke execute on function public.prune_storage(int) from public, anon, authenticated;
