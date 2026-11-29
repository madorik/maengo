-- 오늘의 이슈 분석 더하기(2026-11-28 사용자: 정리한 할 일 다 해, 맹고-문서/오늘의-흐름.md).
--
-- 1) story_neighbors: 흐름 소식과 가까운 앞선 소식(묶음 중심 벡터 코사인). '앞서 나온 관련 소식'을 고르는 후보.
--    서버(lib/server/briefing-insight.ts)가 인사이트를 만들 때 한 번 부르고, 제목 낱말 겹침·하루 하나는 lib/insight-rules.ts pickStory가 고른다.
--    최근 7일 요약된 묶음은 운영 기준 350개 안팎이라 색인 없이 훑는다.
-- 2) insight_mark: 흐름 상세를 연 것(opened)과 '결과 알림'을 누른 확인거리(follow)를 그 인사이트 줄(data.marks)에 남긴다.
--    표를 새로 두지 않고 그날 그 브리핑 인사이트에 붙인다. 따로 남기는 이유: 상세를 여는지 몰랐고(GA4엔 없었다),
--    누른 확인거리는 다음 브리핑에서 결과를 먼저 찾는다. 같은 줄을 동시에 고쳐도 잃지 않게 줄을 잠그고 고친다.

create or replace function public.story_neighbors(p_ids bigint[], p_since timestamptz, p_before timestamptz, p_min real default 0.72, p_per int default 6)
returns table (source_id bigint, cluster_id bigint, sim real, first_seen_at timestamptz, title text)
language sql
stable
set search_path = public, extensions
as $$
  select q.id, n.id, n.sim, n.first_seen_at, n.title
  from public.clusters q
  cross join lateral (
    select c.id, (1 - (c.centroid <=> q.centroid))::real as sim, c.first_seen_at, s.title
    from public.clusters c
    join public.summaries s on s.cluster_id = c.id and s.tier = 'basic'
    where c.centroid is not null
      and c.first_seen_at >= p_since
      and c.first_seen_at < p_before
      and c.id <> all (p_ids)
    order by c.centroid <=> q.centroid
    limit p_per
  ) n
  where q.id = any (p_ids)
    and q.centroid is not null
    and n.sim >= p_min;
$$;

revoke execute on function public.story_neighbors(bigint[], timestamptz, timestamptz, real, int) from public, anon, authenticated;

-- p_kind: 'open'(흐름 p_flow를 열었다) · 'follow'(그 흐름 확인거리 p_text의 결과를 알려 달라) · 'unfollow'(취소).
-- follow는 그 흐름 확인거리(data.flows[p_flow].watch)에 있는 글만 받는다. 줄이 없거나 맞지 않으면 null
create or replace function public.insight_mark(p_user uuid, p_date date, p_slot text, p_kind text, p_flow int, p_text text default null)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  d jsonb;
  m jsonb;
  item jsonb;
begin
  select data into d from public.briefing_insights where user_id = p_user and date = p_date and slot = p_slot for update;
  if d is null or p_flow < 0 or p_flow >= coalesce(jsonb_array_length(d -> 'flows'), 0) then
    return null;
  end if;
  m := coalesce(d -> 'marks', '{}'::jsonb);
  if p_kind = 'open' then
    if not coalesce(m -> 'opened', '[]'::jsonb) @> to_jsonb(p_flow) then
      m := jsonb_set(m, '{opened}', coalesce(m -> 'opened', '[]'::jsonb) || to_jsonb(p_flow));
    end if;
  elsif p_kind in ('follow', 'unfollow') then
    if p_text is null or not coalesce(d -> 'flows' -> p_flow -> 'watch', '[]'::jsonb) ? p_text then
      return null;
    end if;
    item := jsonb_build_object('flow', p_flow, 'text', p_text);
    m := jsonb_set(
      m,
      '{follow}',
      coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(m -> 'follow', '[]'::jsonb)) x where x <> item), '[]'::jsonb)
        || case when p_kind = 'follow' then jsonb_build_array(item) else '[]'::jsonb end
    );
  else
    return null;
  end if;
  update public.briefing_insights set data = jsonb_set(d, '{marks}', m) where user_id = p_user and date = p_date and slot = p_slot;
  return m;
end;
$$;

revoke execute on function public.insight_mark(uuid, date, text, text, int, text) from public, anon, authenticated;
