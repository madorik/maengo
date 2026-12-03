-- 관리자 통계 개편(20261203210000_admin_tabs_v2.sql)이 쓰는 인덱스(2026-12-03 사용자: '성능 괜찮은지 확인도 하면서 해. 인덱스 필요하면 추가하고').
-- 운영의 약 100배 합성 데이터(회원 5,000명)로 로컬에서 재어 꼭 필요한 것만 넣었다. 잰 값은 맹고-문서/관리자-요약.md '2026-12-03 개편'.
--
-- 1. 출퇴근 도장: ability_log는 읽기·듣기마다 줄이 생겨(8주 보관) 회원 5,000명이면 70만 줄인데, 도장(stamp:<날짜>:am|pm)은 그중 일부다.
--    관리자 기능 탭(도장 찍은 사람)과 회원 탭(등급용 최근 14일 도장 날짜)이 created_at 범위로 도장만 읽는다. 부분 인덱스라 작다.
--    apps/web/lib/server/abilities.ts stampDaysOf(사람 하나, user_id로 찾음)는 이 인덱스를 쓰지 않는다.
create index if not exists ability_log_stamp_at on public.ability_log (created_at) where key like 'stamp:%';

-- 2. 오늘의 이슈 분석: 한 줄에 약 3KB jsonb라 '흐름이 있는지·상세를 열었는지'를 보려면 본문을 풀어야 한다(30일 6만 줄이면 0.3초).
--    조건을 미리 건 부분 인덱스로 날짜·사람만 읽는다(인덱스만 읽는 스캔). 식은 admin_features·snapshot_daily_stats와 글자까지 같아야 쓰인다.
create index if not exists briefing_insights_made on public.briefing_insights (date, user_id)
  where jsonb_array_length(coalesce(data->'flows', '[]'::jsonb)) > 0;
create index if not exists briefing_insights_opened on public.briefing_insights (date, user_id)
  where jsonb_array_length(coalesce(data->'marks'->'opened', '[]'::jsonb)) > 0;

-- 3. 출퇴근 배송: delivery_jobs는 지우지 않아 사람·날·출퇴근마다 쌓인다(회원 5,000명이면 1년 360만 줄). 기본 키가 (user_id, date, slot)이라
--    날짜로 모으는 관리자 기능 탭(알림 보냄·못 보냄)과 snapshot_daily_stats(그날 보낸 알림)가 매번 표 전체를 읽었다.
--    status를 고칠 때마다 이미 다른 인덱스(status, …)가 바뀌어 HOT 갱신이 안 되는 표라, 날짜 인덱스 하나를 더해도 쓰기 부담은 조금만 는다.
create index if not exists delivery_jobs_date on public.delivery_jobs (date);
