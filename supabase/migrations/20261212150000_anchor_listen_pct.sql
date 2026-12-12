-- 앵커 브리핑을 어디까지 들었는지(2026-12-12 듣기·읽기 점검 → 사용자 '모두 진행해' 2번).
-- anchor_listens는 '소리가 10초 넘게 남'만 있어 3분 원고 중 어디서 끊기는지 몰랐다(GA4로는 듣기 시작 129번 중 끝까지 27번, 약 21%).
-- pct: 그 브리핑에서 가장 멀리 간 자리(25·50·75·100, 10초 들음만이면 0). 예전 줄은 null(모름).
-- preview: Free 미리 듣기(첫머리 20~30초 파일)였는지. 미리 듣기 pct는 그 짧은 파일 기준이다.
-- 남기는 곳: app/api/anchor/heard(POST에 pct·preview), components/providers/AnchorProvider.tsx. 14일 보관은 그대로
alter table public.anchor_listens add column if not exists pct smallint check (pct between 0 and 100);
alter table public.anchor_listens add column if not exists preview boolean;
