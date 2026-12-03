-- 알림을 눌러 들어온 것(2026-12-03 사용자: 관리자 통계 갈아엎기 3번 '알림 눌러 들어온 것 남기기').
-- 브리핑 알림 시각이 아침 8:10·오후 5:10으로 고정이라 알림 효과가 핵심인데, 알림을 눌러 들어왔는지(push_open)는 GA4에만 있어 DB로 셀 수 없었다.
-- 앱(lib/native/shell.ts go)·웹(components/AnalyticsSession.tsx)이 알림 경로(?from=push, 결과 알림은 ?from=result)로 들어오면
-- POST /api/push-open이 사람·한국 날짜·종류마다 한 줄 남긴다(같은 날 같은 종류를 여러 번 눌러도 한 줄).
-- kind: am·pm = 출퇴근 브리핑(/today, 그날 그 사람에게 마지막으로 보낸 delivery_jobs의 slot), report = 이번 주 리포트(/report),
--       other = 그 밖(결과 알림 등). 판단은 apps/web/lib/push-open.ts pushOpenKind.
-- 체험 끝 알림(/settings#plan)은 경로에 from이 없어 세지 않는다. 알림함(/notifications)에서 다시 누른 건 from=inbox라 세지 않는다.
-- 웹은 서버(service role)로만 쓴다. 내부 계정은 집계할 때 internal_users로 뺀다.

create table if not exists public.push_opens (
  user_id   uuid not null references auth.users on delete cascade,
  date      date not null,   -- 한국 날짜
  kind      text not null check (kind in ('am', 'pm', 'report', 'other')),
  platform  text not null check (platform in ('web', 'ios', 'android')),
  at        timestamptz not null default now(),
  primary key (user_id, date, kind)
);
create index if not exists push_opens_date_idx on public.push_opens (date);
alter table public.push_opens enable row level security;
revoke all on table public.push_opens from anon, authenticated;
grant select, insert, update, delete on table public.push_opens to service_role;
