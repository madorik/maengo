-- 한국경제 출처 4곳을 끈다(2026-12-27 사용자 '응 여섯 가지 모두 고쳐').
-- 2026-12-11부터 운영 수집에서만 HTTP 403(운영 주소를 막은 것)이라 우회하지 않고 다른 매체로 바꾼다: 매일경제 경제·서울경제 경제·파이낸셜뉴스 국제.
-- 새 출처는 수집이 코드 목록(pipeline/src/sources.ts)을 넣을 때 저절로 들어온다. 받은 기사는 그대로 둔다(보관 14일). 다시 켜려면 active = true.
update public.sources set active = false
where custom is not true and active and url in (
  'https://www.hankyung.com/feed/finance',
  'https://www.hankyung.com/feed/economy',
  'https://www.hankyung.com/feed/it',
  'https://www.hankyung.com/feed/international'
);
