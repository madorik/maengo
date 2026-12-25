-- 묶기(pipeline/src/jobs/cluster.ts)가 창(72시간) 안의 글 벡터를 모두 읽어 가지 않게, 견주기를 DB 안에서 한다
-- (2026-12-25 사용자 '수집 묶는 방식 고쳐줘'). Supabase 무료 egress 5GB 가운데 약 35%가 수집 때마다 사흘 치 글 벡터
-- 약 5,000개(하나 9.6KB)를 다 읽어 가는 데서 나왔다(12-24 하루 174MB 중 약 60MB).
--
-- 1) cluster_candidates: 새 글(p_items)마다 창 안의 기존 묶음 가운데 코사인이 p_min 이상인 것만 돌려준다.
--    API가 한 번에 1,000행까지만 주므로 글 하나에 한 행(묶음 id 배열)으로 묶는다. 후보가 없는 글은 행이 없다.
--    묶음 쪽 벡터는 창 안 글 벡터의 합(예전 코드가 읽어서 더하던 것과 같은 값). 코사인은 크기를 안 보므로 합을 그대로 견준다.
--    운영에서 새 글 1,400개 × 묶음 3,130개를 한 번에 견주면 약 6초라(API 한도 8초) 코드는 200개씩 나눠 부른다.
-- 2) cluster_window_sums: 짝으로 나온 묶음만 창 안 벡터 합·크기·처음 본 때를 돌려준다(붙은 뒤 중심을 다시 계산하는 데 쓴다).
--
-- 코드보다 먼저 넣는다. 이 파일 없이 코드가 먼저 나가면 묶기는 예전처럼 벡터를 다 읽어 견준다(cluster.ts의 legacy 길).

create or replace function public.cluster_candidates(p_items bigint[], p_since timestamptz, p_min double precision)
returns table (item_id bigint, cluster_ids bigint[])
language sql stable security invoker set search_path = '' as $$
  with win as (
    select i.cluster_id as id, extensions.sum(i.embedding::extensions.vector) as s
    from public.items i
    where i.cluster_id is not null and i.embedding is not null and i.published_at >= p_since
    group by i.cluster_id
  ), pend as (
    select i.id, i.embedding::extensions.vector as e
    from public.items i
    where i.id = any(p_items) and i.embedding is not null
  )
  select p.id, array_agg(w.id)
  from pend p cross join win w
  where 1 - (p.e operator(extensions.<=>) w.s) >= p_min
  group by p.id
$$;

create or replace function public.cluster_window_sums(p_ids bigint[], p_since timestamptz)
returns table (id bigint, size int, first_seen_at timestamptz, s text)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.size, c.first_seen_at, extensions.sum(i.embedding::extensions.vector)::text
  from public.clusters c
  join public.items i on i.cluster_id = c.id
  where c.id = any(p_ids) and i.embedding is not null and i.published_at >= p_since
  group by c.id, c.size, c.first_seen_at
$$;

revoke execute on function public.cluster_candidates(bigint[], timestamptz, double precision) from public, anon, authenticated;
revoke execute on function public.cluster_window_sums(bigint[], timestamptz) from public, anon, authenticated;
grant execute on function public.cluster_candidates(bigint[], timestamptz, double precision) to service_role;
grant execute on function public.cluster_window_sums(bigint[], timestamptz) to service_role;
