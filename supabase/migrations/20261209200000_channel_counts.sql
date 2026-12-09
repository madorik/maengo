-- 채널별로 세기(2026-12-09 사용자 '엥 디스콰이엇은 없어? 왜 다 긱뉴스에만있지' → '세는 방법부터 고쳐줘'). 날짜는 한국 시간.
-- 전엔 어느 채널에서 왔는지 GA4만 셌다. 커뮤니티 글에 바로 건 앱 받기(/go/app?from=disquiet)와 소개 첫 화면의 스토어 버튼은 GA4를 거치지 않았고,
-- iPhone은 어디서 왔는지 아무 데도 남지 않았다. 이제 운영 DB에 남긴다(apps/web/lib/channels.ts).
-- 사람 값(visitor)은 guest_visits와 같이 그날·종류마다 비밀값과 함께 바꾼 값이라 원래 값(IP 포함)은 남지 않는다.
-- 관리자 통계(visits·guest_visits)처럼 소식 데이터 14일 보관 규칙에 넣지 않는다.

-- 1. 로그인 전 방문의 출처(apps/web/app/api/visit/route.ts): 주소의 utm_source나 출처 쿠키. 모르면 null(이 날 전 방문도 null)
alter table public.guest_visits add column if not exists source text;

-- 2. 앱 받기를 누름(apps/web/app/go/app/route.ts). 한 사람이 같은 날 같은 출처로 여러 번 눌러도 한 줄
--    source: 채널(geeknews·disquiet·threads·naver_blog…, utm_source 값), 모르면 'none'
--    spot: 누른 자리. 커뮤니티 글에 바로 건 링크면 'post', 우리 화면이면 from 값(banner_landing·landing_ios·qr_landing·share·get_android…)
--    os: 누른 기기(ios·android·pc). PC에서 스토어 버튼을 눌렀으면 pc
create table if not exists public.app_link_clicks (
  date       date not null,
  visitor    text not null,
  source     text not null,
  spot       text not null,
  os         text not null check (os in ('ios', 'android', 'pc')),
  created_at timestamptz not null default now(),
  primary key (date, visitor, source)
);
alter table public.app_link_clicks enable row level security;
