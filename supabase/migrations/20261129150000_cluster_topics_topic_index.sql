-- 성능 점검(2026-11-29 사용자 '성능 개선할 수 있는 거 확인해봐' → '다 해'): cluster_topics에는 (cluster_id, topic_id) 기본 키뿐이라
-- 주제로 거르는 쿼리(공개 분야 지난 소식 목록·개수, 오늘의 이슈 분석의 내 키워드 이어짐)가 7.6만 줄 표를 통째로 읽었다(운영 누적 seq scan 1,048번, 3,800만 줄).
-- 주제 → 묶음 차례 인덱스(관련도는 인덱스에 같이 담아 표를 다시 읽지 않게). 7.6만 줄이라 만드는 데 1초 안팎
create index if not exists cluster_topics_topic_idx on public.cluster_topics (topic_id, cluster_id) include (relevance);
