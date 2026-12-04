-- 장중 급변 알림(2026-12-04 사용자: '장중 속보알림은 따로 설정에 두자. 켜는 사람만 받을 수 있게' → '장중급변알림은 프리미엄 기능으로 하자').
-- 평일 장중(09:00~15:40 KST) 10분마다 통신사 제목에서 코스피·코스닥 사이드카·서킷브레이커·3% 넘는 급락·급등을 찾아,
-- 하루 한 번까지 Premium이면서 이 알림을 켠 사람에게 보낸다(AI 없이 통신사 제목 그대로, pipeline/src/breaking.ts).
-- 코드를 먼저 배포하고 그 뒤에 적용한다(예전 코드는 'breaking' 작업을 몰라 실패로 적는다). 웹은 이 칸을 따로 읽고 없으면 꺼짐으로 보며,
-- 파이프라인은 아래 작업 줄이 생겨야 돈다.

-- 켜고 끄기(설정 > 알림 > 장중 급변 알림). 기본은 꺼짐
alter table public.profiles add column if not exists breaking_push boolean not null default false;

-- 그날 보낸 급변 알림(하루 한 번: 날짜가 열쇠). 같은 사건을 두 번 보내지 않는다
create table if not exists public.breaking_alerts (
  date        date primary key,
  title       text not null,
  url         text not null,
  outlet      text,
  sent        integer not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.breaking_alerts enable row level security;

-- 스케줄러 작업(10분마다, 장이 아닌 때는 작업이 다음 평일 09:00으로 스스로 미룬다)
insert into public.scheduler_tasks (name, every_minutes, config, next_run_at)
values ('breaking', 10, '{}', now())
on conflict (name) do nothing;
