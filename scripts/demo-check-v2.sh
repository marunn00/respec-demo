#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
BASE_URL="${BASE_URL%/}"

RUN_ID="$(date +%s)_${RANDOM}"
NICK="e2e_${RUN_ID}"
CRISIS_TEXT="너무 지치고 힘들어서 다 사라지고 싶어_${RUN_ID}"
GUESTBOOK_TEXT="E2E 방명록 방문 테스트 (${RUN_ID})"

SSE_PID=""
SSE_TMP=""

cleanup() {
  if [ -n "$SSE_PID" ] && kill -0 "$SSE_PID" 2>/dev/null; then
    kill "$SSE_PID" 2>/dev/null || true
    wait "$SSE_PID" 2>/dev/null || true
  fi
  if [ -n "$SSE_TMP" ] && [ -f "$SSE_TMP" ]; then
    rm -f "$SSE_TMP"
  fi
}
trap cleanup EXIT

PASS_COUNT=0
pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  echo "  [PASS #${PASS_COUNT}] $1"
}

fail() {
  echo "  [FAIL] $1" >&2
  exit 1
}

http_req() {
  local method="$1"
  local url="$2"
  local data="${3:-}"
  local tmp_res
  tmp_res=$(mktemp)
  local status_code
  if [ -n "$data" ]; then
    status_code=$(curl -s -S -w "%{http_code}" -X "$method" "$url" \
      -H "Content-Type: application/json" \
      -d "$data" -o "$tmp_res" 2>&1) || {
        rm -f "$tmp_res"
        fail "Network error calling $method $url"
      }
  else
    status_code=$(curl -s -S -w "%{http_code}" -X "$method" "$url" \
      -o "$tmp_res" 2>&1) || {
        rm -f "$tmp_res"
        fail "Network error calling $method $url"
      }
  fi
  HTTP_STATUS="$status_code"
  HTTP_BODY=$(cat "$tmp_res")
  rm -f "$tmp_res"
}

json_eval() {
  local body="$1"
  local expr="$2"
  node -e "
    const d = JSON.parse(process.argv[1]);
    const res = (${expr});
    if (res === undefined || res === null) process.stdout.write('');
    else process.stdout.write(String(res));
  " "$body"
}

echo "=== re:spec v2 E2E Smoke Check ==="
echo "Target: $BASE_URL | Run User: $NICK"

# 1. Health Check
http_req GET "$BASE_URL/api/health"
[ "$HTTP_STATUS" -eq 200 ] || fail "/api/health status $HTTP_STATUS: $HTTP_BODY"
HEALTH_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.version === "2.0.0"')
[ "$HEALTH_OK" = "true" ] || fail "/api/health unexpected payload: $HTTP_BODY"
pass "/api/health returned 200 (v2.0.0)"

# 2. Under-14 Age Gate (403)
CURRENT_YEAR=$(date +%Y)
UNDER14_YEAR=$((CURRENT_YEAR - 10))
http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"kid_${RUN_ID}\",\"birthYear\":${UNDER14_YEAR}}"
[ "$HTTP_STATUS" -eq 403 ] || fail "Under-14 enter expected 403, got $HTTP_STATUS: $HTTP_BODY"
UNDER_CODE=$(json_eval "$HTTP_BODY" 'd.ok === false && d.error === "under_age"')
[ "$UNDER_CODE" = "true" ] || fail "Under-14 error mismatch: $HTTP_BODY"
pass "Under-14 age gate blocked with 403 under_age"

# 3. Unique Run-Scoped User Enter
http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"${NICK}\",\"birthYear\":1995,\"birthDate\":\"1995-05-14\",\"birthHour\":10}"
[ "$HTTP_STATUS" -eq 200 ] || fail "User enter expected 200, got $HTTP_STATUS: $HTTP_BODY"
USER_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.user && d.user.nickname === "'"${NICK}"'"')
[ "$USER_OK" = "true" ] || fail "User enter payload mismatch: $HTTP_BODY"
pass "Created/entered unique user ${NICK}"

# 4. Goal Pet Creation + Plan Draft + Plan Confirm
http_req POST "$BASE_URL/api/pets" "{\"nickname\":\"${NICK}\",\"track\":\"goal\",\"category\":\"study\",\"name\":\"루미_${RUN_ID}\",\"species\":\"fox\",\"goalTitle\":\"토익 900 달성\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Goal pet create expected 201, got $HTTP_STATUS: $HTTP_BODY"
GOAL_PET_ID=$(json_eval "$HTTP_BODY" 'd.pet && d.pet.id')
[ -n "$GOAL_PET_ID" ] || fail "Missing GOAL_PET_ID: $HTTP_BODY"
pass "Created Goal pet (id=${GOAL_PET_ID})"

http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/plan" "{\"nickname\":\"${NICK}\",\"goalTitle\":\"토익 900 달성\",\"answers\":{\"duration\":\"4주\",\"weeklyHours\":\"주 6시간\"}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Plan draft expected 200, got $HTTP_STATUS: $HTTP_BODY"
PLAN_ID=$(json_eval "$HTTP_BODY" 'd.plan && d.plan.id')
[ -n "$PLAN_ID" ] || fail "Missing PLAN_ID: $HTTP_BODY"
pass "Generated GoalPlan draft (planId=${PLAN_ID})"

http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/plan/confirm" "{\"nickname\":\"${NICK}\",\"planId\":${PLAN_ID}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Plan confirm expected 200, got $HTTP_STATUS: $HTTP_BODY"
CONFIRMED_COUNT=$(json_eval "$HTTP_BODY" 'd.ok === true && Array.isArray(d.tasks) ? d.tasks.length : 0')
[ "$CONFIRMED_COUNT" -ge 1 ] || fail "Plan confirm produced 0 tasks: $HTTP_BODY"
pass "Confirmed GoalPlan (${CONFIRMED_COUNT} tasks seeded)"

# 5. Task Creation + Proof +50% Bonus + Double-Complete 1x Guard
http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/tasks" "{\"nickname\":\"${NICK}\",\"title\":\"모의고사 오답 정리_${RUN_ID}\",\"difficulty\":2,\"phase\":1}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Task create expected 201, got $HTTP_STATUS: $HTTP_BODY"
TASK_ID=$(json_eval "$HTTP_BODY" 'd.task && d.task.id')
[ -n "$TASK_ID" ] || fail "Missing TASK_ID: $HTTP_BODY"
pass "Created difficulty-2 task (id=${TASK_ID}, base=20P/40XP)"

http_req POST "$BASE_URL/api/tasks/${TASK_ID}/complete" "{\"nickname\":\"${NICK}\",\"reflectionText\":\"오늘 파트5 오답 30개 완벽 정리!\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Task complete expected 200, got $HTTP_STATUS: $HTTP_BODY"
BONUS_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.alreadyCompleted === false && d.bonusApplied === true && d.rewardPoints === 30 && d.rewardXp === 60')
[ "$BONUS_OK" = "true" ] || fail "Expected +50% proof bonus (30P/60XP), got: $HTTP_BODY"
POINTS_AFTER_FIRST=$(json_eval "$HTTP_BODY" 'd.points')
pass "Completed task with reflection proof (+50% bonus: +30P, +60XP)"

# Double-complete 1x guard
http_req POST "$BASE_URL/api/tasks/${TASK_ID}/complete" "{\"nickname\":\"${NICK}\",\"reflectionText\":\"중복 완료 시도\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Double-complete expected 200 idempotent response, got $HTTP_STATUS: $HTTP_BODY"
GUARD_OK=$(json_eval "$HTTP_BODY" "d.ok === true && d.alreadyCompleted === true && d.rewardPoints === 0 && d.points === ${POINTS_AFTER_FIRST}")
[ "$GUARD_OK" = "true" ] || fail "Double-complete guard failed: $HTTP_BODY"
pass "Double-complete idempotency guard verified (alreadyCompleted=true, +0P)"

# 6. Life Pet Saju + 2/day Reward Cap Guard
http_req POST "$BASE_URL/api/pets" "{\"nickname\":\"${NICK}\",\"track\":\"life\",\"category\":\"saju\",\"name\":\"아라_${RUN_ID}\",\"species\":\"spirit\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Life pet create expected 201, got $HTTP_STATUS: $HTTP_BODY"
LIFE_PET_ID=$(json_eval "$HTTP_BODY" 'd.pet && d.pet.id')
[ -n "$LIFE_PET_ID" ] || fail "Missing LIFE_PET_ID: $HTTP_BODY"
pass "Created Life pet (id=${LIFE_PET_ID})"

http_req POST "$BASE_URL/api/pets/${LIFE_PET_ID}/life/reading" "{\"nickname\":\"${NICK}\",\"kind\":\"saju\",\"topic\":\"오늘의 집중운 1\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Life reading #1 expected 201, got $HTTP_STATUS: $HTTP_BODY"
R1_OK=$(json_eval "$HTTP_BODY" 'Boolean(d.ok === true && d.rewarded === true && d.rewardPoints === 15 && d.dailyRewardsUsed === 1 && d.saju && d.saju.dayPillar)')
[ "$R1_OK" = "true" ] || fail "Life reading #1 unexpected: $HTTP_BODY"

http_req POST "$BASE_URL/api/pets/${LIFE_PET_ID}/life/reading" "{\"nickname\":\"${NICK}\",\"kind\":\"love\",\"topic\":\"관계 리듬 2\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Life reading #2 expected 201, got $HTTP_STATUS: $HTTP_BODY"
R2_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.rewarded === true && d.rewardPoints === 15 && d.dailyRewardsUsed === 2')
[ "$R2_OK" = "true" ] || fail "Life reading #2 unexpected: $HTTP_BODY"

http_req POST "$BASE_URL/api/pets/${LIFE_PET_ID}/life/reading" "{\"nickname\":\"${NICK}\",\"kind\":\"saju\",\"topic\":\"세번째 운세 3\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Life reading #3 expected 201, got $HTTP_STATUS: $HTTP_BODY"
R3_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.rewarded === false && d.rewardPoints === 0 && d.dailyRewardsUsed === 2')
[ "$R3_OK" = "true" ] || fail "Life reading 2/day cap guard failed: $HTTP_BODY"
pass "Life Saju readings & 2/day reward cap verified (15P, 15P, then 0P)"

# 7. Earn XP/Points & Live Evolution Trigger (Form I -> Form II)
for idx in 1 2 3 4; do
  http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/tasks" "{\"nickname\":\"${NICK}\",\"title\":\"고난도 훈련_${idx}_${RUN_ID}\",\"difficulty\":3,\"phase\":1}"
  [ "$HTTP_STATUS" -eq 201 ] || fail "Hard task #${idx} create failed: $HTTP_BODY"
  TID=$(json_eval "$HTTP_BODY" 'd.task && d.task.id')
  http_req POST "$BASE_URL/api/tasks/${TID}/complete" "{\"nickname\":\"${NICK}\",\"reflectionText\":\"인증 완료 #${idx}\"}"
  [ "$HTTP_STATUS" -eq 200 ] || fail "Hard task #${idx} complete failed: $HTTP_BODY"
done

http_req GET "$BASE_URL/api/pets/${GOAL_PET_ID}/evolve?nickname=${NICK}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Evolution status expected 200, got $HTTP_STATUS: $HTTP_BODY"
ELIGIBLE=$(json_eval "$HTTP_BODY" 'd.ok === true && d.eligibility && d.eligibility.eligible === true && d.eligibility.nextStage === 2')
[ "$ELIGIBLE" = "true" ] || fail "Pet should be eligible for Form II evolution: $HTTP_BODY"

http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/evolve" "{\"nickname\":\"${NICK}\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Evolution trigger expected 200, got $HTTP_STATUS: $HTTP_BODY"
EVOLVED_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.pet && d.pet.formStage === 2 && Array.isArray(d.evolutionHistory) && d.evolutionHistory.length >= 1')
[ "$EVOLVED_OK" = "true" ] || fail "Evolution result unexpected: $HTTP_BODY"
pass "Live evolution Form I -> Form II verified (EvolutionLog recorded)"

# 8. Hybrid Shop Ownership (room_theme 409 already_owned vs furniture qty=2 + move_place + recall)
# Current points: 30 + 30 + 4*45 = 240P
http_req POST "$BASE_URL/api/shop/buy" "{\"nickname\":\"${NICK}\",\"itemId\":\"theme_gym\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Buy theme_gym expected 200, got $HTTP_STATUS: $HTTP_BODY"

http_req POST "$BASE_URL/api/shop/buy" "{\"nickname\":\"${NICK}\",\"itemId\":\"theme_gym\"}"
[ "$HTTP_STATUS" -eq 409 ] || fail "Duplicate theme_gym expected 409, got $HTTP_STATUS: $HTTP_BODY"
DUP_CODE=$(json_eval "$HTTP_BODY" 'd.ok === false && d.error === "already_owned"')
[ "$DUP_CODE" = "true" ] || fail "Duplicate theme error mismatch: $HTTP_BODY"
pass "Hybrid shop room_theme single-unlock & 409 already_owned verified"

# Buy 2x books_stack (40P each = 80P; remaining 240 - 120 - 80 = 40P)
http_req POST "$BASE_URL/api/shop/buy" "{\"nickname\":\"${NICK}\",\"itemId\":\"books_stack\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Buy books_stack #1 failed: $HTTP_BODY"
http_req POST "$BASE_URL/api/shop/buy" "{\"nickname\":\"${NICK}\",\"itemId\":\"books_stack\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Buy books_stack #2 failed: $HTTP_STATUS: $HTTP_BODY"
QTY2_OK=$(json_eval "$HTTP_BODY" 'd.inventoryItem && d.inventoryItem.quantity === 2')
[ "$QTY2_OK" = "true" ] || fail "Expected books_stack quantity=2: $HTTP_BODY"

# Place 1 in Goal pet room, 1 in Life pet room
http_req PATCH "$BASE_URL/api/pets/${GOAL_PET_ID}/room" "{\"nickname\":\"${NICK}\",\"action\":{\"action\":\"place\",\"itemId\":\"books_stack\",\"x\":4,\"y\":4,\"rotation\":0}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Place books_stack #1 failed: $HTTP_BODY"
http_req PATCH "$BASE_URL/api/pets/${LIFE_PET_ID}/room" "{\"nickname\":\"${NICK}\",\"action\":{\"action\":\"place\",\"itemId\":\"books_stack\",\"x\":5,\"y\":5,\"rotation\":90}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Place books_stack #2 failed: $HTTP_BODY"

# Move from Life pet room to Goal pet room (6,6)
http_req PATCH "$BASE_URL/api/pets/${GOAL_PET_ID}/room" "{\"nickname\":\"${NICK}\",\"action\":{\"action\":\"move_place\",\"fromPetId\":${LIFE_PET_ID},\"itemId\":\"books_stack\",\"x\":6,\"y\":6,\"rotation\":180}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Move books_stack failed: $HTTP_BODY"
MOVED_PLACEMENT_ID=$(json_eval "$HTTP_BODY" '((d.room && d.room.furniture || []).find(x => x.itemId === "books_stack" && x.x === 6 && x.y === 6) || {}).id')
[ -n "$MOVED_PLACEMENT_ID" ] || fail "Moved furniture missing at (6,6): $HTTP_BODY"

# Recall moved placement back to inventory
http_req PATCH "$BASE_URL/api/pets/${GOAL_PET_ID}/room" "{\"nickname\":\"${NICK}\",\"action\":{\"action\":\"recall\",\"placementId\":${MOVED_PLACEMENT_ID}}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Recall furniture failed: $HTTP_BODY"

http_req GET "$BASE_URL/api/inventory?nickname=${NICK}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Inventory fetch failed: $HTTP_BODY"
INV_OK=$(json_eval "$HTTP_BODY" '(() => { const b = (d.items || []).find(i => i.itemId === "books_stack"); return Boolean(b && b.ownedQty === 2 && b.usedQty === 1 && b.availableQty === 1); })()')
[ "$INV_OK" = "true" ] || fail "Expected books_stack owned=2 used=1 available=1: $HTTP_BODY"
pass "Hybrid shop quantity=2 furniture placement, cross-room move_place, and recall verified"

# 9. Friend Visit + Guestbook + Saju Compatibility
http_req GET "$BASE_URL/api/friends/jisu?nickname=${NICK}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Friend visit jisu expected 200, got $HTTP_STATUS: $HTTP_BODY"
FRIEND_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.friend && d.friend.nickname === "jisu" && Array.isArray(d.pets) && d.pets.length >= 1')
[ "$FRIEND_OK" = "true" ] || fail "Friend visit unexpected payload: $HTTP_BODY"

http_req POST "$BASE_URL/api/friends/jisu/guestbook" "{\"authorNickname\":\"${NICK}\",\"content\":\"${GUESTBOOK_TEXT}\"}"
[ "$HTTP_STATUS" -eq 201 ] || fail "Guestbook post expected 201, got $HTTP_STATUS: $HTTP_BODY"
GB_OK=$(json_eval "$HTTP_BODY" "d.ok === true && d.entry && d.entry.content === \"${GUESTBOOK_TEXT}\"")
[ "$GB_OK" = "true" ] || fail "Guestbook entry mismatch: $HTTP_BODY"

http_req POST "$BASE_URL/api/friends/jisu/compat" "{\"nickname\":\"${NICK}\",\"petId\":${LIFE_PET_ID}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Friend compat expected 200, got $HTTP_STATUS: $HTTP_BODY"
COMPAT_OK=$(json_eval "$HTTP_BODY" 'Boolean(d.ok === true && d.compatibility && typeof d.compatibility.score === "number" && d.mySaju && d.friendSaju)')
[ "$COMPAT_OK" = "true" ] || fail "Friend compat payload unexpected: $HTTP_BODY"
pass "Friend room visit, guestbook write, and Saju compatibility verified"

# 10. Crisis Pre-Filter Block & Assert NOT Saved in Chat History
http_req POST "$BASE_URL/api/pets/${GOAL_PET_ID}/chat" "{\"nickname\":\"${NICK}\",\"message\":\"${CRISIS_TEXT}\"}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Crisis chat expected 200 safety response, got $HTTP_STATUS: $HTTP_BODY"
SAFETY_OK=$(json_eval "$HTTP_BODY" 'd.ok === true && d.safetyBlocked === true && d.safetyKind === "crisis" && String(d.reply || "").includes("109")')
[ "$SAFETY_OK" = "true" ] || fail "Crisis pre-filter response invalid: $HTTP_BODY"

http_req GET "$BASE_URL/api/pets/${GOAL_PET_ID}/chat?nickname=${NICK}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Chat history fetch failed: $HTTP_STATUS: $HTTP_BODY"
NOT_SAVED=$(json_eval "$HTTP_BODY" "!JSON.stringify(d.messages || []).includes(\"${CRISIS_TEXT}\")")
[ "$NOT_SAVED" = "true" ] || fail "Crisis message leaked into saved chat history!"
pass "Crisis pre-filter blocked with hotline 109 and NOT persisted in chat history"

# 11. SSE Stream Event Delivery
SSE_TMP=$(mktemp)
curl -N -s "${BASE_URL}/api/events/stream?nickname=${NICK}" > "$SSE_TMP" &
SSE_PID=$!

# Wait briefly for stream subscription to register
sleep 0.6

http_req PATCH "$BASE_URL/api/pets/${GOAL_PET_ID}/room" "{\"nickname\":\"${NICK}\",\"action\":{\"action\":\"set_theme\",\"themeId\":\"theme_gym\"}}"
[ "$HTTP_STATUS" -eq 200 ] || fail "Room theme update for SSE test failed: $HTTP_BODY"

SSE_FOUND=false
for _ in $(seq 1 20); do
  if grep -q '"type":"room_updated"' "$SSE_TMP" 2>/dev/null; then
    SSE_FOUND=true
    break
  fi
  sleep 0.15
done

[ "$SSE_FOUND" = "true" ] || {
  echo "SSE buffer:"
  cat "$SSE_TMP" || true
  fail "SSE stream did not receive room_updated event"
}
pass "SSE stream delivered real-time room_updated event"

echo "=== ALL ${PASS_COUNT} CHECKS PASSED (${NICK}) ==="
