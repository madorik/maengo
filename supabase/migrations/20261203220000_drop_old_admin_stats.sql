-- 옛 관리자 통계 함수 정리(2026-12-03 사용자 '안 쓰는 함수도 정리하고').
-- 관리자 개편(20261203210000_admin_tabs_v2.sql) 뒤 화면은 admin_overview·admin_members·admin_features·admin_sales만 부른다.
-- 요약·가입·활동·매출 탭이 부르던 아래 셋은 아무도 안 쓴다. 운영 탭이 쓰는 admin_stats_ops는 남긴다.
--
-- 적용 순서: **새 관리자 화면(웹)을 배포한 다음에** 적용한다. 그 전에 지우면 운영 중인 옛 화면의 요약·가입·매출 탭이 깨진다.
-- (운영 마이그레이션은 파일마다 db query --yes로 올리므로 이 파일만 배포 뒤에 따로 올린다.)
drop function if exists public.admin_stats_summary(date, date);
drop function if exists public.admin_stats_growth(date, date);
drop function if exists public.admin_stats_revenue(date, date);
