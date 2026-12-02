-- 경제 능력치 6가지와 출퇴근 도장(2026-12-02 사용자 '습관처럼 들을 때마다 성취감·보상심리', 시안 캔버스 '맹고 성취·보상 시안').
-- abilities: 사람마다 지금 점수(100점 만점, 처음 30, 최저 10), 지난주 점수(점선), 처음 기록한 날(없으면 '자라나는 새싹'), 정산을 마친 날·주.
-- ability_log: 점수를 바꾼 일 하나하나. key가 같은 일은 한 번만 센다(같은 날 출근 도장 'stamp:2026-12-02:am', 들은 소식 'listen:123',
--   빠진 평일 'miss:2026-12-01', 월요일 정산 'week:2026-11-30:listen' 등). 월요일 정산은 읽음·들음 기록(14일 뒤 지워짐) 대신 이 표로 센다.
-- 점수 계산은 ability_apply 한 곳에서 줄을 잠그고 한다(동시에 들어와도 점수를 잃지 않게). 같은 규칙이 packages/core/src/abilities.ts applyRaw에도 있다.
-- 시즌(같은 날 사용자 '시즌제로, 분기 시작일마다 초기화'): abilities.season이 지금 분기('2026-Q4')와 다르면 웹이 지난 시즌을 ability_seasons에 남기고
--   점수·처음 기록한 날·정산을 처음으로 돌린다(packages/core/src/abilities.ts seasonOf). 랭킹은 나중에 ability_seasons로.
-- 웹 서버(service role)로만 읽고 쓴다.

create table public.abilities (
  user_id       uuid primary key references public.profiles on delete cascade,
  scores        jsonb not null default '{"listen":30,"read":30,"analyze":30,"insight":30,"foresee":30,"endure":30}'::jsonb,
  last_week     jsonb,
  started_on    date,
  settled_day   date,
  settled_week  date,
  season        text,
  updated_at    timestamptz not null default now()
);

alter table public.abilities enable row level security;

-- 지난 시즌 기록(시즌이 바뀔 때 한 줄). 나중에 랭킹·지난 시즌 등급 보이기에 쓴다
create table public.ability_seasons (
  user_id     uuid not null references public.profiles on delete cascade,
  season      text not null,
  scores      jsonb not null,
  tier        text not null,
  started_on  date,
  closed_at   timestamptz not null default now(),
  primary key (user_id, season)
);

create index ability_seasons_season on public.ability_seasons (season);

alter table public.ability_seasons enable row level security;

create table public.ability_log (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  key         text not null,
  ability     text not null check (ability in ('listen', 'read', 'analyze', 'insight', 'foresee', 'endure')),
  raw         numeric(6, 2) not null,
  applied     numeric(6, 2) not null,
  week        date not null,
  topic       text,
  created_at  timestamptz not null default now(),
  unique (user_id, key)
);

create index ability_log_user_week on public.ability_log (user_id, week);

alter table public.ability_log enable row level security;

-- p_items: [{ key, ability, raw, week, cap?: boolean(기본 true), topic? }]
-- 돌려줌: { scores, items: [{ key, applied }] } — 이미 센 key는 applied null
create or replace function public.ability_apply(p_user uuid, p_items jsonb, p_today date)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  it jsonb;
  s jsonb;
  k text;
  ab text;
  wk date;
  r numeric;
  cur numeric;
  allowed numeric;
  gained numeric;
  up numeric;
  outs jsonb := '[]'::jsonb;
begin
  insert into abilities (user_id) values (p_user) on conflict (user_id) do nothing;
  select scores into s from abilities where user_id = p_user for update;

  for it in select * from jsonb_array_elements(p_items) loop
    k := it->>'key';
    ab := it->>'ability';
    r := (it->>'raw')::numeric;
    wk := (it->>'week')::date;
    if exists (select 1 from ability_log where user_id = p_user and key = k) then
      outs := outs || jsonb_build_object('key', k, 'applied', null);
      continue;
    end if;
    cur := coalesce((s->>ab)::numeric, 30);
    if r > 0 then
      allowed := r;
      if coalesce((it->>'cap')::boolean, true) then
        select coalesce(sum(l.raw), 0) into gained
          from ability_log l
         where l.user_id = p_user and l.ability = ab and l.week = wk and l.raw > 0 and l.key not like 'week:%';
        allowed := greatest(0, least(r, 10 - gained));
      end if;
      if cur >= 70 then up := allowed / 2;
      elsif cur + allowed <= 70 then up := allowed;
      else up := (70 - cur) + (cur + allowed - 70) / 2;
      end if;
      up := least(100 - cur, up);
    else
      up := least(0, greatest(10, cur + r) - cur);
    end if;
    up := round(up, 2);
    s := jsonb_set(s, array[ab], to_jsonb(round(cur + up, 2)));
    insert into ability_log (user_id, key, ability, raw, applied, week, topic)
      values (p_user, k, ab, r, up, wk, it->>'topic');
    outs := outs || jsonb_build_object('key', k, 'applied', up);
  end loop;

  update abilities
     set scores = s, updated_at = now(), started_on = coalesce(started_on, p_today)
   where user_id = p_user;
  return jsonb_build_object('scores', s, 'items', outs);
end;
$$;

revoke all on function public.ability_apply(uuid, jsonb, date) from public, anon, authenticated;

-- 결과 맞히기(2026-12-02 사용자 '질문도 O / X 형태로'). 이번 주 리포트 일정마다 고른 것(report_outlooks.data.quiz의 질문).
-- 일정 날 전까지 바꿀 수 있고, 결과(report_outlooks.data.results)가 나오면 웹이 그 사람이 무언가 할 때 매겨(scored_at) 예지력 ±6.
create table public.quiz_picks (
  user_id     uuid not null references public.profiles on delete cascade,
  start_date  date not null,
  event_idx   int not null,
  pick        text not null check (pick in ('o', 'x')),
  created_at  timestamptz not null default now(),
  scored_at   timestamptz,
  correct     boolean,
  primary key (user_id, start_date, event_idx)
);

create index quiz_picks_unscored on public.quiz_picks (user_id) where scored_at is null;

alter table public.quiz_picks enable row level security;
