-- 받은 알림 목록(2026-12-02 사용자: '종 모양 넣어줘, 내가 받은 알림 목록에서 다시 볼 수 있게해줘').
-- 서버가 회원에게 앱 푸시를 보내면(pipeline/src/lib/push.ts pushToUser, 한 기기라도 보냈을 때) 한 줄 남긴다:
-- 출퇴근 브리핑, 이번 주 리포트, 결과 알림(일정·확인거리), 체험 끝 알림. 관리자용 알림(결제 소식)은 남기지 않는다(웹 쪽 pushToUser).
-- 웹은 위쪽 종(안 읽은 것이 있으면 점)과 /notifications 화면에서 보여 주고, 화면을 열면 모두 읽은 것으로 한다. 30일 지난 줄은 보낼 때 지운다.
-- 웹·파이프라인 모두 서버(service role)로만 읽고 쓴다.

create table public.notifications (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  title       text not null,
  body        text not null default '',
  path        text,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);

create index notifications_user_recent on public.notifications (user_id, created_at desc);
create index notifications_user_unread on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
