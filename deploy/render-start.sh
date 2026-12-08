#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"

export DATABASE_URL="${DATABASE_URL:-file:./dev.db}"
export PORT="${PORT:-3000}"

cd "$WEB_DIR"
npx prisma db push --skip-generate >/dev/null

USER_COUNT="$(node -e '
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  prisma.user.count()
    .then((c) => { console.log(c); return prisma.$disconnect(); })
    .catch(async () => { console.log(0); await prisma.$disconnect(); });
')"

if [ "${USER_COUNT:-0}" -eq 0 ]; then
  npm run seed
fi

exec npx next start -H 0.0.0.0 -p "$PORT"
