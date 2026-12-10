-- 최근 묶음 읽기가 오래된 묶음까지 훑지 않게(2026-12-11 사용자 '오늘 수집 실패했다는 알림왔어 확인하고 수정해').
--
-- 06:40 수집(ingest)이 'canceling statement due to statement timeout'으로 실패했다(07:15에 다시 해서 성공).
-- 끊긴 문장(Supabase API 로그 06:40:51 GET 500)은 태그(pipeline/src/jobs/tag.ts)가 다시 태그할 묶음을 찾으려고
-- 최근 7일 묶음을 id 순으로 1,000개씩 읽는 첫 쪽이었다: clusters?last_seen_at=gte.<7일 전>&id=gt.0&order=id&limit=1000.
-- 최근 묶음은 id가 큰 쪽에 몰려 있는데 DB는 고르게 퍼져 있다고 어림해 기본 키를 처음부터 훑었다. 첫 쪽을 채우려고
-- 지난 묶음 8천여 줄(한 줄 약 3KB, 벡터 둘)을 읽고 버렸다(5,300쪽). 한가할 땐 13ms, 아침 배송과 겹친 07:09엔 2.8초,
-- 수집이 막 글을 넣고 묶은 06:40엔 API 한도 8초를 넘었다. 배송 후보 읽기(pipeline/src/lib/audience.ts loadCandidates,
-- first_seen_at 7일)도 같은 꼴이라 최대 7.7초까지 갔다(pg_stat_statements).
-- 인덱스만 더해서는 계획이 바뀌지 않았다(운영 꼴 시험 표: limit 1000 어림 때문에 기본 키를 계속 고른다). 그래서
-- 1) 태그: 다시 태그할 묶음을 이 함수가 limit 없이 고른다. 오래 이어지는 소식은 last_seen_at만 최근이라 7일 안 묶음이
--    id 전체에 퍼져 있다(12-11 운영: 7일 안 6,024개의 가장 작은 id 뒤로 13,757줄). 아래 부분 인덱스만 읽어 벡터가 든 본문을
--    읽지 않고, 요약이 있는 묶음 빼기도 여기서 한다(전엔 200개씩 24번 따로 물었다).
-- 2) 배송 후보: first_seen_at은 처음 본 때라 id와 함께 는다(12-11 운영: 7일 안 5,736개의 가장 작은 id 뒤로 5,873줄).
--    그 가장 작은 id를 인덱스만 읽어 알려 주면 쪽 넘기기는 그대로 두고 거기서부터 읽는다.
-- 코드(같은 커밋)보다 먼저 넣는다. 태그는 함수가 없으면 실패하고(30분 뒤 다시), 배송 후보는 처음(id 0)부터 읽는다.

create index if not exists clusters_tag_idx on public.clusters (last_seen_at) include (id, tagged_at)
  where skip_reason is null and centroid is not null;

create index if not exists clusters_live_first_seen_idx on public.clusters (first_seen_at) include (id)
  where skip_reason is null;

-- 다시 태그할 묶음: p_since 뒤에 글이 붙었고, 요약(basic)이 없고, 태그한 적이 없거나 태그 뒤에 글이 붙은 것(p_force면 모두). id 차례
create or replace function public.clusters_to_tag(p_since timestamptz, p_force boolean default false) returns bigint[]
language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(c.id order by c.id), '{}')
  from public.clusters c
  where c.skip_reason is null and c.centroid is not null and c.last_seen_at >= p_since
    and (p_force or c.tagged_at is null or c.tagged_at < c.last_seen_at)
    and not exists (select 1 from public.summaries s where s.cluster_id = c.id and s.tier = 'basic');
$$;

-- p_since 뒤에 처음 본 묶음(건너뛴 것 빼고) 중 가장 작은 id. 없으면 null.
-- offset 0은 min(id)를 '기본 키 차례로 하나'로 바꾸지 못하게 막는다(그러면 다시 오래된 줄부터 훑는다)
create or replace function public.first_live_cluster_id(p_since timestamptz) returns bigint
language sql stable security invoker set search_path = '' as $$
  select min(id) from (select c.id from public.clusters c where c.skip_reason is null and c.first_seen_at >= p_since offset 0) s;
$$;

revoke execute on function public.clusters_to_tag(timestamptz, boolean) from public, anon, authenticated;
revoke execute on function public.first_live_cluster_id(timestamptz) from public, anon, authenticated;
