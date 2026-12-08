#!/usr/bin/env bash
# Starts (or restarts) everything the Monday demo needs on this Mac, idempotently:
#   Raon llama-server :8000 · web (next start, own build dir .next-demo) :3000 · tailscale serve (tailnet only)
# Usage: scripts/demo-up.sh [--rebuild]
# Logs: ~/dev/SNUdev/raon/{server,web}.log
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RAON="${RAON_HOME:-$HOME/dev/SNUdev/raon}"
TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale
export NEXT_DIST_DIR=.next-demo

up() { curl -s -m 2 "$1" >/dev/null 2>&1; }

if up http://127.0.0.1:8000/health; then echo "raon: already up"; else
  echo "raon: starting"
  nohup env RAON_LLAMA_DIR="$RAON/llama.cpp" RAON_GGUF="$RAON/raon-1-nano-Q8_0_MTP.gguf" \
    "$ROOT/scripts/raon-server.sh" >"$RAON/server.log" 2>&1 </dev/null &
  disown || true
fi

cd "$ROOT/apps/web"
if [[ "${1:-}" == "--rebuild" || ! -d .next-demo ]]; then echo "web: building"; npm run build >"$RAON/build.log" 2>&1; fi
# stop any previous demo server on :3000 (only next start processes for this app)
for pid in $(lsof -ti tcp:3000 -sTCP:LISTEN 2>/dev/null); do kill "$pid" 2>/dev/null || true; done
pkill -f "next start -H 127.0.0.1 -p 3000" 2>/dev/null || true
sleep 1
nohup npx next start -H 127.0.0.1 -p 3000 >"$RAON/web.log" 2>&1 </dev/null &
disown || true

for i in $(seq 1 60); do up http://127.0.0.1:8000/health && up http://127.0.0.1:3000/ && break; sleep 1; done
# Start the pets' life engine at real time (DEV_CLOCK=1 otherwise waits for the presenter to pick a time).
curl -s -m 5 -X POST http://127.0.0.1:3000/api/dev/clock -H 'content-type: application/json' \
  -d "{\"at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}" >/dev/null || true
"$TS" serve --bg 3000 >/dev/null 2>&1 || true
echo "raon:  $(curl -s -m 2 http://127.0.0.1:8000/health || echo DOWN)"
echo "web:   $(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3000/home || echo DOWN)"
echo "tailnet: $(curl -s -o /dev/null -w '%{http_code}' -m 5 https://macbookair-1.tail0934b6.ts.net/home || echo DOWN)"
