-- 이번 주 리포트 '깊게 보기'가 최근 3주 기사 제목에서 검색어를 찾는다(pipeline/src/report-deep.ts pickItems, title ilike '%검색어%').
-- 색인이 없으면 items 전체를 훑어 검색어 하나에 2.4초(운영 2026-12-01 explain, 9.5만 줄), 몇 개가 겹치면 API 8초 제한에 끊긴다.
-- 제목 trigram 색인(GIN). DB 문자 분류가 en_US.UTF-8이라 한글도 trigram이 된다. 크기는 제목 7.5MB의 몇 배(수십 MB 안). 만드는 동안 items 쓰기가 몇 초 멈춘다(수집 06:00·15:00을 피해 적용).

create extension if not exists pg_trgm with schema extensions;
create index if not exists items_title_trgm_idx on public.items using gin (title extensions.gin_trgm_ops);
