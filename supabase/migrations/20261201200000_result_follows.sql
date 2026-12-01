-- 결과 알림 신청(2026-12-01 사용자: '실제로 그 뉴스 기사가 수집되면 알림 보내야 해. 이번 주 일정 리서치에서도 결과 알림 받기 같은 기능 추가되어서
-- 일정이 지나고 결과가 나온 걸 수집해서 보내 줘야 하고'). 바로 알림은 Premium만(사용자 결정, Free는 다음 브리핑에서 먼저 보여 준다).
-- - kind 'event': 이번 주 리포트 일정 하나(start_date 주의 report_outlooks.data.events[event_idx]). 결과는 일정마다 한 번 찾고(report_outlooks.data.results)
--   신청한 사람에게 보낸다. 딥리서치가 있는 일정은 Premium 모두 자동으로 받고(사용자 결정 '자동 유지 + 끌 수 있게') active=false 줄이 '끔'이다.
--   딥리서치가 없는 일정은 active=true 줄이 있는 사람만 받고, 그 줄이 하나라도 있으면 결과를 찾는다.
-- - kind 'watch': 오늘의 이슈 분석 '다음에 확인할 것' 한 줄(그날 briefing_insights의 확인거리 글). since_at~until_at 사이에 결과 기사를 찾아
--   result에 적고 보낸다. 찾은 기록(keywords·seen·checked_at)도 이 줄에 둔다.
-- 찾고 보내기는 서버 스케줄러 작업 report_result(1시간마다, 밤에도, pipeline/src/report-result.ts). 웹은 서버(service role)로만 읽고 쓴다.

create table public.result_follows (
  id           bigserial primary key,
  user_id      uuid not null references public.profiles on delete cascade,
  kind         text not null check (kind in ('event', 'watch')),
  start_date   date,
  event_idx    int,
  insight_date date,
  slot         text check (slot in ('am', 'pm')),
  flow_idx     int,
  text         text,
  due          date,
  active       boolean not null default true,
  since_at     timestamptz,
  until_at     timestamptz,
  keywords     text[],
  seen         text[] not null default '{}',
  checked_at   timestamptz,
  result       jsonb,
  pushed_at    timestamptz,
  created_at   timestamptz not null default now(),
  constraint result_follows_shape check (
    (kind = 'event' and start_date is not null and event_idx is not null)
    or (kind = 'watch' and insight_date is not null and slot is not null and flow_idx is not null and text is not null and since_at is not null and until_at is not null)
  )
);

create unique index result_follows_event_key on public.result_follows (user_id, start_date, event_idx) where kind = 'event';
create unique index result_follows_watch_key on public.result_follows (user_id, insight_date, slot, flow_idx, text) where kind = 'watch';
-- 찾을 확인거리(아직 결과·알림 없음)
create index result_follows_watch_todo on public.result_follows (until_at) where kind = 'watch' and active and result is null;
create index result_follows_event_start on public.result_follows (start_date) where kind = 'event';

alter table public.result_follows enable row level security;
