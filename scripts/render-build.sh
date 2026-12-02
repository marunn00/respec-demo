#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"

export DATABASE_URL="${DATABASE_URL:-file:./dev.db}"

cd "$WEB_DIR"
npx prisma generate
npx prisma db push --skip-generate
npm run seed
npm run build
