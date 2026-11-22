#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
BASE_URL="${BASE_URL%/}"

echo "Running demo smoke check against $BASE_URL ..."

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

echo "--- Running Goal Pets new flow check ---"

# 13. enter with birthYear (new user)
http_req POST "$BASE_URL/api/users/enter" '{"nickname":"demouser","birthYear":2000}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.user && d.user.nickname === "demouser" ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK enter new user with birthYear: $HTTP_BODY"
else
  echo "FAIL enter new user with birthYear: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 14. create goal
http_req POST "$BASE_URL/api/goals" '{"nickname":"demouser","category":"study","petSpecies":"cat","petName":"나비","title":"알고리즘 정복"}'
GOAL_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.goal && d.goal.id ? d.goal.id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ -n "$GOAL_ID" ]; then
  echo "OK create goal: $HTTP_BODY"
else
  echo "FAIL create goal: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 15. interview stub
http_req POST "$BASE_URL/api/goals/$GOAL_ID/interview" '{"nickname":"demouser","key":"target","answer":"알고리즘"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK goal interview: $HTTP_BODY"
else
  echo "FAIL goal interview: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 16. plan stub
http_req POST "$BASE_URL/api/goals/$GOAL_ID/plan" '{"nickname":"demouser"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.plan ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK goal plan: $HTTP_BODY"
else
  echo "FAIL goal plan: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 17. confirm plan
http_req POST "$BASE_URL/api/goals/$GOAL_ID/confirm" '{"nickname":"demouser"}'
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.bonusPaid === 50 ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK confirm goal plan: $HTTP_BODY"
else
  echo "FAIL confirm goal plan: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 18. fetch tasks and complete first task
http_req GET "$BASE_URL/api/tasks?nickname=demouser"
DEMO_TASK_ID=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok && d.tasks && d.tasks.length > 0 ? d.tasks[0].id : ""); } catch { console.log(""); }' "$HTTP_BODY")
if [ -z "$DEMO_TASK_ID" ]; then
  echo "FAIL find task for demouser: $HTTP_BODY"
  exit 1
fi

http_req POST "$BASE_URL/api/tasks/complete" "{\"nickname\":\"demouser\",\"taskId\":$DEMO_TASK_ID}"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && d.reward > 0 ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK complete task: $HTTP_BODY"
else
  echo "FAIL complete task: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

# 19. room shows pets and todaySummary
http_req GET "$BASE_URL/api/room/demouser"
OK_VAL=$(node -e 'try { const d = JSON.parse(process.argv[1]); console.log(d.ok === true && Array.isArray(d.pets) && d.pets.length > 0 && d.todaySummary ? "true" : "false"); } catch { console.log("false"); }' "$HTTP_BODY")
if [ "$HTTP_STATUS" -eq 200 ] && [ "$OK_VAL" = "true" ]; then
  echo "OK room shows pets and todaySummary: $HTTP_BODY"
else
  echo "FAIL room shows pets and todaySummary: (status $HTTP_STATUS) $HTTP_BODY"
  exit 1
fi

echo "All smoke check steps PASSED."
