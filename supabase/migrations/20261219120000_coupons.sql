-- 쿠폰(2026-12-03 사용자: '프로모션 코드 발급 기능 추가하자, 할인 쿠폰도 발행하고 특정 이벤트를 달성하는 사람들한테 지급하는거야,
-- 예를 들어 스레드에 맹고 게시하고 50%할인 쿠폰 받기').
-- 2026-12-03 만들고 보류(브랜치 feat/promo-code), 2026-12-19 사용자 '내가 발급한 할인율 쿠폰 적용하면 할인된 금액으로 결제되게 하고싶어'로 살림.
-- 혜택(benefit, core/plans COUPON_BENEFITS): first_month_half 첫 달만 지금 가격의 50%, first_month_free 첫 달 무료(같은 날 '한달 무료 쿠폰이라던가 50% 쿠폰').
-- 처음 구독하는 사람은 첫 결제에 쓰고(use_for 'first'), 이미 스토어 구독 중인 사람은 다음 결제일을 미룬다(use_for 'extend': 한 달 무료 = 한 달, 50% = 15일,
-- 같은 날 '다음달 결제에 사용할수도있고 첫결제에 사용할수도있고' → '결제일 미루기' 고름). 미루기는 서버가 RevenueCat으로 한다(apps/web/lib/server/coupon.ts).
-- 결제는 스토어로만 되므로 쿠폰은 '스토어 할인으로 살 수 있는 자격'이다(apps/mobile/BILLING.md '쿠폰'):
--   안드로이드 = Play 혜택 coupon-half-1m(개발자가 대상을 정하는 혜택, 앱이 쿠폰 있는 사람에게만 그 혜택으로 결제),
--   아이폰 = App Store 오퍼 코드(애플은 처음 구독하는 사람에게 앱이 직접 할인을 붙이지 못하게 한다). 일회용 코드를 미리 받아 apple_offer_codes에 넣고 쿠폰마다 하나씩.
-- 결제 페이지에서 할인 코드(promo_codes)를 넣으면 쿠폰이 붙고 바로 그 할인 가격으로 결제한다(같은 날 사용자 '이벤트 페이지를 만드는건 아니야,
-- 프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야'). 관리자가 회원에게 직접 줄 수도 있다.
-- 웹은 서버(service role)로만 읽고 쓴다(apps/web/lib/server/coupon.ts, coupon-admin.ts).

-- 프로모션 = 쿠폰 한 종류
create table public.promos (
  id           text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  title        text not null,
  benefit      text not null check (benefit in ('first_month_half', 'first_month_free')),
  -- 받은 뒤 쓸 수 있는 날 수
  coupon_days  int not null default 7 check (coupon_days between 1 and 365),
  starts_at    timestamptz not null default now(),
  -- 발급 마감(비우면 끄기 전까지)
  ends_at      timestamptz,
  -- 발급할 최대 수(비우면 제한 없음)
  max_coupons  int check (max_coupons > 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
alter table public.promos enable row level security;

-- 할인 코드. max_uses 비움 = 여러 사람이 같이 쓰는 코드(한 사람 한 번), 1 = 한 사람에게 한 장
create table public.promo_codes (
  code        text primary key check (code ~ '^[A-Z0-9-]{4,32}$'),
  promo_id    text not null references public.promos on delete cascade,
  max_uses    int check (max_uses > 0),
  uses        int not null default 0,
  note        text,
  created_at  timestamptz not null default now()
);
alter table public.promo_codes enable row level security;
create index promo_codes_promo on public.promo_codes (promo_id);

-- 코드를 넣어 붙은 쿠폰. 한 사람은 프로모션마다 한 장. 쓰면 used_at, 관리자가 거두면 revoked_at
create table public.coupons (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles on delete cascade,
  promo_id    text not null references public.promos on delete cascade,
  source      text not null check (source in ('code', 'admin')),
  code        text,
  issued_at   timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  revoked_at  timestamptz,
  -- 어디에 쓰나: first(첫 결제 할인, 코드를 넣을 때 Free) / extend(코드를 넣을 때 스토어 구독 중 → 다음 결제일 미루기)
  use_for     text not null default 'first' check (use_for in ('first', 'extend')),
  -- extend: 미룬 날 수·때, 못 미뤘을 때 까닭(체험 중이면 첫 결제 뒤에 다시 한다)
  extend_days int,
  extended_at timestamptz,
  extend_error text,
  unique (user_id, promo_id)
);
alter table public.coupons enable row level security;
create index coupons_promo on public.coupons (promo_id);

-- App Store 오퍼 코드(일회용 18자리). apps/mobile/scripts/store/asc-coupon.mjs로 만들고 apps/web/scripts/apple-offer-codes.ts로 넣는다.
-- benefit은 오퍼 코드 묶음 열쇠(core/plans appleCouponOffer): first_month_half(₩1,900, 2026년)·first_month_half_2027(₩2,400, 가격 인상 뒤)·first_month_free
create table public.apple_offer_codes (
  code         text primary key,
  benefit      text not null,
  expires_on   date not null,
  coupon_id    uuid unique references public.coupons on delete set null,
  assigned_at  timestamptz,
  created_at   timestamptz not null default now()
);
alter table public.apple_offer_codes enable row level security;
create index apple_offer_codes_free on public.apple_offer_codes (benefit, expires_on) where coupon_id is null;

-- 쿠폰 한 장 주기. status: ok(새로 줌) / already(이미 받음) / ended(없음·꺼짐·기간 밖) / sold_out(다 나감)
create or replace function public.grant_coupon(p_user uuid, p_promo text, p_source text, p_code text default null)
returns table (status text, coupon_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  pr public.promos;
  n int;
  cid uuid;
begin
  -- 같은 프로모션은 한 번에 하나씩(남은 수를 세고 넣는 사이에 끼어들지 않게)
  select * into pr from public.promos p where p.id = p_promo for update;
  if not found or not pr.active or pr.starts_at > now() or (pr.ends_at is not null and pr.ends_at <= now()) then
    return query select 'ended'::text, null::uuid;
    return;
  end if;
  select c.id into cid from public.coupons c where c.user_id = p_user and c.promo_id = p_promo;
  if found then
    return query select 'already'::text, cid;
    return;
  end if;
  if pr.max_coupons is not null then
    select count(*) into n from public.coupons c where c.promo_id = p_promo;
    if n >= pr.max_coupons then
      return query select 'sold_out'::text, null::uuid;
      return;
    end if;
  end if;
  insert into public.coupons (user_id, promo_id, source, code, expires_at)
  values (p_user, p_promo, p_source, p_code, now() + make_interval(days => pr.coupon_days))
  returning id into cid;
  return query select 'ok'::text, cid;
end $$;

-- 할인 코드 입력. status: grant_coupon과 같고 not_found(없는 코드) / used_up(한 장짜리를 다른 사람이 씀)이 더 있다
create or replace function public.redeem_promo_code(p_user uuid, p_code text)
returns table (status text, coupon_id uuid, promo_id text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  pc public.promo_codes;
  g record;
begin
  select * into pc from public.promo_codes x where x.code = upper(regexp_replace(p_code, '\s', '', 'g')) for update;
  if not found then
    return query select 'not_found'::text, null::uuid, null::text;
    return;
  end if;
  if pc.max_uses is not null and pc.uses >= pc.max_uses then
    if exists (select 1 from public.coupons c where c.user_id = p_user and c.promo_id = pc.promo_id) then
      return query select 'already'::text, null::uuid, pc.promo_id;
    else
      return query select 'used_up'::text, null::uuid, pc.promo_id;
    end if;
    return;
  end if;
  select * into g from public.grant_coupon(p_user, pc.promo_id, 'code', pc.code);
  if g.status = 'ok' then
    update public.promo_codes x set uses = x.uses + 1 where x.code = pc.code;
  end if;
  return query select g.status::text, g.coupon_id::uuid, pc.promo_id;
end $$;

-- 쿠폰에 App Store 오퍼 코드 하나 붙이기(이미 붙었으면 그것, 그 묶음 열쇠와 함께: 12월에 붙은 ₩1,900 코드는 1월에도 그 가격). 남은 코드가 없으면 0줄
create or replace function public.take_apple_offer_code(p_coupon uuid, p_benefit text)
returns table (code text, benefit text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v text;
  b text;
begin
  select a.code, a.benefit into v, b from public.apple_offer_codes a where a.coupon_id = p_coupon;
  if found then
    return query select v, b;
    return;
  end if;
  select a.code into v from public.apple_offer_codes a
   where a.coupon_id is null and a.benefit = p_benefit and a.expires_on > (now() at time zone 'Asia/Seoul')::date
   order by a.expires_on, a.code
   limit 1
   for update skip locked;
  if not found then
    return;
  end if;
  update public.apple_offer_codes a set coupon_id = p_coupon, assigned_at = now() where a.code = v;
  return query select v, p_benefit;
exception when unique_violation then
  -- 같은 쿠폰으로 동시에 불렀다: 먼저 붙은 것
  return query select a.code, a.benefit from public.apple_offer_codes a where a.coupon_id = p_coupon;
end $$;

revoke all on function public.grant_coupon(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.redeem_promo_code(uuid, text) from public, anon, authenticated;
revoke all on function public.take_apple_offer_code(uuid, text) from public, anon, authenticated;
