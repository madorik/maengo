#!/bin/zsh
# 관리자 통계 함수 경계 사례 검사(2026-12-03 사용자 '데이터 정합성도 검증해').
# 빈 로컬 Postgres(Docker, 운영과 같은 Supabase 이미지)에 supabase/migrations를 모두 올리고 scripts/check-admin-stats.sql을 돌린다.
# 한국 자정 경계, 내부 계정·샌드박스·test_store 빼기, 환불, 체험 뒤 유료 전환, 취소 되돌림·두 번 취소, 방문자를 세기 전 날,
# 지워진 읽음·들음을 daily_stats로 메우기(없으면 null), 도장 14일 경계, 골드 지킴, 능력치 줄 없음, daily_stats 찍기를 본다.
#
# 실행: 저장소 맨 위에서  zsh scripts/check-admin-stats.sh      (Docker 필요, 1~2분. 운영 DB는 건드리지 않는다)
# 관리자 함수(supabase/migrations/*admin*·*daily_stats*)를 고치면 다시 돌린다. 실패가 하나라도 있으면 종료 코드 1, 컨테이너는 끝나면 지운다.
set -e
cd "${0:A:h}/.."
NAME="maengo-admin-check-$$"
IMAGE="${IMAGE:-public.ecr.aws/supabase/postgres:17.11.0.003}"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
psql_() { docker exec -i "$NAME" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
# 이미지의 처음 설정(auth 스키마·역할)이 끝날 때까지
for i in {1..90}; do
  psql_ -Atc "select 1 from pg_roles where rolname = 'service_role'" 2>/dev/null | grep -q 1 && psql_ -Atc "select to_regclass('auth.users') is not null" 2>/dev/null | grep -q t && break
  sleep 2
done
err=$(mktemp)
for f in supabase/migrations/*.sql; do
  if ! psql_ < "$f" >/dev/null 2>"$err"; then echo "마이그레이션 실패: $f"; cat "$err"; exit 1; fi
done
out=$(psql_ -At -F ' | ' < scripts/check-admin-stats.sql)
echo "$out"
[[ "$(echo "$out" | tail -1)" == "실패 0" ]]
