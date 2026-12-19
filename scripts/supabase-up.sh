#!/usr/bin/env bash
# 지엠로드 전용 수파베이스 만들기 · 띄우기 (여러 번 실행해도 자료와 비밀값은 그대로)
#   bash scripts/supabase-up.sh [폴더]      기본: 이 저장소 옆의 gm-supabase
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="${1:-$(dirname "$PWD")/gm-supabase}"
mkdir -p "$DIR"; chmod 700 "$DIR"
cp -R supabase/docker/. "$DIR/"
chmod 755 "$DIR/db"; chmod 644 "$DIR"/db/*   # DB 컨테이너가 읽을 수 있게 (umask 가 좁아도)
mkdir -p "$DIR/volumes/db/data" "$DIR/volumes/storage"
if [ ! -f "$DIR/.env" ]; then
  umask 077
  b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
  SECRET=$(openssl rand -hex 32); NOW=$(date +%s)
  jwt() { local h p; h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64); p=$(printf '{"role":"%s","iss":"gm","iat":%s,"exp":%s}' "$1" "$NOW" "$((NOW + 315360000))" | b64)
    printf '%s.%s.%s' "$h" "$p" "$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$SECRET" -binary | b64)"; }
  cat > "$DIR/.env" <<ENV
# 지엠로드 전용 수파베이스 비밀값 (자동 생성 · 저장소에 올리지 말 것)
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$SECRET
ANON_KEY=$(jwt anon)
SERVICE_ROLE_KEY=$(jwt service_role)
SECRET_KEY_BASE=$(openssl rand -hex 32)
REALTIME_DB_ENC_KEY=$(openssl rand -hex 8)
SITE_URL=${GM_SITE_URL:-https://www.worknium.co.kr/gmroad}
PGRST_DB_SCHEMAS=public,gm
STACK_NAME=${STACK_NAME:-gm-supabase}
GATEWAY_PORT=${GATEWAY_PORT:-8101}
ENV
  echo "비밀값 생성: $DIR/.env"
fi
cd "$DIR"
env -i HOME="$HOME" PATH="$PATH" docker compose up -d --wait --wait-timeout 180
echo "전용 수파베이스 실행 중: $DIR"
