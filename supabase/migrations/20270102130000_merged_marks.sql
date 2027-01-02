-- 2027-01-02 점검(사용자 '버그 더 찾아봐')에서 찾은 DB 쪽 버그 셋. 코드보다 먼저 넣어도, 나중에 넣어도 된다.
-- 1) library_page: 북마크한 소식은 14일이 지나도 보관함에 남는다는 규칙(20261112210000)이 20261201190000에서 함수를 다시 만들며 빠졌다.
--    줄은 남아 있고 글도 열리는데 목록에만 안 보였다. 나머지는 그대로
-- 2) admin_features: 기능 탭 '브리핑 듣기'가 오늘 소식 듣기(reads)만 셌다. 12-06부터 듣는 곳의 기본은 앵커 브리핑(anchor_listens)이다
-- 3) 같은 소식으로 합쳐진 묶음(clusters.skip_reason '중복 #K')에 남은 읽음·들음·북마크·반응·플레이리스트와 공통 목록을 남긴 묶음으로 옮긴다.
--    앞으로 합치는 것은 pipeline/src/jobs/dedupe.ts(repointMarks·repointCommon)가 그때그때 옮긴다

CREATE OR REPLACE FUNCTION public.library_page(p_user uuid, p_today date, p_from date, p_category text, p_unread boolean, p_terms text[], p_page integer, p_size integer, p_overlap integer, p_bookmarked boolean DEFAULT false, p_section text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with shown as (
  select f.date, f.rank, f.cluster_id, f.topic_id, d.visible,
         row_number() over (partition by f.date order by f.rank) as rn
    from public.feeds f
    join public.feed_days d on d.user_id = f.user_id and d.date = f.date
   where f.user_id = p_user
     and (f.date = p_today or p_from is null or f.date >= p_from
          or exists (select 1 from public.reads rs where rs.user_id = p_user and rs.cluster_id = f.cluster_id and rs.starred))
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_features(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  today        date := (now() at time zone 'Asia/Seoul')::date;
  len          int := p_to - p_from + 1;
  t_from       timestamptz := p_from::timestamp at time zone 'Asia/Seoul';
  t_to         timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Seoul';
  -- 기록이 남아 있는 첫날(그 앞은 daily_stats). 기능을 만들기 전 날은 0으로 본다
  reads_from   date := (now() at time zone 'Asia/Seoul')::date - 13;
  stamps_start date := date '2026-12-02';
  stamps_from  date := greatest(date '2026-12-02', (now() at time zone 'Asia/Seoul')::date - 55);
  ins_start    date := date '2026-11-11';
  ins_from     date := greatest(date '2026-11-11', (now() at time zone 'Asia/Seoul')::date - 29);
  -- 기간 안에 기록이 지워진 날이 있는지(기능을 만들기 전 날은 기록이 없었을 뿐이라 지워진 게 아니다)
  reads_lost   boolean := p_from < (now() at time zone 'Asia/Seoul')::date - 13;
  stamps_lost  boolean := p_from < greatest(date '2026-12-02', (now() at time zone 'Asia/Seoul')::date - 55)
                          and (now() at time zone 'Asia/Seoul')::date - 55 > date '2026-12-02';
  ins_lost     boolean := p_from < greatest(date '2026-11-11', (now() at time zone 'Asia/Seoul')::date - 29)
                          and (now() at time zone 'Asia/Seoul')::date - 29 > date '2026-11-11';
  opens_first  date;
  ix           uuid[];
  -- 지워진 날의 합(daily_stats). 하루라도 값이 없으면 null
  old_reads    bigint;
  old_listens  bigint;
  old_am       bigint;
  old_pm       bigint;
  old_made     bigint;
  old_opened   bigint;
  out          jsonb;
begin
  select coalesce(array_agg(user_id), '{}') into ix from public.internal_users;
  select min(date) into opens_first from public.push_opens;

  select
    case when count(*) filter (where ds.data->'reads' is null or ds.data->>'reads' is null) > 0 then null else sum((ds.data->>'reads')::bigint) end,
    case when count(*) filter (where ds.data->>'listens' is null) > 0 then null else sum((ds.data->>'listens')::bigint) end
    into old_reads, old_listens
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, reads_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;
  select
    case when count(*) filter (where g.d >= stamps_start and ds.data->'stamps'->>'am' is null) > 0 then null
         else coalesce(sum((ds.data->'stamps'->>'am')::bigint) filter (where g.d >= stamps_start), 0) end,
    case when count(*) filter (where g.d >= stamps_start and ds.data->'stamps'->>'pm' is null) > 0 then null
         else coalesce(sum((ds.data->'stamps'->>'pm')::bigint) filter (where g.d >= stamps_start), 0) end
    into old_am, old_pm
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, stamps_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;
  select
    case when count(*) filter (where g.d >= ins_start and ds.data->'insights'->>'made' is null) > 0 then null
         else coalesce(sum((ds.data->'insights'->>'made')::bigint) filter (where g.d >= ins_start), 0) end,
    case when count(*) filter (where g.d >= ins_start and ds.data->'insights'->>'opened' is null) > 0 then null
         else coalesce(sum((ds.data->'insights'->>'opened')::bigint) filter (where g.d >= ins_start), 0) end
    into old_made, old_opened
    from (select gs::date as d from generate_series(p_from::timestamp, least(p_to, ins_from - 1)::timestamp, interval '1 day') gs) g
    left join public.daily_stats ds on ds.date = g.d;

  with
  acts as (
    select v.user_id from public.visits v where v.date between p_from and p_to and v.user_id <> all (ix)
    union
    select r.user_id from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t)
     where x.t >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and x.t < t_to and r.user_id <> all (ix)
    union
    select a.user_id from public.anchor_listens a where a.heard_at >= t_from and a.heard_at < t_to and a.user_id <> all (ix)
  ),
  rd as (
    select r.user_id, r.read_at from public.reads r
     where r.read_at >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and r.read_at < t_to and r.user_id <> all (ix)
  ),
  ls as (
    select r.user_id, r.listened_at from public.reads r
     where r.listened_at >= greatest(t_from, reads_from::timestamp at time zone 'Asia/Seoul') and r.listened_at < t_to and r.user_id <> all (ix)
    union all
    select a.user_id, a.heard_at from public.anchor_listens a where a.heard_at >= t_from and a.heard_at < t_to and a.user_id <> all (ix)
  ),
  stp as (
    select l.user_id, right(l.key, 2) as slot from public.ability_log l
     where l.key like 'stamp:%' and l.created_at >= greatest(t_from, stamps_from::timestamp at time zone 'Asia/Seoul') and l.created_at < t_to
       and l.user_id <> all (ix)
  ),
  ins_made as (
    select bi.user_id from public.briefing_insights bi
     where bi.date between greatest(p_from, ins_from) and p_to and bi.user_id <> all (ix)
       and jsonb_array_length(coalesce(bi.data->'flows', '[]'::jsonb)) > 0
  ),
  ins_open as (
    select bi.user_id from public.briefing_insights bi
     where bi.date between greatest(p_from, ins_from) and p_to and bi.user_id <> all (ix)
       and jsonb_array_length(coalesce(bi.data->'marks'->'opened', '[]'::jsonb)) > 0
  ),
  rep as (
    select r.user_id, r.seen_at, r.created_at from public.reports r
     where ((r.seen_at >= t_from and r.seen_at < t_to) or (r.created_at >= t_from and r.created_at < t_to)) and r.user_id <> all (ix)
  ),
  ask as (
    select l.user_id from public.usage_log l
     where l.at >= t_from and l.at < t_to and l.provider = 'maengo' and l.kind = 'ask' and l.user_id <> all (ix)
  ),
  quiz as (select q.user_id from public.quiz_picks q where q.created_at >= t_from and q.created_at < t_to and q.user_id <> all (ix)),
  fol as (select f.user_id from public.result_follows f where f.created_at >= t_from and f.created_at < t_to and f.user_id <> all (ix)),
  noti as (
    select n.user_id, n.read_at, n.created_at from public.notifications n
     where ((n.read_at >= t_from and n.read_at < t_to) or (n.created_at >= t_from and n.created_at < t_to)) and n.user_id <> all (ix)
  ),
  dj as materialized (
    select j.slot, j.status, j.date >= p_from as cur, count(*) as n from public.delivery_jobs j
     where j.date between p_from - len and p_to and j.user_id <> all (ix)
     group by 1, 2, 3
  ),
  po as (select o.kind from public.push_opens o where o.date between p_from and p_to and o.user_id <> all (ix)),
  feat as (
    select 'listen' as key,
      case when not reads_lost then (select count(distinct user_id) from ls) end as users,
      case when not reads_lost then (select count(*) from ls) else old_listens + (select count(*) from ls) end as count,
      null::bigint as extra, date '2026-10-09' as since, 1 as ord
    union all
    select 'read',
      case when not reads_lost then (select count(distinct user_id) from rd) end,
      case when not reads_lost then (select count(*) from rd) else old_reads + (select count(*) from rd) end,
      null, date '2026-10-09', 2
    union all
    select 'report',
      (select count(distinct user_id) from rep where seen_at >= t_from and seen_at < t_to),
      (select count(*) from rep where seen_at >= t_from and seen_at < t_to),
      (select count(*) from rep where created_at >= t_from and created_at < t_to),
      (select min(created_at at time zone 'Asia/Seoul')::date from public.reports), 3
    union all
    select 'stamp_pm',
      case when not stamps_lost then (select count(distinct user_id) from stp where slot = 'pm') end,
      case when not stamps_lost then (select count(*) from stp where slot = 'pm') else old_pm + (select count(*) from stp where slot = 'pm') end,
      null, stamps_start, 4
    union all
    select 'stamp_am',
      case when not stamps_lost then (select count(distinct user_id) from stp where slot = 'am') end,
      case when not stamps_lost then (select count(*) from stp where slot = 'am') else old_am + (select count(*) from stp where slot = 'am') end,
      null, stamps_start, 5
    union all
    select 'insight',
      case when not ins_lost then (select count(distinct user_id) from ins_open) end,
      case when not ins_lost then (select count(*) from ins_open) else old_opened + (select count(*) from ins_open) end,
      case when not ins_lost then (select count(*) from ins_made) else old_made + (select count(*) from ins_made) end,
      ins_start, 6
    union all
    select 'bookmark',
      (select count(distinct r.user_id) from public.reads r where r.starred and r.user_id <> all (ix)),
      (select count(*) from public.reads r where r.starred and r.user_id <> all (ix)),
      null, null, 7
    union all
    select 'ask', (select count(distinct user_id) from ask), (select count(*) from ask), null,
      (select (l.at at time zone 'Asia/Seoul')::date from public.usage_log l where l.provider = 'maengo' and l.kind = 'ask' order by l.at limit 1), 8
    union all
    select 'quiz', (select count(distinct user_id) from quiz), (select count(*) from quiz), null,
      (select min(q.created_at at time zone 'Asia/Seoul')::date from public.quiz_picks q), 9
    union all
    select 'follow', (select count(distinct user_id) from fol), (select count(*) from fol), null,
      (select min(f.created_at at time zone 'Asia/Seoul')::date from public.result_follows f), 10
    union all
    select 'notif',
      (select count(distinct user_id) from noti where read_at >= t_from and read_at < t_to),
      (select count(*) from noti where read_at >= t_from and read_at < t_to),
      (select count(*) from noti where created_at >= t_from and created_at < t_to),
      (select min(n.created_at at time zone 'Asia/Seoul')::date from public.notifications n), 11
  )
  select jsonb_build_object(
    'active', (select count(*) from acts),
    'features', (select jsonb_agg(jsonb_build_object('key', key, 'users', users, 'count', count, 'extra', extra, 'since', since) order by ord) from feat),
    'push', (
      select jsonb_agg(jsonb_build_object(
        'slot', s.slot,
        'sent', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'sent'),
        'opened', case when opens_first is null or p_to < opens_first then null else (select count(*) from po where po.kind = s.slot) end,
        'muted', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'muted'),
        'had', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'had'),
        'failed', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'failed'),
        'noDevice', (select coalesce(sum(n), 0) from dj where dj.cur and dj.slot = s.slot and dj.status = 'no_device'),
        'prevSent', (select coalesce(sum(n), 0) from dj where not dj.cur and dj.slot = s.slot and dj.status = 'sent')) order by s.ord)
        from (values ('am', 1), ('pm', 2)) s(slot, ord)
    ),
    'pushOther', case when opens_first is null or p_to < opens_first then null else (select count(*) from po where po.kind in ('report', 'other')) end,
    'pushOpensSince', opens_first,
    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'version', app_version, 'n', n) order by n desc, platform, app_version), '[]'::jsonb)
        from (select t.platform, t.app_version, count(*) as n from public.device_tokens t where t.user_id <> all (ix) group by 1, 2) d
    )
  ) into out;
  return out;
end;
$function$;

do $$
begin
  create temporary table merged_map on commit drop as
  with recursive chain as (
    select c.id as d, substring(c.skip_reason from '^중복 #(\d+)')::bigint as k, 1 as depth
      from public.clusters c where c.skip_reason ~ '^중복 #\d+'
    union all
    select ch.d, substring(c.skip_reason from '^중복 #(\d+)')::bigint, ch.depth + 1
      from chain ch join public.clusters c on c.id = ch.k and c.skip_reason ~ '^중복 #\d+'
     where ch.depth < 6
  )
  select distinct on (d) d, k from chain order by d, depth desc;
  delete from merged_map m where not exists (select 1 from public.clusters c where c.id = m.k);

  insert into public.reads as t (user_id, cluster_id, read_at, listened_at, starred)
  select r.user_id, m.k, min(r.read_at), min(r.listened_at), bool_or(coalesce(r.starred, false))
    from public.reads r join merged_map m on m.d = r.cluster_id
   group by r.user_id, m.k
  on conflict (user_id, cluster_id) do update
     set read_at = least(t.read_at, excluded.read_at), listened_at = least(t.listened_at, excluded.listened_at), starred = coalesce(t.starred, false) or excluded.starred;
  delete from public.reads r using merged_map m where m.d = r.cluster_id;

  insert into public.feedback (user_id, cluster_id, kind, topic_id, delta, created_at)
  select f.user_id, m.k, f.kind, f.topic_id, f.delta, f.created_at from public.feedback f join merged_map m on m.d = f.cluster_id
  on conflict (user_id, cluster_id) do nothing;
  delete from public.feedback f using merged_map m where m.d = f.cluster_id;

  insert into public.playlist_items (user_id, cluster_id, position, added_at)
  select p.user_id, m.k, p.position, p.added_at from public.playlist_items p join merged_map m on m.d = p.cluster_id
  on conflict (user_id, cluster_id) do nothing;
  delete from public.playlist_items p using merged_map m where m.d = p.cluster_id;

  -- 둘이 한 목록에 같이 있으면 앞자리 하나만, 바뀐 소식 표시(k)는 있는 쪽 것
  update public.briefing_common b
     set items = (
       select jsonb_agg(q.item order by q.ord)
         from (
           select min(e.ord) as ord, (array_agg(e.x order by (e.x ? 'k') desc, e.ord))[1] || jsonb_build_object('c', coalesce(m.k, (e.x->>'c')::bigint)) as item
             from jsonb_array_elements(b.items) with ordinality e(x, ord)
             left join merged_map m on m.d = (e.x->>'c')::bigint
            group by coalesce(m.k, (e.x->>'c')::bigint)
         ) q)
   where exists (select 1 from jsonb_array_elements(b.items) x join merged_map m on m.d = (x->>'c')::bigint);
end $$;
