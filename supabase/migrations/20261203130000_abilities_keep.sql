-- 경제 능력치 시즌 없애기와 점수 균형(2026-12-03 사용자 '시즌제로 하지 말자 … 능력치 증가와 패널티를 잘 섞어서 계속 유지될 수 있게').
-- - 시즌(분기마다 30점으로 초기화)을 없앴다. abilities.season·ability_seasons는 더는 쓰지 않는다(비어 있거나 '2027-Q1'뿐이라 그대로 둔다).
-- - 오르는 점수 절반은 70점→80점부터(유지비가 위쪽을 붙잡으니 골드에 닿을 수 있게).
-- - 월요일 유지비: 항목에 keep(비율)이 있으면 그때 점수에서 30점 위 부분 × 비율을 뺀다(웹은 0.08, packages/core/src/abilities.ts KEEP_RATE·keepCost).
--   여러 주를 한꺼번에 정산해도 주마다 그때 점수로 계산되게 함수 안에서 계산한다.
-- 같은 규칙이 packages/core/src/abilities.ts applyRaw에도 있다. 이 함수는 예전 항목(keep 없음)도 그대로 받는다.
-- - 골드 지키기(같은 날 사용자 '걸리는 부분까지 권장 방향으로'): 한 번 골드 맹고가 되면 모두 70·예지력 75 밑으로 갈 때까지 골드.
--   지금 골드로 지켜지고 있는지를 abilities.gold에 둔다(웹이 점수를 넣을 때마다 맞춘다, packages/core/src/abilities.ts goldHeld).

alter table public.abilities add column if not exists gold boolean not null default false;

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
    -- 월요일 유지비(keep): 지금 점수에서 30점 위 부분의 keep 비율만큼 뺀다(packages/core/src/abilities.ts keepCost)
    if it ? 'keep' then
      r := -round(greatest(cur - 30, 0) * (it->>'keep')::numeric, 2);
    end if;
    if r > 0 then
      allowed := r;
      if coalesce((it->>'cap')::boolean, true) then
        select coalesce(sum(l.raw), 0) into gained
          from ability_log l
         where l.user_id = p_user and l.ability = ab and l.week = wk and l.raw > 0 and l.key not like 'week:%';
        allowed := greatest(0, least(r, 10 - gained));
      end if;
      if cur >= 80 then up := allowed / 2;
      elsif cur + allowed <= 80 then up := allowed;
      else up := (80 - cur) + (cur + allowed - 80) / 2;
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
