# 지엠로드 전용 DB로 전환하는 순서

> 홈 서버는 2026-12-15 15:18에 전환 완료 (중단 24초). 같은 날 3번(공용 DB 정리)까지 끝남 — 되돌리기는 서버 백업 폴더 `pre-shared-cleanup` 으로만 가능. 예전 설정은 서버 백업 폴더 `gm-split/env.before-split`.

로그인 계정 · 자료 · 파일을 공용 수파베이스에서 지엠로드 전용 수파베이스(`~/gm-supabase`, 포트 8101)로 옮깁니다.
주소(https://gm.worknium.co.kr)와 아이디 · 비밀번호는 그대로이고, 모두 한 번 다시 로그인합니다.

## 1. 미리 (서비스는 계속 켜져 있음)

```bash
cd ~/gmroad && git pull --ff-only
bash scripts/backup.sh
for s in web api; do docker tag gm-integrated-$s:latest gm-integrated-$s:before-split; done
docker compose build web api
bash scripts/supabase-up.sh ~/gm-supabase
```

## 2. 전환 (여기서부터 접속 중단)

```bash
docker compose stop web api
bash scripts/split-db.sh ~/supabase/docker ~/gm-supabase      # 끝에 "✓ 원본과 같음"이 나와야 다음으로
cp -p .env .env.before-split
g() { grep "^$1=" ~/gm-supabase/.env | cut -d= -f2-; }
sed -i -e "s#^SUPABASE_ANON_KEY=.*#SUPABASE_ANON_KEY=$(g ANON_KEY)#" \
       -e "s#^SUPABASE_SERVICE_ROLE_KEY=.*#SUPABASE_SERVICE_ROLE_KEY=$(g SERVICE_ROLE_KEY)#" \
       -e "s#^SUPABASE_INTERNAL_URL=.*#SUPABASE_INTERNAL_URL=http://host.docker.internal:8101#" \
       -e "s#^SUPABASE_DIR=.*#SUPABASE_DIR=$HOME/gm-supabase#" \
       -e "s#^SUPABASE_DB_CONTAINER=.*#SUPABASE_DB_CONTAINER=gm-supabase-db#" .env
docker compose up -d web api
```

확인: 로그인 · 공사 목록 · 사진 올리기 · 알림 · 라이선스 기한.

## 되돌리기

공용 DB의 원본은 지우지 않으므로 바로 되돌릴 수 있습니다. 단, 전환 뒤 새로 입력한 것은 공용 DB에 없습니다.

```bash
docker compose stop web api
cp -p .env.before-split .env
for s in web api; do docker tag gm-integrated-$s:before-split gm-integrated-$s:latest; done
docker compose up -d --no-build web api
```

## 3. 며칠 써 본 뒤

공용 수파베이스에서 지엠로드 계정 · `gm` 스키마 · 버킷 · 정책을 지웁니다(따로 확인받고 진행). 이때 분리가 끝납니다.

## 달라지는 것

- 공릉천교 현장 앱으로 내역서 보내기: 다른 DB가 되므로 `.env` 의 `APP_SUPABASE_URL` · `APP_SUPABASE_KEY` 를 넣어야 동작 (비워두면 이 기능만 꺼짐)
- 라이선스 서버 · 회의 받아쓰기 · 안드로이드 앱은 그대로
