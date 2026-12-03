-- 핫부스터 다듬기(2026-12-03 사용자):
-- 1) 리포트는 처음 들어오자마자 뜨면 어리둥절하니 두 번째부터('리포트탭도 두번이상 들어왔을때로'). 탭을 오가며 바로 두 번 세지 않게
--    KST 날짜·오전/오후마다 한 번으로 센다(packages/core/src/plans.ts BOOST_REPORT_VISITS·halfDayKey). booster_signals에 센 횟수와 마지막으로 센 때
-- 2) 2시간 안에 결제하지 않고 계속 쓰면 3일(BOOST_AGAIN_DAYS, 처음 7일에서 사용자가 3일로) 뒤 다시 쓸 때 한 번 더 띄운다('결제 안 하고 계속 쓸 때도 가끔씩').
--    한 사람 한 줄은 그대로, 다시 띄울 때 reason·created_at을 그때 것으로 바꾸고 expires_at을 비운 뒤 offers를 하나 올린다(몇 번째 권유인지)
-- 이미 대상이 된 줄은 그대로 둔다. 웹은 서버(service role)로만 읽고 쓴다(apps/web/lib/server/booster.ts).

alter table public.boosters add column if not exists offers int not null default 1;

alter table public.booster_signals
  add column if not exists report_visits int not null default 0,
  add column if not exists report_slot text;
