#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"
ENV_FILE="$WEB_DIR/.env"
DB_FILE="$WEB_DIR/prisma/dev.db"
PORT="${PORT:-3000}"
URL="http://localhost:${PORT}"

SETUP_ONLY=0
RESET_DB=0
FORCE_INSTALL=0
NO_BROWSER=0

for arg in "$@"; do
  case "$arg" in
    --setup-only) SETUP_ONLY=1 ;;
    --reset) RESET_DB=1 ;;
    --reinstall) FORCE_INSTALL=1 ;;
    --no-browser) NO_BROWSER=1 ;;
    -h|--help)
      echo "사용법: bash scripts/quickstart.sh [--setup-only] [--reset] [--reinstall] [--no-browser]"
      exit 0
      ;;
  esac
done

echo "========================================"
echo "  re:spec v2 공유 데모 원클릭 실행기"
echo "========================================"

if ! command -v node >/dev/null 2>&1; then
  echo "[오류] Node.js가 설치되어 있지 않습니다."
  echo "https://nodejs.org 에서 Node.js 20 이상(LTS)을 설치한 뒤 다시 실행해 주세요."
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[경고] 현재 Node.js v$(node -v) 감지됨 — Node.js 20 이상을 권장합니다."
fi

cd "$ROOT_DIR"

if [ "$FORCE_INSTALL" -eq 1 ] || [ ! -d "$ROOT_DIR/node_modules/next" ] || [ ! -d "$ROOT_DIR/node_modules/@prisma/client" ]; then
  echo "[1/4] 필요한 패키지를 설치하는 중입니다... (최초 1회만 소요)"
  npm install
else
  echo "[1/4] 패키지 설치 확인 완료 (건너뜀)"
fi

if [ ! -f "$ENV_FILE" ]; then
  cp "$ROOT_DIR/.env.example" "$ENV_FILE"
  echo "[2/4] 기본 환경 설정 파일(apps/web/.env)을 자동 생성했습니다."
else
  echo "[2/4] 기존 환경 설정 파일(apps/web/.env)을 유지합니다."
fi

echo "[3/4] 로컬 데이터베이스(SQLite)와 데모 계정을 준비하는 중입니다..."
cd "$WEB_DIR"
npx prisma generate >/dev/null

if [ "$RESET_DB" -eq 1 ] || [ ! -f "$DB_FILE" ]; then
  npx prisma db push --force-reset --skip-generate >/dev/null
  npm run seed
  echo "      데모 계정(demo / jisu / minsu) 시드를 완료했습니다."
else
  npx prisma db push --skip-generate >/dev/null
  echo "      기존 데모 데이터베이스를 확인했습니다."
fi

if [ "$SETUP_ONLY" -eq 1 ]; then
  echo "[4/4] 초기 설정이 모두 끝났습니다."
  echo "      실행하려면: npm run start:demo"
  exit 0
fi

open_browser() {
  if [ "$NO_BROWSER" -eq 1 ]; then
    return 0
  fi
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
}

if curl -sf "${URL}/api/health" >/dev/null 2>&1; then
  echo "[4/4] 이미 ${URL} 에서 데모 서버가 실행 중입니다. 브라우저를 엽니다."
  open_browser
  exit 0
fi

echo "[4/4] 데모 서버를 시작합니다... (${URL})"
echo "      체험 계정: demo / jisu / minsu"
echo "      종료하려면 이 창에서 Ctrl + C 를 누르세요."
echo ""

(
  for _ in $(seq 1 40); do
    if curl -sf "${URL}/api/health" >/dev/null 2>&1; then
      open_browser
      exit 0
    fi
    sleep 1
  done
) &
OPEN_PID=$!

cleanup() {
  kill "$OPEN_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

cd "$WEB_DIR"
npx next dev -H 0.0.0.0 -p "$PORT"
