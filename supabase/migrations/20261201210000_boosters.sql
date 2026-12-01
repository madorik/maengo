-- 핫부스터(2026-12-01 사용자: '원가에 50% 할인 핫부스터 기능 넣자'). 구독한 적 없는 Free가 브리핑을 3번 넘게 들었거나 결제 페이지에 두 번 왔거나
-- 리포트에 들어오면 '2시간 동안 67% 할인'을 한 사람에게 한 번 보여 준다(apps/web/lib/server/booster.ts, 규칙 packages/core/src/plans.ts BOOST_*).
-- reason(띄운 까닭)에 맞춰 팝업 문장이 바뀐다(apps/web/components/premium/BoosterPopup.tsx).
-- - boosters: 한 사람 한 줄. 띄울 까닭이 생기면 줄을 넣고(expires_at 없음), 처음 보여 줄 때 expires_at = 그때 + 2시간(core/plans BOOST_HOURS). 지나면 다시 안 뜬다
-- - booster_signals: 띄우기 전까지 센 것(결제 페이지에 온 횟수). 듣기는 reads.listened_at으로 센다
-- 웹은 서버(service role)로만 읽고 쓴다.

create table public.boosters (
  user_id       uuid primary key references public.profiles on delete cascade,
  reason        text not null check (reason in ('listen', 'premium_visit', 'report')),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz,
  purchased_at  timestamptz
);
alter table public.boosters enable row level security;

create table public.booster_signals (
  user_id         uuid primary key references public.profiles on delete cascade,
  premium_visits  int not null default 0,
  updated_at      timestamptz not null default now()
);
alter table public.booster_signals enable row level security;
