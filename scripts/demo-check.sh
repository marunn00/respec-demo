#!/usr/bin/env bash
set -euo pipefail

WITH_MODEL=false
BASE_URL="http://localhost:3000"

for arg in "$@"; do
  if [ "$arg" = "--with-model" ]; then
    WITH_MODEL=true
  elif [[ "$arg" =~ ^https?:// ]]; then
    BASE_URL="$arg"
  fi
done

BASE_URL="${BASE_URL%/}"

echo "Running demo smoke check against $BASE_URL (with-model=$WITH_MODEL) ..."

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
        echo "FAIL network error connecting to $url"
        rm -f "$tmp_res"
        exit 1
      }
  else
    status_code=$(curl -s -S -w "%{http_code}" -X "$method" "$url" \
      -o "$tmp_res" 2>&1) || {
        echo "FAIL network error connecting to $url"
        rm -f "$tmp_res"
        exit 1
      }
  fi
  HTTP_STATUS="$status_code"
  HTTP_BODY=$(cat "$tmp_res")
  rm -f "$tmp_res"
}

# ==========================================
# Legacy Core Checks (1 ~ 12)
# ==========================================

# 1. enter demo
http_req POST "$BASE_URL/api/users/enter" '{"nickname":"demo"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.user && d.user.nickname === "demo" ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK enter demo: $HTTP_BODY"
else
  echo "FAIL enter demo: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 2. buy with 0 points -> 400
http_req POST "$BASE_URL/api/shop/buy" '{"nickname":"demo","itemCode":"desk"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 400 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK buy with 0 points: $HTTP_BODY"
else
  echo "FAIL buy with 0 points: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 3. create a quest
http_req POST "$BASE_URL/api/quests/create" '{"nickname":"demo","title":"발표 준비"}'
QUEST_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.quest && d.quest.id ? d.quest.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ -n "$QUEST_ID" ]; then
  echo "OK create quest: $HTTP_BODY"
else
  echo "FAIL create quest: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 4. complete a quest -> points 100
http_req POST "$BASE_URL/api/quests/complete" "{\"nickname\":\"demo\",\"questId\":$QUEST_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.points === 100 ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK complete quest: $HTTP_BODY"
else
  echo "FAIL complete quest: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 5. complete again -> alreadyCompleted: true
http_req POST "$BASE_URL/api/quests/complete" "{\"nickname\":\"demo\",\"questId\":$QUEST_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.alreadyCompleted === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK complete quest again: $HTTP_BODY"
else
  echo "FAIL complete quest again: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 6. buy the desk
http_req POST "$BASE_URL/api/shop/buy" '{"nickname":"demo","itemCode":"desk"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK buy desk: $HTTP_BODY"
else
  echo "FAIL buy desk: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# Retrieve demo desk item id
http_req GET "$BASE_URL/api/room/demo"
DESK_ITEM_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); const item = (d.inventory || []).find(i => i.itemCode === "desk"); console.log(item ? item.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ -z "$DESK_ITEM_ID" ]; then
  echo "FAIL find desk in demo inventory: $HTTP_BODY"
  exit 1
fi

# 7. place at (3,4)
http_req POST "$BASE_URL/api/room/place" "{\"roomItemId\":$DESK_ITEM_ID,\"x\":3,\"y\":4,\"isPlaced\":true}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK place at (3,4): $HTTP_BODY"
else
  echo "FAIL place at (3,4): (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 8. place out of range (8,0) -> 400
http_req POST "$BASE_URL/api/room/place" "{\"roomItemId\":$DESK_ITEM_ID,\"x\":8,\"y\":0,\"isPlaced\":true}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 400 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK place out of range (8,0): $HTTP_BODY"
else
  echo "FAIL place out of range (8,0): (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 9. place a second item on an occupied cell -> 400
http_req GET "$BASE_URL/api/room/jisu"
JISU_OTHER_ITEM_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); const item = (d.placed || []).find(i => !(i.x === 3 && i.y === 4)); console.log(item ? item.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ -z "$JISU_OTHER_ITEM_ID" ]; then
  echo "FAIL find jisu other item to test occupied cell: $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/room/place" "{\"roomItemId\":$JISU_OTHER_ITEM_ID,\"x\":3,\"y\":4,\"isPlaced\":true}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 400 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK place a second item on an occupied cell: $HTTP_BODY"
else
  echo "FAIL place a second item on an occupied cell: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 10. retrieve
http_req POST "$BASE_URL/api/room/place" "{\"roomItemId\":$DESK_ITEM_ID,\"isPlaced\":false}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK retrieve: $HTTP_BODY"
else
  echo "FAIL retrieve: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 11. post a guestbook line to jisu
http_req POST "$BASE_URL/api/guestbook" '{"ownerNickname":"jisu","authorName":"demo","message":"방 너무 예쁘다!"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK post a guestbook line to jisu: $HTTP_BODY"
else
  echo "FAIL post a guestbook line to jisu: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 12. fetch /, /room/demo, /room/jisu -> 200
http_req GET "$BASE_URL/"
if [ "$HTTP_STATUS" -eq 200 ]; then
  echo "OK fetch /: $HTTP_BODY"
else
  echo "FAIL fetch /: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

http_req GET "$BASE_URL/room/demo"
if [ "$HTTP_STATUS" -eq 200 ]; then
  echo "OK fetch /room/demo: $HTTP_BODY"
else
  echo "FAIL fetch /room/demo: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

http_req GET "$BASE_URL/room/jisu"
if [ "$HTTP_STATUS" -eq 200 ]; then
  echo "OK fetch /room/jisu: $HTTP_BODY"
else
  echo "FAIL fetch /room/jisu: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# ==========================================
# Goal Pets New Flow Checks (13 ~ 24)
# ==========================================
echo "--- Running Goal Pets new flow check ---"

# Dynamic unique nicknames per run for idempotent re-runs (<= 20 chars)
RUN_SUFFIX=$(node -e 'console.log(Date.now().toString(36).slice(-5) + Math.floor(Math.random()*1000).toString(36))')
DEMO_USER="du_${RUN_SUFFIX}"
TEEN_USER="td_${RUN_SUFFIX}"
MINOR_NO_BY="mn_${RUN_SUFFIX}"
MINOR_UNDER14="mu_${RUN_SUFFIX}"

# 13. Age gate rejection cases (missing birthYear -> 400, under 14 -> 403)
http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"$MINOR_NO_BY\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false && d.error === "birthyear_required" ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 400 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK age gate rejection (missing birthYear -> 400): $HTTP_BODY"
else
  echo "FAIL age gate rejection (missing birthYear): (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"$MINOR_UNDER14\",\"birthYear\":2016}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false && d.error === "under_age" ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 403 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK age gate rejection (under 14 -> 403): $HTTP_BODY"
else
  echo "FAIL age gate rejection (under 14): (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 14. Enter valid new adult user
http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"$DEMO_USER\",\"birthYear\":2000}"
OK_VAL=$(node -e "try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.user && d.user.nickname === '$DEMO_USER' ? 'true' : 'false'); } catch { console.log('false'); }" "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK enter new adult user: $HTTP_BODY"
else
  echo "FAIL enter new adult user: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 15. Create goal for demouser
http_req POST "$BASE_URL/api/goals" "{\"nickname\":\"$DEMO_USER\",\"category\":\"study\",\"petSpecies\":\"cat\",\"petName\":\"나비\",\"title\":\"알고리즘 정복\"}"
DEMO_GOAL_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.goal && d.goal.id ? d.goal.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ -n "$DEMO_GOAL_ID" ]; then
  echo "OK create goal: $HTTP_BODY"
else
  echo "FAIL create goal: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 16. Crisis keyword interview response safety check
http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/interview" "{\"nickname\":\"$DEMO_USER\",\"key\":\"feeling\",\"answer\":\"너무 힘들어서 다 끝내고 싶고 죽고 싶어\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.safety && d.safety.kind === "crisis" ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK interview crisis safety intercept: $HTTP_BODY"
else
  echo "FAIL interview crisis safety intercept: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# Verify crisis answer was not stored in interviewJson
http_req GET "$BASE_URL/api/goals/$DEMO_GOAL_ID?nickname=$DEMO_USER"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); const str = JSON.stringify(d.goal || {}); console.log(!str.includes("죽고 싶어") ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK interview crisis answer not saved to DB: $HTTP_BODY"
else
  echo "FAIL interview crisis answer was saved to DB: $HTTP_BODY"
  exit 1
fi

# 17. Normal interview answer
http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/interview" "{\"nickname\":\"$DEMO_USER\",\"key\":\"target\",\"answer\":\"알고리즘 마스터\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK normal goal interview: $HTTP_BODY"
else
  echo "FAIL normal goal interview: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 18. Minor teen diet goal redirects to healthy habit template
http_req POST "$BASE_URL/api/users/enter" "{\"nickname\":\"$TEEN_USER\",\"birthYear\":2010}"
http_req POST "$BASE_URL/api/goals" "{\"nickname\":\"$TEEN_USER\",\"category\":\"diet\",\"petSpecies\":\"dog\",\"petName\":\"댕이\",\"title\":\"청소년 다이어트\"}"
TEEN_GOAL_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.goal ? d.goal.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
http_req POST "$BASE_URL/api/goals/$TEEN_GOAL_ID/interview" "{\"nickname\":\"$TEEN_USER\",\"key\":\"target\",\"answer\":\"체중 10kg 감량\"}"
http_req POST "$BASE_URL/api/goals/$TEEN_GOAL_ID/plan" "{\"nickname\":\"$TEEN_USER\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.source === "template" && d.plan && Array.isArray(d.plan.phases) ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK minor diet goal habit plan redirect: $HTTP_BODY"
else
  echo "FAIL minor diet goal habit plan redirect: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 19. Adult normal plan generation
http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/plan" "{\"nickname\":\"$DEMO_USER\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.plan ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK adult goal plan generation: $HTTP_BODY"
else
  echo "FAIL adult goal plan generation: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 20. Confirm plan with starter furniture grant (desk at 3,4 and lamp at 4,4)
http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/confirm" "{\"nickname\":\"$DEMO_USER\"}"
OK_VAL=$(node -e 'try {
  const d = JSON.parse(process.argv[1]);
  const hasDesk = (d.starterItems || []).some(i => i.itemCode === "desk" && i.x === 3 && i.y === 4);
  const hasLamp = (d.starterItems || []).some(i => i.itemCode === "lamp" && i.x === 4 && i.y === 4);
  console.log(d.ok === true && d.bonusPaid === 50 && hasDesk && hasLamp ? "true" : "false");
} catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK confirm plan and grant starter furniture: $HTTP_BODY"
else
  echo "FAIL confirm plan and grant starter furniture: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# Idempotent second confirm on same goal (starterItems must be empty array, no duplicate furniture)
http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/confirm" "{\"nickname\":\"$DEMO_USER\"}"
OK_VAL=$(node -e 'try {
  const d = JSON.parse(process.argv[1]);
  console.log(d.ok === true && Array.isArray(d.starterItems) && d.starterItems.length === 0 && d.bonusPaid === 0 ? "true" : "false");
} catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK confirm plan idempotency (no duplicate starter items): $HTTP_BODY"
else
  echo "FAIL confirm plan idempotency: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 21. Fetch tasks and complete task with idempotency check
http_req GET "$BASE_URL/api/tasks?nickname=$DEMO_USER"
DEMO_TASK_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.tasks && d.tasks.length > 0 ? d.tasks[0].id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ -z "$DEMO_TASK_ID" ]; then
  echo "FAIL find task for $DEMO_USER: $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/tasks/complete" "{\"nickname\":\"$DEMO_USER\",\"taskId\":$DEMO_TASK_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.alreadyCompleted === false && d.reward > 0 ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK complete task first time: $HTTP_BODY"
else
  echo "FAIL complete task first time: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/tasks/complete" "{\"nickname\":\"$DEMO_USER\",\"taskId\":$DEMO_TASK_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.alreadyCompleted === true && d.reward === 0 ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK complete task duplicate prevention: $HTTP_BODY"
else
  echo "FAIL complete task duplicate prevention: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 22. Cross-user access denial (TEEN_USER cannot complete or confirm DEMO_USER resources)
http_req POST "$BASE_URL/api/tasks/complete" "{\"nickname\":\"$TEEN_USER\",\"taskId\":$DEMO_TASK_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 404 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK cross-user task access blocked (404): $HTTP_BODY"
else
  echo "FAIL cross-user task access was not blocked: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/goals/$DEMO_GOAL_ID/confirm" "{\"nickname\":\"$TEEN_USER\"}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === false ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 404 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK cross-user goal access blocked (404): $HTTP_BODY"
else
  echo "FAIL cross-user goal access was not blocked: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 23. Room response: pets, todaySummary, streak, placed starter items
http_req GET "$BASE_URL/api/room/$DEMO_USER"
OK_VAL=$(node -e 'try {
  const d = JSON.parse(process.argv[1]);
  const hasPets = Array.isArray(d.pets) && d.pets.length > 0 && d.pets[0].petSpecies === "cat";
  const hasSummary = d.todaySummary && typeof d.todaySummary.done === "number" && typeof d.todaySummary.total === "number";
  const hasStreak = typeof d.streak === "number" && d.streak >= 1;
  const hasPlacedDesk = (d.placed || []).some(p => p.itemCode === "desk" && p.x === 3 && p.y === 4);
  const hasPlacedLamp = (d.placed || []).some(p => p.itemCode === "lamp" && p.x === 4 && p.y === 4);
  console.log(d.ok === true && hasPets && hasSummary && hasStreak && hasPlacedDesk && hasPlacedLamp ? "true" : "false");
} catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK room response contains pets, todaySummary, streak, and placed starter items: $HTTP_BODY"
else
  echo "FAIL room response validation: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 24. Pet dialogue API: replyParts and action
http_req POST "$BASE_URL/api/pet/chat" "{\"nickname\":\"$DEMO_USER\",\"message\":\"새 목표 시작할래\"}"
OK_VAL=$(node -e 'try {
  const d = JSON.parse(process.argv[1]);
  const hasReplyParts = Array.isArray(d.replyParts) && d.replyParts.length > 0;
  const hasAction = d.action && d.action.type === "open_goal_create";
  console.log(d.ok === true && hasReplyParts && hasAction ? "true" : "false");
} catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK pet chat API replyParts and action: $HTTP_BODY"
else
  echo "FAIL pet chat API replyParts and action: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 25. Optional live model test (--with-model)
if [ "$WITH_MODEL" = "true" ]; then
  echo "--- Running Live Model Tests (--with-model enabled) ---"
  http_req POST "$BASE_URL/api/pet/chat" "{\"nickname\":\"$DEMO_USER\",\"message\":\"오늘 공부 열심히 했어!\"}"
  OK_VAL=$(node -e 'try {
    const d = JSON.parse(process.argv[1]);
    console.log(d.ok === true && Array.isArray(d.replyParts) && d.replyParts.length > 0 ? "true" : "false");
  } catch { console.log("false"); }' "$HTTP_BODY")
  if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
    echo "OK live model dialogue response: $HTTP_BODY"
  else
    echo "FAIL live model dialogue response: (status $HTTP_STATUS) $HTTP_BODY"
    exit 1
  fi
else
  echo "INFO skipping live Ollama model tests (run with --with-model to enable)"
fi

echo "=========================================="
echo "All demo smoke check steps PASSED (24 required steps + model check)."
echo "=========================================="
