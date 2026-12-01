-- 보관함 분야를 오늘 화면(apps/web/lib/server/feed.ts focusSection)과 같은 규칙으로(2026-12-01).
-- 전에는 요약 분류(category)를 먼저 봐서, 경제 브리핑으로 받은 소식도 분류가 정치·세계면 '정치'·'세계'로 붙고
-- 보관함 '경제' 칸으로 거르면 빠졌다(분야 칸은 경제·부동산만 보인다). 이제 분류가 맹고가 다루는 분야(경제·부동산)면 그것,
-- 아니면 받은 관심사(feeds.topic_id)의 분야가 경제·부동산이면 그것, 둘 다 아니면 예전처럼 분류 → 관심사 순.
-- 관심사 → 분야는 core/sections.ts sectionOf(분야 자신, 관심 분야 stock·coin·tax-policy → 경제, ai·dev·chip-robot → IT/과학)와 같다.
-- 나머지는 20261111100000_section_real_estate.sql 그대로.
create or replace function public.library_page(
  p_user uuid, p_today date, p_from date, p_category text, p_unread boolean, p_terms text[], p_page int, p_size int, p_overlap int,
  p_bookmarked boolean default false,
  p_section text default null
) returns jsonb
language sql stable security invoker set search_path = '' as $$
with shown as (
  select f.date, f.rank, f.cluster_id, f.topic_id, d.visible,
         row_number() over (partition by f.date order by f.rank) as rn
    from public.feeds f
    join public.feed_days d on d.user_id = f.user_id and d.date = f.date
   where f.user_id = p_user
     and (f.date = p_today or p_from is null or f.date >= p_from)
),
base as (
  select s.date, s.rank, s.cluster_id, m.title, m.short, m.category, coalesce(m.author, i.author) as author, m.published_at,
         i.kind, i.canonical_url as url, coalesce(src.name, '') as source,
         (r.read_at is not null) as read, (r.listened_at is not null) as listened, coalesce(r.starred, false) as bookmarked,
         case
           when sec.own in ('economy','real-estate') then sec.own
           when sec.via in ('economy','real-estate') then sec.via
           else coalesce(sec.own, sec.via)
         end as section
    from shown s
    join public.summaries m on m.cluster_id = s.cluster_id and m.tier = 'basic'
    cross join lateral (
      select
        case m.category
          when 'ai' then 'it-science' when 'tech' then 'it-science' when 'science' then 'it-science'
          when 'business' then 'economy' when 'marketing' then 'economy' when 'career' then 'economy'
          when 'finance' then 'economy' when 'crypto' then 'economy' when 'realestate' then 'real-estate'
          when 'politics' then 'politics' when 'society' then 'society' when 'world' then 'world'
          when 'entertainment' then 'entertainment' when 'sports' then 'sports'
          when 'design' then 'life-culture' when 'beauty' then 'life-culture' when 'food' then 'life-culture'
          when 'travel' then 'life-culture' when 'life' then 'life-culture'
        end as own,
        case
          when s.topic_id in ('politics','economy','society','life-culture','it-science','world','sports','entertainment','real-estate') then s.topic_id
          when s.topic_id in ('stock','coin','tax-policy') then 'economy'
          when s.topic_id in ('ai','dev','chip-robot') then 'it-science'
        end as via
    ) sec
    join public.clusters c on c.id = s.cluster_id
    join public.items i on i.id = c.rep_item_id
    left join public.sources src on src.id = i.source_id
    left join public.reads r on r.user_id = p_user and r.cluster_id = s.cluster_id
   where s.rn <= s.visible
),
matched as (
  select b.* from base b
   where coalesce(array_length(p_terms, 1), 0) = 0
      or not exists (
        select 1 from unnest(p_terms) t
         where strpos(regexp_replace(lower(concat_ws(' ', b.title, b.short, b.source, coalesce(b.author, b.source))), '\s+', '', 'g'), t) = 0
      )
),
in_cat as (
  select * from matched
   where (p_category is null or category = p_category)
     and (p_section is null or section = p_section)
),
filtered as (
  select * from in_cat
   where (not p_unread or not (read or listened))
     and (not coalesce(p_bookmarked, false) or bookmarked)
),
paging as (
  select n, greatest(1, ceil(n::numeric / greatest(p_size, 1)))::int as page_count from (select count(*) as n from filtered) x
),
win as (
  select n, page_count, page,
         greatest(0, (page - 1) * p_size - p_overlap) as off,
         page * p_size - greatest(0, (page - 1) * p_size - p_overlap) as lim
    from (select n, page_count, least(greatest(1, p_page), page_count) as page from paging) c
)
select jsonb_build_object(
  'total', (select count(*) from base),
  'matched_total', (select count(*) from matched),
  'category_counts', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) as n from matched group by category) x),
  'section_counts', (select coalesce(jsonb_object_agg(section, n), '{}'::jsonb) from (select section, count(*) as n from matched where section is not null group by section) x),
  'in_category', (select count(*) from in_cat),
  'consumed', (select count(*) from in_cat where read or listened),
  'bookmarked', (select count(*) from in_cat where bookmarked),
  'filtered_total', (select n from win),
  'page', (select page from win),
  'page_count', (select page_count from win),
  'pick_ids', (select coalesce(jsonb_agg(cluster_id order by date desc, rank), '[]'::jsonb) from filtered),
  'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.date desc, e.rank), '[]'::jsonb)
                from (select * from filtered order by date desc, rank offset (select off from win) limit (select lim from win)) e)
)
$$;
revoke execute on function public.library_page(uuid, date, date, text, boolean, text[], int, int, int, boolean, text) from public, anon, authenticated;
