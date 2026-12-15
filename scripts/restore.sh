#!/usr/bin/env bash
# 복원 (회사 서버로 옮길 때): bash scripts/restore.sh backups/20261106-0330
#   새 서버에 수파베이스를 먼저 띄우고 setup.sh 1~2단계까지 한 뒤 실행하세요.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:?백업 폴더를 지정하세요}"
set -a; . ./.env; set +a
DB="${SUPABASE_DB_CONTAINER:-supabase-db}"
read -p "현재 서버의 gm 데이터를 $SRC 로 덮어씁니다. 계속할까요? (yes) " a; [ "$a" = "yes" ] || exit 1
docker exec -i "$DB" pg_restore -U supabase_admin -d postgres --data-only --disable-triggers < "$SRC/auth.dump" || true
docker exec -i "$DB" psql -U supabase_admin -d postgres -c "drop schema if exists gm cascade; drop schema if exists gm_meta cascade;"
docker exec -i "$DB" pg_restore -U supabase_admin -d postgres < "$SRC/gm.dump"
if [ -f "$SRC/outside.sql" ]; then docker exec -i "$DB" psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -q -1 < "$SRC/outside.sql"   # 파일 정책 · 트리거 · 실시간 목록 (gm을 지울 때 함께 지워짐)
else docker exec -i "$DB" psql -U supabase_admin -d postgres -c "insert into storage.buckets (id, name, public) values ('project-files','project-files',false),('space-files','space-files',false) on conflict do nothing;"; echo "주의: 예전 백업이라 파일 정책 · 트리거가 없습니다"; fi
# 파일 목록: 첫 줄의 칸 이름대로 넣음 (자동 계산 칸 path_tokens 는 예전 백업에 있어도 버림)
COLS=$(head -1 "$SRC/storage_objects.csv"); KEEP=$(echo "$COLS" | tr ',' '\n' | grep -vx path_tokens | paste -sd,)
{ echo "create temp table o as select $COLS from storage.objects limit 0;"; echo "copy o from stdin with csv header;"; cat "$SRC/storage_objects.csv"; echo '\.'
  echo "insert into storage.objects ($KEEP) select $KEEP from o on conflict do nothing;"; } | docker exec -i "$DB" psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -q -1
# 파일: 저장소 폴더 주인이 root 라서 컨테이너로 풂 (형식 정보가 든 확장 속성 포함)
if [ -f "$SRC/files.tgz" ]; then
  docker run --rm -i -v "${SUPABASE_DIR}/volumes/storage:/s" debian:stable-slim tar --xattrs -xzf - -C /s < "$SRC/files.tgz"
fi
docker exec -i "$DB" psql -U supabase_admin -d postgres -c "notify pgrst, 'reload schema';"
echo "복원 완료"
