-- 1분 긴급 브리핑(2026-12-09 사용자 '1번 1분 긴급 브리핑, 2번 종 알림에만 추가(옆엔 프리미엄 아이콘), 3번 띄워').
-- 장중 급변 알림(pipeline/src/breaking.ts)이 급변을 찾으면 통신사 기사로 앵커 원고를 써서 그날 줄(breaking_alerts)에 둔다(anchor: v·paragraphs·time·at, core/urgent.ts UrgentAnchor).
-- 음성은 웹이 여·남 목소리로 미리 만든다(apps/web/lib/server/urgent.ts). 줄은 14일 지나면 지운다(소식 보관과 같다, breaking.ts가 새 줄을 잡을 때).
-- Free가 미리 듣기를 끝까지 들으면 핫부스터를 띄운다: 까닭 'urgent'(apps/web/lib/server/booster.ts, 팝업 문장 components/premium/BoosterPopup.tsx).
-- 코드보다 먼저 넣는다(없으면 원고 저장이 실패해 지금처럼 제목 알림만 가고, 'urgent' 핫부스터 줄이 막혀 안 뜰 뿐이다).
-- 20261209150000_booster_revisit.sql 뒤에 넣는다(까닭 목록을 이어 받는다).

alter table public.breaking_alerts add column if not exists anchor jsonb;

alter table public.boosters drop constraint if exists boosters_reason_check;
alter table public.boosters add constraint boosters_reason_check check (reason in ('listen', 'premium_visit', 'report', 'trial_ended', 'revisit', 'urgent'));
