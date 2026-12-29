-- 관리자 첫 화면의 '누가 남고 언제 떠나나'(2026-12-29 사용자 '우리가 갖고 있는 데이터들로 유의미한 통계 보여줄 수 있는거 있어?' → 시안 3개 → '1안으로해.').
-- admin_stay(): 고른 기간과 상관없이 늘 지금 기준. 내부 계정(internal_users)은 뺀다.
--   first: 가입한 날 들은 사람과 안 들은 사람이 7~13일 사이에 다시 온 수. 들은 기록이 남기 시작한 2026-12-02 뒤 가입자만(first_listened_at, 20261229150000)
--   weeks: 어제부터 거꾸로 7일씩 여섯 번(먼저 것부터). old = 그 전에 가입한 회원, new = 그 7일에 가입한 회원, core = 그 7일에 3일 이상 온 회원
--   leave: 마지막으로 온 날로 나눈다. day0 = 가입한 날만, week = 1~6일 뒤, stay = 7일 뒤부터, twoWeeks = 그중 14일 뒤부터
-- first·leave는 가입하고 14일이 다 지난 사람만(어제가 13일째 뒤). 덜 지난 사람을 세면 아직 올 날이 남은 사람도 떠난 것이 된다.
-- 가입 구간의 시작은 admin_rates 리텐션과 같다(이번 주 월요일에서 7주 전). '온 것'도 그 함수와 같다(앱을 열었거나 읽었거나 들은 날).

create or replace function public.admin_stay() returns jsonb
language sql stable security definer set search_path = '' as $$
  with
  k as (
    select t.today, t.today - 1 as yd, t.today - 14 as sd_to, date_trunc('week', t.today::timestamp)::date - 49 as sd_from
      from (select (now() at time zone 'Asia/Seoul')::date as today) t
  ),
  m as materialized (
    select p.id, (p.created_at at time zone 'Asia/Seoul')::date as sd,
           coalesce((p.first_listened_at at time zone 'Asia/Seoul')::date <= (p.created_at at time zone 'Asia/Seoul')::date, false) as heard0
      from public.profiles p where not exists (select 1 from public.internal_users i where i.user_id = p.id)
  ),
  -- 사람·날짜마다 한 줄(union이 겹친 줄을 지운다)
  acts as materialized (
    select v.user_id, v.date as d from public.visits v, k where v.date between k.sd_from and k.today
    union
    select r.user_id, (x.t at time zone 'Asia/Seoul')::date from public.reads r cross join lateral (values (r.read_at), (r.listened_at)) x(t), k
     where x.t >= (k.today - 13)::timestamp at time zone 'Asia/Seoul' and x.t < (k.today + 1)::timestamp at time zone 'Asia/Seoul'
  ),
  c as (
    select m.sd, m.heard0,
      exists (select 1 from acts a where a.user_id = m.id and a.d between m.sd + 7 and m.sd + 13) as back,
      coalesce((select max(a.d) from acts a where a.user_id = m.id) - m.sd, 0) as span
      from m, k where m.sd between k.sd_from and k.sd_to
  ),
  f as (select c.heard0, count(*) as n, count(*) filter (where c.back) as back from c where c.sd >= date '2026-12-02' group by c.heard0),
  w as (select k.yd - 7 * g.i as d_to from k, generate_series(0, 5) g(i)),
  wu as (
    select w.d_to, m.sd >= w.d_to - 6 as is_new, count(*) as days
      from w join acts a on a.d between w.d_to - 6 and w.d_to join m on m.id = a.user_id
     group by w.d_to, m.id, m.sd
  )
  select jsonb_build_object(
    'first', (
      select jsonb_build_object('from', greatest(k.sd_from, date '2026-12-02'), 'to', k.sd_to,
        'heard', jsonb_build_object('n', coalesce((select f.n from f where f.heard0), 0), 'back', coalesce((select f.back from f where f.heard0), 0)),
        'quiet', jsonb_build_object('n', coalesce((select f.n from f where not f.heard0), 0), 'back', coalesce((select f.back from f where not f.heard0), 0)))
        from k
    ),
    'weeks', (
      select jsonb_agg(jsonb_build_object('to', z.d_to, 'old', z.old, 'new', z.new, 'core', z.core) order by z.d_to)
        from (
          select w.d_to, count(wu.days) filter (where not wu.is_new) as old, count(wu.days) filter (where wu.is_new) as new, count(wu.days) filter (where wu.days >= 3) as core
            from w left join wu on wu.d_to = w.d_to group by w.d_to
        ) z
    ),
    'leave', (
      select jsonb_build_object('from', k.sd_from, 'to', k.sd_to, 'n', count(c.span),
        'day0', count(*) filter (where c.span <= 0), 'week', count(*) filter (where c.span between 1 and 6),
        'stay', count(*) filter (where c.span >= 7), 'twoWeeks', count(*) filter (where c.span >= 14))
        from k left join c on true group by k.sd_from, k.sd_to
    )
  );
$$;
revoke all on function public.admin_stay() from public, anon, authenticated;
grant execute on function public.admin_stay() to service_role;
