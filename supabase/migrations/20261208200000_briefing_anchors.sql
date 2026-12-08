-- Free 앵커 브리핑 미리 듣기용 공통 원고(2026-12-08 사용자 '기다림없이 줄일수있는곳 하자. 1, 2' → '프리미엄은 지금처럼 개별로 하고, 프리만 공통으로' → '응').
-- 지금까지는 회원마다 그 사람 이슈 분석으로 원고(루나)와 음성(Gemini 음성)을 따로 만들어 briefing_insights.data.anchor에 두었다.
-- Free 미리 듣기는 첫머리 20초만 들려주는데, 최근 온 Free마다 하루 두 번 3분 원고 전체와 첫머리 음성을 만들어 Free 수만큼 비용이 늘었다.
-- 이제 Free는 그날 그 브리핑(출근길·퇴근길)마다 가장 많은 회원이 받은 이슈로 쓴 원고 하나(lib/server/anchor.ts sharedAnchor)의 첫머리를 듣고,
-- 음성은 원고·목소리마다 한 번이라(audio/anchor/<해시>.mp3) 브리핑마다 미리 듣기 둘을 넘지 않는다. Premium은 그대로 회원마다(briefing_insights.data.anchor).
-- 원고에는 이슈 카드(issue_cards, 모두에게 같은 부분)만 넣고 회원마다 다른 큰 제목·나에게 미치는 의미·내 관심 링크 소식은 넣지 않는다.
-- 동시에 둘이 쓰면 먼저 적은 것이 남는다(insert … on conflict do nothing 뒤 다시 읽는다).
-- 웹 서버(service role)만 읽고 쓴다. 보관은 오늘의 흐름과 같이 14일(스케줄러 daily, pipeline/src/scheduler.ts).

create table if not exists public.briefing_anchors (
  date       date not null,                                  -- 브리핑 날짜(한국)
  slot       text not null check (slot in ('am', 'pm')),
  data       jsonb not null,                                 -- {v, paragraphs, topics, ids, rows, at}
  created_at timestamptz not null default now(),
  primary key (date, slot)
);

alter table public.briefing_anchors enable row level security;
revoke all on table public.briefing_anchors from anon, authenticated;
grant select, insert, update, delete on table public.briefing_anchors to service_role;
