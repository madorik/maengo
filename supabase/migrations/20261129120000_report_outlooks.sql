-- 이번 주 리포트(2026-11-29 사용자: '주간 리포트는 의미가 없을 것 같다, 지난 거 봐서 뭐해? 이번 주에 어떤 이슈들이 있을지 미리 알려 주는 거', 이름 '이번 주 리포트').
-- 그 주의 일정·정리는 모든 회원이 같아서 주마다 한 번만 AI로 만들어 여기 둔다(pipeline/src/reports.ts buildOutlook, 모양은 packages/core/src/outlook.ts Outlook).
-- 회원마다의 리포트(reports.data v2)에는 Free 맛보기로 고른 일정 번호와 Premium의 '내 관심사에 닿는 것'만 담고, 일정·정리는 이 표에서 읽는다.
-- 서버 키로만 읽고 쓴다(reports 표처럼 정책 없음). 코드보다 먼저 적용한다(없으면 이번 주 리포트를 못 만들어 아침 작업이 실패로 남고 다음 날 다시 한다).

create table if not exists public.report_outlooks (
  start_date date primary key,              -- 그 주 월요일(KST)
  data       jsonb not null,                -- 일정·정리(Outlook)
  created_at timestamptz not null default now()
);
alter table public.report_outlooks enable row level security;
