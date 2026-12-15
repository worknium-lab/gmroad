#!/usr/bin/env bash
# 백업: gm 스키마 데이터 + 로그인 계정 + 업로드 파일 → backups/날짜/
#   매일 자동: crontab -e →  30 3 * * * cd ~/gmroad && bash scripts/backup.sh >> backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
DB="${SUPABASE_DB_CONTAINER:-supabase-db}"
OUT="backups/$(date +%Y%m%d-%H%M)"; mkdir -p "$OUT"
docker exec "$DB" pg_dump -U supabase_admin -d postgres -n gm -n gm_meta -Fc > "$OUT/gm.dump"
docker exec "$DB" pg_dump -U supabase_admin -d postgres --data-only -t auth.users -t auth.identities -Fc > "$OUT/auth.dump"
docker exec "$DB" psql -U supabase_admin -d postgres -At -c "copy (select id, bucket_id, name, owner, owner_id, created_at, updated_at, last_accessed_at, metadata, user_metadata, version from storage.objects where bucket_id in ('project-files','space-files')) to stdout with csv header" > "$OUT/storage_objects.csv"
docker exec -i "$DB" psql -U supabase_admin -d postgres -qAt < scripts/db-outside.sql > "$OUT/outside.sql"   # gm 밖의 파일 정책 · 트리거 · 실시간 목록
STORE="${SUPABASE_DIR}/volumes/storage"
# 지엠로드 버킷 폴더만 (같은 수파베이스를 쓰는 다른 프로그램 파일은 넣지 않음)
if [ -d "$STORE" ]; then
  mapfile -d '' -t DIRS < <(cd "$STORE" && find . -maxdepth 4 -type d \( -name project-files -o -name space-files \) -prune -print0)
  if [ "${#DIRS[@]}" -gt 0 ]; then tar --xattrs -czf "$OUT/files.tgz" -C "$STORE" "${DIRS[@]}"; else echo "올린 파일이 아직 없어 파일 백업은 건너뜀"; fi
else echo "파일 폴더($STORE)를 찾지 못해 파일 백업은 건너뜀"; fi
ls backups | sort | head -n -14 | while read d; do [ -d "backups/$d" ] && rm -rf "backups/$d"; done   # 최근 14개만 보관
echo "백업 완료: $OUT ($(du -sh "$OUT" | cut -f1))"
