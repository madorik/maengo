-- 브리핑 알림 시각 고정(2026-12-01 사용자: '출퇴근 시간 설정하는 기능은 빼버리자. 고정으로 보내고 알림 보내는 시간만 알려주는 정도로',
-- 아침 8시 10분·저녁 17시 10분). 코드의 BRIEFING_TIMES(packages/core/src/util/kst.ts)와 같은 값. 설정의 시간 고르기와 저장 동작은 뺐다.
-- 배송 줄(plan_deliveries)은 profiles 값을 읽으니 모두 이 값으로 맞추고 기본값도 바꾼다. 대기 중인 오늘 줄은 다음 배송 실행(1분마다)이 새 시각으로 맞춘다
-- (이미 지난 시각이 되면 그 자리에서 만들어 바로 보낸다). 코드를 먼저 배포하고 적용한다(예전 화면이 시각을 다시 바꾸지 않게).

update public.profiles set notify_at = '08:10', notify_at_pm = '17:10'
 where notify_at <> '08:10' or notify_at_pm <> '17:10';
alter table public.profiles alter column notify_at set default '08:10';
alter table public.profiles alter column notify_at_pm set default '17:10';
