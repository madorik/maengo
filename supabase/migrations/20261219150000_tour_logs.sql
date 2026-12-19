-- 가입 직후 기능 안내 기록(2026-12-19 온보딩 점검 7번 → 사용자 '안내 기록 DB에 남기는 것도 진행해').
-- 안내 단계·끝남은 GA4(tour_step·tour_end)에만 있어 DB 숫자(첫 듣기까지 시간·알림 등록·다음 날 다시 옴)와 한 곳에서 못 봤다.
-- 점검에서 가장 필요했는데 없던 숫자가 '안내를 끝까지 한 사람 비율'과 '어느 카드에서 나갔는지'다(12-24 뒤 안내 줄이기 L3를 숫자로 정한다).
-- 회원마다 한 줄, 처음 본 안내만(끝낸 뒤 다른 기기에서 다시 봐도 그대로). 개인 내용은 없다(카드 번호·답만).
-- 14일만 둔다(maengo-retention-14d): 새 안내가 시작할 때 14일 지난 줄을 함수가 같이 지운다. 내부 계정도 남기고 셀 때 internal_users로 뺀다.
-- 남기는 곳: components/today/FeatureTour.tsx → app/api/tour(lib/tour-log.ts 검사) → note_tour

create table if not exists public.tour_logs (
  user_id    uuid primary key references public.profiles on delete cascade,
  started_at timestamptz not null default now(),
  platform   text not null default 'web' check (platform in ('android', 'ios', 'web')),
  steps      smallint not null check (steps between 1 and 12),          -- 그때 카드 수(알림을 켰거나 물을 수 없는 기기는 하나 적고, 분석 전이면 이슈 시트 카드가 빠진다)
  last_step  smallint not null default 1 check (last_step between 1 and 12), -- 가장 멀리 본 카드(1부터)
  listened   boolean not null default false,                             -- 첫 카드 '지금 들어 보기'를 눌렀는지
  push       text check (push in ('on', 'later', 'fail')),               -- 알림 묻기 카드 답(못 봤거나 답 전이면 null)
  ended_at   timestamptz,                                                -- 끝낸 때(앱을 닫아 끝나지 않았으면 null)
  how        text check (how in ('done', 'skip'))                        -- done 끝까지(시작하기) · skip 바로 써 보기·Esc
);
create index if not exists tour_logs_started_at_idx on public.tour_logs (started_at);
alter table public.tour_logs enable row level security;
revoke all on table public.tour_logs from anon, authenticated;
grant select, insert, update, delete on table public.tour_logs to service_role;

-- p_kind: step(그 카드를 봄, p_step·p_steps) · listen(지금 들어 보기) · push(알림 답 p_value) · end(끝냄 p_value, p_step 마지막 카드)
create or replace function public.note_tour(p_user uuid, p_kind text, p_step int default null, p_steps int default null, p_value text default null, p_platform text default 'web')
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_kind = 'step' then
    insert into public.tour_logs as t (user_id, platform, steps, last_step)
    values (p_user, p_platform, p_steps, p_step)
    on conflict (user_id) do update
      set last_step = greatest(t.last_step, excluded.last_step), steps = excluded.steps
      where t.ended_at is null;
    if p_step = 1 then
      delete from public.tour_logs where started_at < now() - interval '14 days';
    end if;
  elsif p_kind = 'listen' then
    update public.tour_logs set listened = true where user_id = p_user and ended_at is null;
  elsif p_kind = 'push' then
    update public.tour_logs set push = p_value where user_id = p_user and ended_at is null;
  elsif p_kind = 'end' then
    update public.tour_logs
       set ended_at = now(), how = p_value, last_step = greatest(last_step, coalesce(p_step, last_step))
     where user_id = p_user and ended_at is null;
  end if;
end $$;
revoke execute on function public.note_tour(uuid, text, int, int, text, text) from public, anon, authenticated;
grant execute on function public.note_tour(uuid, text, int, int, text, text) to service_role;
