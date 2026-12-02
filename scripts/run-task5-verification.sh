#!/usr/bin/env bash
set -e

PORT=3204
echo "=== Starting Task 5 E2E Verification on port $PORT ==="

# 1. Reset and Seed DB, and Build Production Assets
echo "[1/4] Seeding SQLite database and building Next.js..."
cd apps/web
npm run seed
npm run build
cd ../..

# 2. Start server
echo "[2/4] Starting server on port $PORT..."
(cd apps/web && PORT=$PORT npx next start -p $PORT) &
SERVER_PID=$!

cleanup() {
  echo "Shutting down server (PID $SERVER_PID)..."
  kill $SERVER_PID 2>/dev/null || true
  fuser -k $PORT/tcp 2>/dev/null || true
  lsof -ti :$PORT | xargs kill -9 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# Wait for server ready
echo "Waiting for http://127.0.0.1:$PORT to be ready..."
for i in {1..30}; do
  if curl -s "http://127.0.0.1:$PORT/api/goals?nickname=demo" > /dev/null; then
    echo "Server is ready!"
    break
  fi
  sleep 0.5
done

# 3. Run Browser Walkthrough
echo "[3/4] Running automated Brave Browser walkthrough & taking screenshots..."
node scripts/walkthrough-task5.mjs

# 4. Verify screenshots
echo "[4/4] Verifying generated screenshots..."
ls -lh docs/ui-shots/task5/

echo "=== Verification complete! Server will now be shut down ==="
