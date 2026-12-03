-- 관리자 통계 함수 경계 사례 검사(2026-12-03 사용자 '데이터 정합성도 검증해').
-- scripts/check-admin-stats.sh가 빈 로컬 DB에 마이그레이션을 모두 올린 뒤 이 파일을 돌린다. 운영 DB에서 돌리지 않는다(데이터를 넣는다).
-- 오늘(한국 날짜 t)을 기준으로 손으로 넣은 회원·기록과 기대값을 견준다. 마지막 줄이 '실패 0'이어야 한다.
--
-- 사람(실사용 8 + 내부 4)
--   U1 a1  t−3 23:59:30 가입(한국 자정 직전), t−3 23:59:59 읽음, t−2 00:00:10 들음(다음 날 들음), t−2 iOS 접속, 알림 켬, 도장 t−14·t−13·t
--   U2 a2  t−2 00:00:00 가입(자정 정각), 그 뒤 아무것도 안 함, 핫부스터 t−1
--   U7 a7  t−30 가입(애플), t−10 체험 → t−3 유료 3,900원(전환), t 안드로이드·t−8 접속, 골드(72점·예지력 76)
--   U8 a8  t−30 가입(애플), t−2 유료 3,900원을 t−1에 환불, t−1 웹 접속, test_store 결제 1,000원
--   U9 a9  t−5 가입, t−1 09:00 체험(Play) → 09:30 취소 예약 → 12:00 되돌림, 체험 끝 t+6
--   U10 aa t−5 가입, t−2 10:00 체험(App Store) → 10:05 취소(UNSUBSCRIBE) → t−1 취소(BILLING_ERROR) 한 번 더, 해지 예약 중(끝 t+5)
--   U11 ab t−20 가입, t−19 접속. 들음 기록은 지워졌고 daily_stats(t−19).d1.listened = 1로 남아 있다
--   U12 ac t−18 가입. 다음 날 기록도 daily_stats도 없다(→ 다음 날 들음 null)
--   내부: b3 internal_accounts, b4 example.com, b5 이메일 로그인, b6 샌드박스 결제. 모두 t−3 가입, t 접속, t−2 들음, t−1 알림 보냄
-- 로그인 전 방문자: t−2 3명(웹·웹·iOS), t−1 2명(Android·웹), t 1명(웹). 첫 기록이 t−2라 그 앞은 null
-- 비용: Gemini 요약 t−1 23:59:59 $0.10, t 00:00:00 $0.20, Google TTS t $0.50·200만 자(비용에서 빠짐)
-- daily_stats: t−19(active 7, d1 1/1/1), t−15(reads 2, listens 3), t−14(reads 5, listens 4). t−16은 없음

set client_min_messages = warning;

create temp table ctx as select (now() at time zone 'Asia/Seoul')::date as t;
create temp table chk (ord serial, name text, want text, got text);

do $$
declare
  t date := (select ctx.t from ctx);
begin
  truncate public.daily_stats;
  delete from public.internal_accounts;

  insert into auth.users (id, email, raw_app_meta_data, created_at) values
    ('00000000-0000-0000-0000-0000000000a1', 'a1@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000a2', 'a2@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000a7', 'a7@check.test', '{"provider":"apple"}', now()),
    ('00000000-0000-0000-0000-0000000000a8', 'a8@check.test', '{"provider":"apple"}', now()),
    ('00000000-0000-0000-0000-0000000000a9', 'a9@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000aa', 'aa@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000ab', 'ab@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000ac', 'ac@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000b3', 'b3@check.test', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000b4', 'b4@example.com', '{"provider":"google"}', now()),
    ('00000000-0000-0000-0000-0000000000b5', 'b5@check.test', '{"provider":"email"}', now()),
    ('00000000-0000-0000-0000-0000000000b6', 'b6@check.test', '{"provider":"google"}', now());
  insert into public.internal_accounts (user_id, note) values ('00000000-0000-0000-0000-0000000000b3', '검사');

  -- 가입 시각(한국 시간)과 알림 켬
  update public.profiles set push_enabled = false;
  update public.profiles p set created_at = x.at, push_enabled = x.push from (values
    ('00000000-0000-0000-0000-0000000000a1'::uuid, (t - 3 + time '23:59:30') at time zone 'Asia/Seoul', true),
    ('00000000-0000-0000-0000-0000000000a2'::uuid, (t - 2 + time '00:00:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000a7'::uuid, (t - 30 + time '12:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000a8'::uuid, (t - 30 + time '13:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000a9'::uuid, (t - 5 + time '09:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000aa'::uuid, (t - 5 + time '10:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000ab'::uuid, (t - 20 + time '10:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000ac'::uuid, (t - 18 + time '10:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000b3'::uuid, (t - 3 + time '12:00') at time zone 'Asia/Seoul', true),
    ('00000000-0000-0000-0000-0000000000b4'::uuid, (t - 3 + time '12:00') at time zone 'Asia/Seoul', true),
    ('00000000-0000-0000-0000-0000000000b5'::uuid, (t - 3 + time '12:00') at time zone 'Asia/Seoul', true),
    ('00000000-0000-0000-0000-0000000000b6'::uuid, (t - 3 + time '12:00') at time zone 'Asia/Seoul', true)
  ) x(id, at, push) where p.id = x.id;

  insert into public.clusters (id) values (990001), (990002) on conflict do nothing;
  insert into public.reads (user_id, cluster_id, read_at, listened_at) values
    ('00000000-0000-0000-0000-0000000000a1', 990001, (t - 3 + time '23:59:59') at time zone 'Asia/Seoul', null),
    ('00000000-0000-0000-0000-0000000000a1', 990002, null, (t - 2 + time '00:00:10') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000b3', 990002, null, (t - 2 + time '08:00') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000b4', 990002, null, (t - 2 + time '08:00') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000b5', 990002, null, (t - 2 + time '08:00') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000b6', 990002, null, (t - 2 + time '08:00') at time zone 'Asia/Seoul');

  insert into public.visits (user_id, date, platform) values
    ('00000000-0000-0000-0000-0000000000a1', t - 2, 'ios'),
    ('00000000-0000-0000-0000-0000000000a7', t, 'android'),
    ('00000000-0000-0000-0000-0000000000a7', t - 8, 'android'),
    ('00000000-0000-0000-0000-0000000000a8', t - 1, 'web'),
    ('00000000-0000-0000-0000-0000000000ab', t - 19, 'ios'),
    ('00000000-0000-0000-0000-0000000000b3', t, 'ios'),
    ('00000000-0000-0000-0000-0000000000b4', t, 'ios'),
    ('00000000-0000-0000-0000-0000000000b5', t, 'ios'),
    ('00000000-0000-0000-0000-0000000000b6', t, 'ios');

  insert into public.guest_visits (date, visitor, platform) values
    (t - 2, 'g1', 'web'), (t - 2, 'g2', 'web'), (t - 2, 'g3', 'ios'),
    (t - 1, 'g4', 'android'), (t - 1, 'g5', 'web'),
    (t, 'g6', 'web');

  insert into public.usage_log (at, provider, kind, user_id, units, est_usd) values
    ((t - 1 + time '23:59:59') at time zone 'Asia/Seoul', 'gemini', 'summary', null, 1, 0.10),
    ((t + time '00:00:00') at time zone 'Asia/Seoul', 'gemini', 'summary', null, 1, 0.20),
    ((t + time '01:00') at time zone 'Asia/Seoul', 'google', 'tts', null, 2000000, 0.50),
    ((t + time '01:00') at time zone 'Asia/Seoul', 'maengo', 'ask', '00000000-0000-0000-0000-0000000000b3', 1, 0);

  insert into public.purchases (user_id, store, transaction_id, product_id, kind, purchased_at, expires_at, price, currency, price_usd, sandbox, refunded_at, source, period_type) values
    ('00000000-0000-0000-0000-0000000000a7', 'app_store', 'chk-1', 'maengo_premium_monthly', 'subscription', (t - 10 + time '10:00') at time zone 'Asia/Seoul', (t - 3 + time '10:00') at time zone 'Asia/Seoul', 0, 'KRW', 0, false, null, 'check', 'trial'),
    ('00000000-0000-0000-0000-0000000000a7', 'app_store', 'chk-2', 'maengo_premium_monthly', 'subscription', (t - 3 + time '10:00') at time zone 'Asia/Seoul', (t + 27 + time '10:00') at time zone 'Asia/Seoul', 3900, 'KRW', 2.79, false, null, 'check', 'normal'),
    ('00000000-0000-0000-0000-0000000000a8', 'app_store', 'chk-3', 'maengo_premium_monthly', 'subscription', (t - 2 + time '10:00') at time zone 'Asia/Seoul', (t + 28 + time '10:00') at time zone 'Asia/Seoul', 3900, 'KRW', 2.79, false, (t - 1 + time '10:00') at time zone 'Asia/Seoul', 'check', 'normal'),
    ('00000000-0000-0000-0000-0000000000a8', 'test_store', 'chk-4', 'maengo_pack_10', 'pack', (t - 2 + time '11:00') at time zone 'Asia/Seoul', null, 1000, 'KRW', 0.7, false, null, 'check', null),
    ('00000000-0000-0000-0000-0000000000a9', 'play_store', 'chk-5', 'maengo_premium_monthly', 'subscription', (t - 1 + time '09:00') at time zone 'Asia/Seoul', (t + 6 + time '09:00') at time zone 'Asia/Seoul', 0, 'KRW', 0, false, null, 'check', 'trial'),
    ('00000000-0000-0000-0000-0000000000aa', 'app_store', 'chk-6', 'maengo_premium_monthly', 'subscription', (t - 2 + time '10:00') at time zone 'Asia/Seoul', (t + 5 + time '10:00') at time zone 'Asia/Seoul', 0, 'KRW', 0, false, null, 'check', 'trial'),
    ('00000000-0000-0000-0000-0000000000b6', 'app_store', 'chk-7', 'maengo_premium_monthly', 'subscription', (t - 3 + time '10:00') at time zone 'Asia/Seoul', (t + 27 + time '10:00') at time zone 'Asia/Seoul', 3900, 'KRW', 2.79, true, null, 'check', 'normal');

  insert into public.billing_events (id, user_id, type, store, environment, event_at, payload) values
    ('chk-e1', '00000000-0000-0000-0000-0000000000a9', 'INITIAL_PURCHASE', 'play_store', 'PRODUCTION', (t - 1 + time '09:00') at time zone 'Asia/Seoul',
       jsonb_build_object('period_type', 'TRIAL', 'expiration_at_ms', (extract(epoch from (t + 6 + time '09:00') at time zone 'Asia/Seoul') * 1000)::bigint)),
    ('chk-e2', '00000000-0000-0000-0000-0000000000a9', 'CANCELLATION', 'play_store', 'PRODUCTION', (t - 1 + time '09:30') at time zone 'Asia/Seoul', '{"cancel_reason":"UNSUBSCRIBE"}'),
    ('chk-e3', '00000000-0000-0000-0000-0000000000a9', 'UNCANCELLATION', 'play_store', 'PRODUCTION', (t - 1 + time '12:00') at time zone 'Asia/Seoul', '{}'),
    ('chk-e4', '00000000-0000-0000-0000-0000000000aa', 'CANCELLATION', 'app_store', 'PRODUCTION', (t - 2 + time '10:05') at time zone 'Asia/Seoul', '{"cancel_reason":"UNSUBSCRIBE"}'),
    ('chk-e5', '00000000-0000-0000-0000-0000000000aa', 'CANCELLATION', 'app_store', 'PRODUCTION', (t - 1 + time '11:00') at time zone 'Asia/Seoul', '{"cancel_reason":"BILLING_ERROR"}'),
    ('chk-e6', '00000000-0000-0000-0000-0000000000b6', 'CANCELLATION', 'app_store', 'SANDBOX', (t - 1 + time '11:00') at time zone 'Asia/Seoul', '{"cancel_reason":"UNSUBSCRIBE"}');

  insert into public.subscriptions (user_id, store, status, current_period_end, cancel_at_period_end) values
    ('00000000-0000-0000-0000-0000000000a9', 'play', 'trial', (t + 6 + time '09:00') at time zone 'Asia/Seoul', false),
    ('00000000-0000-0000-0000-0000000000aa', 'app_store', 'trial', (t + 5 + time '10:00') at time zone 'Asia/Seoul', true),
    ('00000000-0000-0000-0000-0000000000b6', 'app_store', 'active', (t + 27 + time '10:00') at time zone 'Asia/Seoul', true);

  insert into public.delivery_jobs (user_id, date, build_at, notify_at, status, slot) values
    ('00000000-0000-0000-0000-0000000000a1', t - 1, now(), now(), 'sent', 'am'),
    ('00000000-0000-0000-0000-0000000000a1', t - 1, now(), now(), 'muted', 'pm'),
    ('00000000-0000-0000-0000-0000000000b3', t - 1, now(), now(), 'sent', 'am');
  insert into public.push_opens (user_id, date, kind, platform) values
    ('00000000-0000-0000-0000-0000000000a1', t - 1, 'am', 'ios'),
    ('00000000-0000-0000-0000-0000000000b3', t - 1, 'am', 'ios');

  insert into public.ability_log (user_id, key, ability, raw, applied, week, created_at) values
    ('00000000-0000-0000-0000-0000000000a1', 'stamp:' || (t - 14) || ':pm', 'endure', 2, 2, t - 14, (t - 14 + time '18:00') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000a1', 'stamp:' || (t - 13) || ':am', 'endure', 2, 2, t - 13, (t - 13 + time '08:00') at time zone 'Asia/Seoul'),
    ('00000000-0000-0000-0000-0000000000a1', 'stamp:' || t || ':am', 'endure', 2, 2, t, (t + time '08:00') at time zone 'Asia/Seoul');
  insert into public.abilities (user_id, scores, started_on, gold) values
    ('00000000-0000-0000-0000-0000000000a1', '{"listen":30.6,"read":31,"analyze":30,"insight":30,"foresee":30,"endure":34}', t - 13, false),
    ('00000000-0000-0000-0000-0000000000a7', '{"listen":72,"read":72,"analyze":72,"insight":72,"foresee":76,"endure":72}', t - 60, true),
    ('00000000-0000-0000-0000-0000000000b3', '{"listen":90,"read":90,"analyze":90,"insight":90,"foresee":90,"endure":90}', t - 60, true);

  insert into public.boosters (user_id, reason, created_at, expires_at) values
    ('00000000-0000-0000-0000-0000000000a2', 'listen', (t - 1 + time '10:00') at time zone 'Asia/Seoul', (t - 1 + time '12:00') at time zone 'Asia/Seoul');

  insert into public.daily_stats (date, data) values
    (t - 19, jsonb_build_object('v', 1, 'active', 7, 'd1', jsonb_build_object('base', 1, 'returned', 1, 'listened', 1))),
    (t - 15, jsonb_build_object('v', 1, 'active', 0, 'reads', 2, 'listens', 3)),
    (t - 14, jsonb_build_object('v', 1, 'active', 0, 'reads', 5, 'listens', 4));
end;
$$;

create temp table o as
select c.t,
  public.admin_overview(c.t - 6, c.t, c.t - 29, c.t - 25) as ov7,
  public.admin_overview(c.t - 3, c.t - 3, c.t - 32, c.t - 25) as ov_d3,
  public.admin_overview(c.t - 5, c.t - 3, c.t - 29, c.t - 25) as ov_early,
  public.admin_members(c.t - 6, c.t, c.t - 29) as mem,
  public.admin_features(c.t - 6, c.t) as f7,
  public.admin_features(c.t - 15, c.t) as f15,
  public.admin_features(c.t - 16, c.t) as f16,
  public.admin_features(c.t - 1, c.t - 1) as f1,
  public.admin_features(c.t - 3, c.t - 2) as f32,
  public.admin_sales(c.t - 6, c.t, c.t - 29) as s7,
  public.admin_sales(c.t - 1, c.t - 1, c.t - 30) as s1
from ctx c;

insert into chk (name, want, got)
select x.name, x.want, x.got from o cross join lateral (values
  -- 내부 계정
  ('내부 계정 4명(목록·example.com·이메일 로그인·샌드박스)', '4', (select count(*)::text from public.internal_users)),
  -- 한국 자정 경계
  ('t−3 가입은 23:59:30 한 사람만(자정 정각 가입은 t−2)', '1', o.ov_d3->'cur'->>'signups'),
  ('t−3 활동은 23:59:59 읽음 한 사람', '1', o.ov_d3->'cur'->>'active'),
  ('기간 t−3 읽음 1(23:59:59)', '1', (select f->>'count' from jsonb_array_elements(o.f32->'features') f where f->>'key' = 'read')),
  ('비용 t−1 = $0.10(23:59:59), t = $0.20(00:00:00)', '0.1000,0.2000',
     (select string_agg(round((x->>'usd')::numeric, 4)::text, ',' order by x->>'date') from jsonb_array_elements(o.s7->'cost'->'daily') x where (x->>'date')::date >= o.t - 1)),
  -- 한눈에 기간 값
  ('7일 로그인 전 방문자', '6', o.ov7->'cur'->>'guests'),
  ('로그인 전 방문자를 세기 전 기간은 null', null, o.ov_early->'cur'->>'guests'),
  ('세기 전 날의 날마다 방문자 null, 첫날 3', 'null,3', (select coalesce(x->>'guests', 'null') from jsonb_array_elements(o.ov7->'daily') x where (x->>'date')::date = o.t - 3) || ',' ||
                                                    (select x->>'guests' from jsonb_array_elements(o.ov7->'daily') x where (x->>'date')::date = o.t - 2)),
  ('7일 회원 방문(내부 빼고)', '3', o.ov7->'cur'->>'members'),
  ('7일 가입(내부 빼고)', '4', o.ov7->'cur'->>'signups'),
  ('7일 활동 회원', '3', o.ov7->'cur'->>'active'),
  ('7일 하루 평균 활동 4/7', '0.6', o.ov7->'cur'->>'dauAvg'),
  ('두 기간 연속(t−8 접속한 U7)', '1', o.ov7->'cur'->>'returning'),
  ('7일 체험 시작(첫 체험만, 샌드박스 빼고)', '2', o.ov7->'cur'->>'trials'),
  ('7일 취소 예약 사람(한 사람 두 번은 한 명, 샌드박스 빼고)', '2', o.ov7->'cur'->>'cancels'),
  ('7일 매출 원화(환불·test_store·샌드박스 빼고)', '3900', o.ov7->'cur'->>'krw'),
  ('7일 비용(google:tts 빼고)', '0.3000', round((o.ov7->'cur'->>'costUsd')::numeric, 4)::text),
  ('지금 유료·체험 중·해지 예약', '1,2,1', concat_ws(',', o.ov7->'now'->>'paying', o.ov7->'now'->>'trialing', o.ov7->'now'->>'cancelPending')),
  ('단계: 가입 4, 판단 4, 다시 옴 1, 들음 1', '4,4,1,1', concat_ws(',', o.ov7->'flow'->>'signups', o.ov7->'flow'->>'judged', o.ov7->'flow'->>'returned', o.ov7->'flow'->>'listened')),
  ('관찰: n 6, 들음 2(daily_stats로 메운 U11 포함), 다시 옴 2, 대기 0', '6,2,2,0',
     concat_ws(',', o.ov7->'watch'->>'n', o.ov7->'watch'->>'listened', o.ov7->'watch'->>'returned', o.ov7->'watch'->>'pending')),
  ('관찰 날별(최근 먼저)', concat_ws(';', (o.t - 2) || ':1:0', (o.t - 3) || ':1:1', (o.t - 5) || ':2:0', (o.t - 18) || ':1:0', (o.t - 20) || ':1:1'),
     (select string_agg((x->>'date') || ':' || (x->>'n') || ':' || (x->>'listened'), ';') from jsonb_array_elements(o.ov7->'watch'->'days') x)),
  ('지워진 날 활동은 daily_stats(t−19 = 7), 없는 날은 접속만(t−16 = 0)', '7,0',
     (select x->>'active' from jsonb_array_elements(o.ov7->'daily') x where (x->>'date')::date = o.t - 19) || ',' ||
     (select x->>'active' from jsonb_array_elements(o.ov7->'daily') x where (x->>'date')::date = o.t - 16)),
  -- 체험 목록
  ('체험 3건, 최근 먼저(Play·App Store·App Store)', 'play_store,app_store,app_store',
     (select string_agg(x->>'store', ',') from jsonb_array_elements(o.ov7->'trials') x)),
  ('U9: 취소했다가 되돌림, 첫 취소 이유', 'true,UNSUBSCRIBE', concat_ws(',', o.ov7->'trials'->0->>'uncanceled', o.ov7->'trials'->0->>'cancelReason')),
  ('U9: 첫 취소 시각 09:30', 'true', (((o.ov7->'trials'->0->>'cancelAt')::timestamptz = (o.t - 1 + time '09:30') at time zone 'Asia/Seoul'))::text),
  ('U9: 체험 끝은 웹훅 expiration_at_ms(t+6 09:00)', 'true', (((o.ov7->'trials'->0->>'endsAt')::timestamptz = (o.t + 6 + time '09:00') at time zone 'Asia/Seoul'))::text),
  ('U10: 취소 두 번 → 첫 것(UNSUBSCRIBE), 되돌림 아님', 'false,UNSUBSCRIBE', concat_ws(',', o.ov7->'trials'->1->>'uncanceled', o.ov7->'trials'->1->>'cancelReason')),
  ('U10: 체험 끝은 결제 줄 expires_at(웹훅 없음)', 'true', (((o.ov7->'trials'->1->>'endsAt')::timestamptz = (o.t + 5 + time '10:00') at time zone 'Asia/Seoul'))::text),
  ('U7: 체험 뒤 유료 전환, 취소 없음', 'true,null', concat_ws(',', o.ov7->'trials'->2->>'converted', coalesce(o.ov7->'trials'->2->>'cancelAt', 'null'))),
  -- 회원
  ('회원 가입 = 한눈에 가입', o.ov7->'cur'->>'signups', o.mem->>'signups'),
  ('전체 회원(내부 빼고)', '8', o.mem->>'total'),
  ('알림 켠 회원(내부 빼고)', '1', o.mem->>'pushOn'),
  ('가입 수단 구글·애플·그 밖', '6,2,0', concat_ws(',', o.mem->'providers'->>'google', o.mem->'providers'->>'apple', o.mem->'providers'->>'other')),
  ('로그인 전 플랫폼 웹·iOS·Android', '4,1,1', concat_ws(',', o.mem->'guestPlatforms'->>'web', o.mem->'guestPlatforms'->>'ios', o.mem->'guestPlatforms'->>'android')),
  ('회원 플랫폼 웹·iOS·Android(내부 빼고)', '1,1,1', concat_ws(',', o.mem->'memberPlatforms'->>'web', o.mem->'memberPlatforms'->>'ios', o.mem->'memberPlatforms'->>'android')),
  ('회원 상태 새로·계속·돌아옴·쉬는 중·떠남', '4,1,1,1,1', concat_ws(',', o.mem->'states'->>'new', o.mem->'states'->>'continuing', o.mem->'states'->>'back', o.mem->'states'->>'resting', o.mem->'states'->>'gone')),
  ('14일 중 온 날 수 0·1·2일', '5,1,2', concat_ws(',', o.mem->'activeDays'->>0, o.mem->'activeDays'->>1, o.mem->'activeDays'->>2)),
  ('U12 가입 주의 다음 날 들음은 null(기록도 daily_stats도 없음)', null,
     (select x->>'d1Listen' from jsonb_array_elements(o.mem->'cohorts') x where (x->>'week')::date = date_trunc('week', (o.t - 18)::timestamp)::date)),
  ('가입자가 없는 주의 다음 날 들음은 0', '0,0', concat_ws(',', o.mem->'cohorts'->7->>'n', o.mem->'cohorts'->7->>'d1Listen')),
  ('등급 재료: 능력치 줄 2(내부 빼고), 줄 없음 6', '2,6', concat_ws(',', jsonb_array_length(o.mem->'abilities'), o.mem->>'abilityNone')),
  ('U1 도장 날 수: t−14 빼고 t−13·t = 2', '2', (select x->>6 from jsonb_array_elements(o.mem->'abilities') x where (x->>0)::numeric = 30.6)),
  -- 점수는 소수 한 자리로 반올림해 72.0으로 나온다. jsonb 숫자로 견준다
  ('U7 골드 지킴 줄 [72,72,72,72,76,72, 도장 0, 골드 1, 시작 1]', 'true',
     (select (x = '[72, 72, 72, 72, 76, 72, 0, 1, 1]'::jsonb)::text from jsonb_array_elements(o.mem->'abilities') x where (x->>7)::int = 1)),
  -- 기능
  ('기능 활동 회원 = 한눈에 활동', o.ov7->'cur'->>'active', o.f7->>'active'),
  ('7일 듣기 1명·1번(내부 빼고)', '1,1', (select concat_ws(',', f->>'users', f->>'count') from jsonb_array_elements(o.f7->'features') f where f->>'key' = 'listen')),
  ('지워진 날이 낀 기간: 듣기 사람 null, 횟수 = daily_stats 3+4 + 1', 'null,8', (select concat_ws(',', coalesce(f->>'users', 'null'), f->>'count') from jsonb_array_elements(o.f15->'features') f where f->>'key' = 'listen')),
  ('지워진 날이 낀 기간: 읽음 횟수 = 2+5 + 1', '8', (select f->>'count' from jsonb_array_elements(o.f15->'features') f where f->>'key' = 'read')),
  ('daily_stats가 없는 날이 끼면 횟수 null', 'null,null', (select concat_ws(',', coalesce(f->>'users', 'null'), coalesce(f->>'count', 'null')) from jsonb_array_elements(o.f16->'features') f where f->>'key' = 'listen')),
  ('7일 출근 도장 1명(t−13 도장은 기간 밖)', '1,1', (select concat_ws(',', f->>'users', f->>'count') from jsonb_array_elements(o.f7->'features') f where f->>'key' = 'stamp_am')),
  ('맹고 AI 질문(내부만 함) 0', '0', (select f->>'users' from jsonb_array_elements(o.f7->'features') f where f->>'key' = 'ask')),
  ('t−1 출근 알림 보냄 1·눌러 들어옴 1(내부 빼고), 퇴근 알림 꺼짐 1', '1,1,1',
     concat_ws(',', o.f1->'push'->0->>'sent', o.f1->'push'->0->>'opened', o.f1->'push'->1->>'muted')),
  ('알림 열림을 세기 전 기간은 null', 'null,' || (o.t - 1), concat_ws(',', coalesce(o.f32->'push'->0->>'opened', 'null'), o.f32->>'pushOpensSince')),
  -- 매출
  ('7일 매출·결제한 사람·구독 결제(환불 포함)·환불', '3900,1,2,1', concat_ws(',', o.s7->'cur'->>'krw', o.s7->'cur'->>'payers', o.s7->'cur'->>'subscriptions', o.s7->'cur'->>'refunds')),
  ('지금 월 구독 매출', '3900', o.s7->'now'->'mrr'->>'krw'),
  ('지금 값이 한눈에와 같음', concat_ws(',', o.ov7->'now'->>'paying', o.ov7->'now'->>'trialing', o.ov7->'now'->>'cancelPending'),
     concat_ws(',', o.s7->'now'->>'paying', o.s7->'now'->>'trialing', o.s7->'now'->>'cancelPending')),
  ('취소 이유(사람 수): 직접 2, 결제 실패 1, 샌드박스 빼고', 'true', (o.s7->'cancelReasons' = '{"BILLING_ERROR": 1, "UNSUBSCRIBE": 2}'::jsonb)::text),
  ('t−1 취소 이유: 결제 실패 1, 직접 1', 'true', (o.s1->'cancelReasons' = '{"BILLING_ERROR": 1, "UNSUBSCRIBE": 1}'::jsonb)::text),
  ('핫부스터 생김·뜸·결제', '1,1,0', concat_ws(',', o.s1->'boosters'->>'made', o.s1->'boosters'->>'shown', o.s1->'boosters'->>'paid')),
  ('이번 달 Google TTS 글자 수', '2000000', o.s7->'cost'->>'ttsMonthChars'),
  ('매출 탭 비용 = 한눈에 비용', round((o.ov7->'cur'->>'costUsd')::numeric, 6)::text, round((o.s7->'cur'->>'costUsd')::numeric, 6)::text)
) x(name, want, got);

-- daily_stats: 어제를 찍은 값과 지워진 날 null 규칙(찍기는 daily_stats에 쓰므로 위 함수들을 다 부른 뒤에)
insert into chk (name, want, got)
select x.name, x.want, x.got from ctx c
cross join lateral (select public.snapshot_daily_stats(c.t - 1) as y, public.snapshot_daily_stats(c.t - 20) as old) s
cross join lateral (values
  ('어제 찍기: 활동 1(U8), 전날 가입 1·다시 옴 0·들음 0', '1,1,0,0', concat_ws(',', s.y->>'active', s.y->'d1'->>'base', s.y->'d1'->>'returned', s.y->'d1'->>'listened')),
  ('어제 찍기: 출근 알림 보냄 1·열림 1, 퇴근 0', '1,1,0', concat_ws(',', s.y->'push'->'am'->>'sent', s.y->'push'->'am'->>'opened', s.y->'push'->'pm'->>'sent')),
  ('어제 찍기: 회원 8(내부 빼고)·유료 1·체험 2·해지 예약 1', '8,1,2,1',
     concat_ws(',', s.y->'state'->>'members', s.y->'state'->>'paying', s.y->'state'->>'trialing', s.y->'state'->>'cancelPending')),
  ('지워진 날(t−20) 찍기: 읽음·state null', 'null,null', concat_ws(',', coalesce(s.old->>'reads', 'null'), coalesce(s.old->>'state', 'null')))
) x(name, want, got);

select case when want is not distinct from got then '통과' else '실패' end, name, coalesce(want, 'null'), coalesce(got, 'null') from chk order by ord;
select '실패 ' || count(*) filter (where want is distinct from got) from chk;
