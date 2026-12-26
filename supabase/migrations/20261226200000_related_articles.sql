-- 이슈마다 관련 기사 2~3개(2026-12-26 사용자 '아쉬운점도 개선해'): 이슈의 근거 소식이 거의 늘 하나라(12-19~26 평균 1.0~1.25개)
-- 이슈 시트 '관련 기사'도 하나뿐이었다. 근거 소식과 가까운 최근 묶음을 요약이 없는 것까지 찾아 준다(고르기는 apps/web/lib/insight-rules.ts pickRelated).
-- 벡터를 내려받지 않고 DB 안에서 견준다(egress). 회원이 넣은 출처(custom)의 글은 다른 사람에게 보이지 않게 뺀다.
create or replace function public.related_articles(p_ids bigint[], p_since timestamptz, p_min real default 0.74, p_per int default 14)
returns table (source_id bigint, cluster_id bigint, sim real, published_at timestamptz, title text, outlet text, url text, lang text, summary text)
language sql
stable
set search_path = public, extensions
as $$
  select q.id, n.id, n.sim, i.published_at, i.title, s.name, i.canonical_url, s.lang,
    (select m.title from public.summaries m where m.cluster_id = n.id and m.tier = 'basic' limit 1)
  from public.clusters q
  cross join lateral (
    select c.id, c.rep_item_id, (1 - (c.centroid <=> q.centroid))::real as sim
    from public.clusters c
    where c.centroid is not null
      and c.first_seen_at >= p_since
      and not c.is_video
      and coalesce(c.skip_reason, '') not like '중복 #%'
      and c.id <> all (p_ids)
    order by c.centroid <=> q.centroid
    limit p_per
  ) n
  join public.items i on i.id = n.rep_item_id
  join public.sources s on s.id = i.source_id and not s.custom
  where q.id = any (p_ids)
    and q.centroid is not null
    and n.sim >= p_min;
$$;

revoke execute on function public.related_articles(bigint[], timestamptz, real, int) from public, anon, authenticated;
