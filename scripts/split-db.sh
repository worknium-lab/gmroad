#!/usr/bin/env bash
# 공용 수파베이스의 지엠로드 자료를 전용 수파베이스로 복사 (원본은 읽기만 함)
#   먼저: bash scripts/supabase-up.sh
#   사용: bash scripts/split-db.sh <원본 수파베이스 폴더> <전용 수파베이스 폴더>
#   옮기는 것: gm · gm_meta 스키마, 지엠로드 계정(비밀번호 그대로), 파일, 파일 정책, 트리거, 실시간 목록
#   안 옮기는 것: 로그인 상태(세션) → 옮긴 뒤 모두 한 번 다시 로그인
#   실제로 옮길 때는 웹 · API를 먼저 멈춰야 그사이 입력한 것이 빠지지 않음
set -euo pipefail
FROM_DIR=$(realpath "${1:?원본 수파베이스 폴더}"); TO_DIR=$(realpath "${2:?전용 수파베이스 폴더}")
cd "$(dirname "$0")"
val() { grep -E "^$2=" "$1/.env" | head -1 | cut -d= -f2- | tr -d '"'; }
die() { echo "✗ $*" >&2; exit 1; }
[ -f "$FROM_DIR/.env" ] && [ -f "$TO_DIR/.env" ] || die "수파베이스 폴더에 .env 가 없습니다"
FROM="${FROM_DB:-supabase-db}"; TO="$(val "$TO_DIR" STACK_NAME)-db"
FROM_URL="${FROM_URL:-http://127.0.0.1:8000}"; TO_URL="http://127.0.0.1:$(val "$TO_DIR" GATEWAY_PORT)"
[ "$FROM" != "$TO" ] || die "원본과 대상이 같습니다"
src() { docker exec -i "$FROM" psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -qAt "$@"; }
dst() { docker exec -i "$TO" psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -qAt "$@"; }
[ "$(dst -c "select (select count(*) from auth.users) + (select count(*) from pg_namespace where nspname in ('gm','gm_meta'))" </dev/null)" = 0 ] || die "대상($TO)이 비어 있지 않습니다. 덮어쓰지 않고 멈춥니다"
umask 077; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT      # 비밀번호 해시가 들어 있어 끝나면 지움

echo "1/5 원본에서 읽기 ($FROM)"
docker exec "$FROM" pg_dump -U supabase_admin -d postgres -n gm -n gm_meta -Fc </dev/null > "$T/gm.dump"
src < db-outside.sql > "$T/outside.sql"
cols() { src -c "select string_agg(quote_ident(column_name), ',' order by ordinal_position) from information_schema.columns where table_schema='auth' and table_name='$1' and is_generated='NEVER'" </dev/null; }
UC=$(cols users); IC=$(cols identities)
src -c "copy (select $UC from auth.users where id in (select id from gm.profiles)) to stdout" </dev/null > "$T/users"
src -c "copy (select $IC from auth.identities where user_id in (select id from gm.profiles)) to stdout" </dev/null > "$T/identities"
FILES="from storage.objects where bucket_id in ('project-files','space-files')"
src -c "select coalesce(json_agg(json_build_object('bucket',bucket_id,'name',name,'type',metadata->>'mimetype')),'[]') $FILES" </dev/null > "$T/files.json"
src -c "copy (select bucket_id, name, owner, owner_id, created_at, updated_at $FILES) to stdout" </dev/null > "$T/files.meta"

echo "2/5 계정"
dst -c "copy auth.users ($UC) from stdin" < "$T/users"
dst -c "copy auth.identities ($IC) from stdin" < "$T/identities"
echo "3/5 자료"
docker exec -i "$TO" pg_restore -U supabase_admin -d postgres --exit-on-error --single-transaction < "$T/gm.dump"
{ echo "set client_min_messages = warning;"; cat "$T/outside.sql"; } | dst -1
(cd "$TO_DIR" && env -i HOME="$HOME" PATH="$PATH" docker compose restart rest </dev/null >/dev/null 2>&1)   # 빈 DB일 때 잡힌 상태를 버리고 바로 새 표를 읽게

echo "4/5 파일"
if [ "$(cat "$T/files.json")" = "[]" ]; then echo "  올린 파일 없음"; else
  export FROM_URL TO_URL FROM_KEY TO_KEY; FROM_KEY=$(val "$FROM_DIR" SERVICE_ROLE_KEY); TO_KEY=$(val "$TO_DIR" SERVICE_ROLE_KEY)
  docker run --rm --network host -u 0 -e FROM_URL -e TO_URL -e FROM_KEY -e TO_KEY -e LIST=/w/files.json \
    -v "$T:/w:ro" -v "$PWD/split-files.mjs:/split-files.mjs:ro" node:22-alpine node /split-files.mjs </dev/null
  { echo "create temp table m (bucket_id text, name text, owner uuid, owner_id text, created_at timestamptz, updated_at timestamptz);"; echo "copy m from stdin;"; cat "$T/files.meta"; echo '\.'
    echo "update storage.objects o set owner=m.owner, owner_id=m.owner_id, created_at=m.created_at, updated_at=m.updated_at from m where o.bucket_id=m.bucket_id and o.name=m.name;"; } | dst -1
fi

echo "5/5 대조"
src < db-fingerprint.sql | LC_ALL=C sort > "$T/a"; dst < db-fingerprint.sql | LC_ALL=C sort > "$T/b"   # DB마다 글자 정렬 규칙이 다를 수 있어 여기서 정렬
if diff "$T/a" "$T/b" > "$T/d"; then echo "✓ 원본과 같음 ($(wc -l < "$T/a")개 항목)"; else head -40 "$T/d"; die "원본과 다른 항목이 있습니다"; fi
