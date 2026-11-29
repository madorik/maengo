-- 맹고는 경제·부동산만 다룬다(2026-11-29 사용자: '온보딩에서 관심사 고르는 거 빼자. 경제 쪽만 할 거잖아. 부동산도 하자',
-- 다른 분야는 '경제만 하자', 이미 가입한 회원도 바꾸기). 규칙은 packages/core/src/sections.ts FOCUS_SECTIONS·inFocus, 새 회원은 apps/web/lib/server/onboarding.ts.
-- 소식은 분야·관심사 비중으로 고르므로(rankFeed) 비중이 없는 분야의 소식은 브리핑에 들어오지 않는다.
-- 내 키워드('c-…')와 내 관심 링크('s-…')는 회원이 직접 적은 것이라 그대로 둔다. 맞춤 정보(user_context)도 그대로(AI·산업 관심은 해석에만 쓴다).
-- 아래 id 목록은 inFocus 밖의 사전 관심사 전부다(분야 7개, 관심 분야 AI·반도체·로봇·Tech와 그 상세 관심사). 지운 비중은 되돌릴 수 없다(다시 고르게 해도 경제·부동산 밖은 막는다).

begin;

-- 1) 경제·부동산 밖의 분야·관심 분야·상세 관심사 비중
delete from public.user_topics
where topic_id in (
  'politics', 'society', 'life-culture', 'it-science', 'world', 'sports', 'entertainment',
  'ai', 'chip-robot', 'dev',
  'llm-dev', 'vibe-coding', 'llm-agent', 'ai-automation', 'rag', 'gen-media',
  'semiconductor', 'robot', 'ev-battery',
  'dev-release', 'cloud', 'security'
);

-- 2) 온보딩을 마친 회원 모두 경제·부동산 비중을 1 이상으로(이미 높으면 그대로). 온보딩을 안 마친 회원은 다음 로그인 때 같은 값으로 시작한다
insert into public.user_topics (user_id, topic_id, weight, source)
select p.id, s.id, 1, 'settings'
from public.profiles p
cross join (values ('economy'), ('real-estate')) as s(id)
where p.onboarded_at is not null
on conflict (user_id, topic_id) do update set weight = greatest(public.user_topics.weight, 1);

commit;
