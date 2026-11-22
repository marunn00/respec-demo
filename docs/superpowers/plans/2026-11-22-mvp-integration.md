# re:spec MVP Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the four merged pieces (API, mobile web, desktop pet, OpenClaw skill) into one demo-ready MVP: real OpenClaw chat, trustworthy API behavior pinned by tests, honest mobile error states, and one-command demo setup.

**Architecture:** `apps/web` (Next.js + Prisma/SQLite) stays the single server. `/api/pet/chat` shells out to `openclaw agent --local --json` (the Gateway is WebSocket-only, so there is no HTTP endpoint to call) with a per-nickname session id; OpenClaw calls the two quest tools through the `respec-pet` MCP server, which calls the same web API. Everything falls back to canned replies after 8 seconds.

**Tech Stack:** Next.js 15, Prisma 6 + SQLite, Vitest (new), Electron, OpenClaw 2026.11.2 with `exaone/k-exaone_v2.5` (dev) and LM Studio (demo, later).

**Spec:** `docs/respec-mvp-detailed.pdf`, `docs/respec-mvp-simple.pdf`, `docs/CONTRACT.md`, `docs/openclaw-setup.md`

## Global Constraints

- No paid APIs or subscription models in the service or demo. Dev model for OpenClaw is `exaone/k-exaone_v2.5`; demo model is LM Studio local (switch is out of scope here).
- Users are 만 14세 이상 only for now. Nickname-only login, no passwords.
- Pet reply style: 반말 + emoji, 2 sentences max. All UI copy in Korean.
- Chat requests time out at 8 seconds and return a fallback line instead of an error (`/api/pet/chat` never returns 5xx for AI problems).
- API shape is `{ ok: boolean, ... }`; errors are `{ ok: false, error: string }` with a 4xx status (CONTRACT.md).
- Coordinates 0~7; each cell holds at most one placed item.
- Work stays in the owned areas of CONTRACT.md; the schema in `apps/web/prisma/schema.prisma` does not change.
- Demo commands must exist at the repo root: `npm run seed`, `npm run dev:web`, `npm run dev:pet` (spec runbook, slide 8).

## Review Focus

- A user completes a goal that is already completed, or has never created one: must not pay twice, and the two cases must be distinguishable (`alreadyCompleted: true` vs a clear "no goal" error). Pinned in Task 1.
- Nickname with surrounding spaces, empty string, or 100+ characters: trimmed, rejected when empty, capped at 20 characters. Pinned in Task 1.
- Two simultaneous purchases when the balance covers only one: exactly one succeeds. Pinned in Task 1.
- OpenClaw missing, hanging, exiting non-zero, or printing garbage: `/api/pet/chat` answers 200 with a fallback within 8 seconds. Pinned in Task 2.
- Mobile web while the API is down: a visible Korean error banner, no invented friends or purchases from mock data. Pinned in Task 3.

---

## File Structure

- `apps/web/vitest.config.ts`, `apps/web/tests/helpers/db.ts`: test harness (isolated SQLite file per run).
- `apps/web/tests/api/*.test.ts`: API behavior tests, one file per area (quests, shop, users, chat).
- `apps/web/src/lib/openclaw.ts`: OpenClaw bridge (process call, parsing, fallback).
- `apps/web/src/app/api/quests/complete/route.ts`, `users/enter/route.ts`, `shop/buy/route.ts`: fixes driven by Task 1 tests.
- `apps/web/src/app/room/[nickname]/page.tsx`: remove silent mock fallback (Task 3).
- `package.json` (repo root), `scripts/demo-check.sh`: demo runbook commands and smoke check (Task 4).
- `docs/openclaw-setup.md`: record the verified OpenClaw commands (Task 2).

---

### Task 1: API test harness and contract fixes

**Files:**
- Create: `apps/web/vitest.config.ts`, `apps/web/tests/helpers/db.ts`, `apps/web/tests/api/quests.test.ts`, `apps/web/tests/api/users.test.ts`, `apps/web/tests/api/shop.test.ts`
- Modify: `apps/web/package.json` (add `vitest` dev dependency and `"test": "vitest run"`), `apps/web/src/app/api/quests/complete/route.ts`, `apps/web/src/app/api/users/enter/route.ts`, `apps/web/src/app/api/shop/buy/route.ts`

**Interfaces:**
- Consumes: route handlers `POST` exported from each `route.ts`, called with a `Request` carrying a JSON body.
- Produces: `resetDb(): Promise<void>` in `tests/helpers/db.ts` (runs `prisma migrate deploy` once against `file:./test.db`, then clears all tables and re-inserts the 6 catalog items and user `demo` with 0 points); `post(handler, body): Promise<{ status: number; json: any }>`.

- [ ] **Step 1: Install Vitest, add the harness** with `DATABASE_URL=file:./test.db` set by `vitest.config.ts` (`test.env`), sequential test files (`fileParallelism: false`), and `tests/helpers/db.ts` as described above. Add `test.db*` to `.gitignore`.
- [ ] **Step 2: Write failing tests** in `quests.test.ts`:
  - `complete_twice_returns_alreadyCompleted`: create quest, complete (points 100), complete again → status 200, `{ ok: true, alreadyCompleted: true, reward: 0, points: 100 }`.
  - `complete_without_any_quest_is_404`: status 404, `ok: false`, error contains "목표".
  - `complete_picks_latest_pending_quest`: create "A" then "B", complete once → quest "B" is completed, "A" is not.
- [ ] **Step 3: Write failing tests** in `users.test.ts`: `enter_trims_nickname` (`"  jisu "` resolves to existing `jisu`), `enter_rejects_empty_nickname` (400), `enter_caps_nickname_at_20` (a 100-char nickname is stored as its first 20 characters).
- [ ] **Step 4: Write failing test** in `shop.test.ts`: `concurrent_buys_with_one_price_of_balance_only_one_succeeds` — user with exactly 100 points, `Promise.all` of two `desk` purchases → exactly one 200 and one 400, final points 0, exactly one RoomItem.
- [ ] **Step 5: Run** `cd apps/web && npm test`. Expected: the new tests FAIL for the reasons above (harness itself must run).
- [ ] **Step 6: Implement fixes:** in `quests/complete`, when no pending quest exists, look for the latest completed quest and return `alreadyCompleted: true` (200); only when the user has no quest at all return 404. In `users/enter`, trim and cap the nickname at 20 characters and reject empty. In `shop/buy`, make the balance check and decrement a single conditional update inside the transaction (`updateMany` where `points >= price`), failing the transaction when zero rows change.
- [ ] **Step 7: Run** `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 8: Commit** `git add apps/web && git commit -m "test: API harness; fix duplicate-complete, nickname, concurrent buy"`

---

### Task 2: OpenClaw chat bridge (real call, safe fallback)

**Files:**
- Modify: `apps/web/src/lib/openclaw.ts`, `apps/web/src/app/api/pet/chat/route.ts`, `docs/openclaw-setup.md`
- Test: `apps/web/tests/api/chat.test.ts`, `apps/web/tests/fixtures/fake-openclaw.sh`

**Interfaces:**
- Consumes: Task 1 harness (`resetDb`, `post`).
- Produces: `callOpenClaw(nickname: string, message: string): Promise<{ reply: string; source: "openclaw" | "fallback" }>` reading `OPENCLAW_BIN` (default `openclaw`) and `OPENCLAW_TIMEOUT_MS` (default `8000`). The process is started with `execFile` (never a shell) as `agent --local --json --session-id respec-<nickname> --message <message>`.

- [ ] **Step 1: One-time OpenClaw setup (needs the user's `~/.openclaw`, back it up first).** Register the MCP server (`openclaw mcp add respec-pet …` per `docs/openclaw-setup.md`), install the skill, then run `openclaw agent --local --json --session-id respec-demo --message "오늘 영어 단어 30개 외울게"` with the web server running. Expected: exit 0, JSON output containing the reply text, and a new Quest row for `demo`. Record the working command and the JSON field that holds the reply text in `docs/openclaw-setup.md`. If the tool call does not happen, record the exact failure; the reply path (Step 3 onward) still ships.
- [ ] **Step 2: Write failing tests** in `chat.test.ts`, pointing `OPENCLAW_BIN` at `fake-openclaw.sh` (a script whose behavior is chosen by an env var: print valid JSON, sleep, exit 1, or print non-JSON):
  - `returns_openclaw_reply_when_process_succeeds` → `source: "openclaw"` and the reply text from the JSON.
  - `falls_back_when_process_exits_nonzero`, `falls_back_on_garbage_output`, `falls_back_when_binary_missing` → status 200, `source: "fallback"`.
  - `falls_back_within_timeout` with `OPENCLAW_TIMEOUT_MS=500` and a 3 second sleep → returns in under 1.5 seconds.
  - `shell_metacharacters_in_message_are_passed_literally` (message `"; touch /tmp/pwned"`): the fake script records its argv; no file is created and argv contains the message unchanged.
- [ ] **Step 3: Run** `npm test -- chat`. Expected: FAIL (old implementation posts to a made-up URL).
- [ ] **Step 4: Implement `callOpenClaw`** with `execFile`, the timeout, the JSON parse from Step 1, and fallback on every error. Update the chat route to return `{ ok: true, reply, points, quests }` unchanged in shape and to never throw on bridge errors.
- [ ] **Step 5: Run** `npm test && npx tsc --noEmit && npm run lint`. Expected: pass.
- [ ] **Step 6: Live check** (real binary, server running): `curl -s -X POST localhost:3000/api/pet/chat -H 'content-type: application/json' -d '{"nickname":"demo","message":"오늘 영어 단어 30개 외울게"}'` returns a Korean reply with `source` openclaw, and `GET /api/room/demo` shows the new quest. Report the output verbatim, including how long it took.
- [ ] **Step 7: Commit** `git add apps/web docs && git commit -m "feat: real OpenClaw chat bridge with fallback"`

---

### Task 3: Mobile web — honest errors instead of mock data

**Files:**
- Modify: `apps/web/src/app/room/[nickname]/page.tsx` (mock fallbacks at roughly lines 27-54, 148, 186), `apps/web/src/components/` (an `ErrorBanner` component if none exists)
- Delete: `apps/web/src/components/mockData.ts` once nothing imports it

**Interfaces:**
- Consumes: `GET /api/room/[nickname]`, `POST /api/shop/buy`, `POST /api/room/place`, `POST /api/guestbook` as in CONTRACT.md.
- Produces: the page keeps the last successful data on screen and shows a Korean banner ("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.") while any request is failing; purchases, placements and guestbook posts are never shown as done unless the API answered `ok: true`.

- [ ] **Step 1: Remove the `MOCK_USERS` fallbacks** (initial state, polling failure, and the two action failures); friends come from the seeded API users `jisu` and `hyunwoo`. Add the banner.
- [ ] **Step 2: Verify with the server stopped.** Open `http://localhost:3000/room/demo` in a browser (agent-browser skill), take a screenshot. Expected: banner visible, no `jisu`/`hyunwoo` room invented from mock data.
- [ ] **Step 3: Verify with the server running.** Run the seed, then in the browser: complete a goal via `POST /api/quests/complete` for `demo`, buy the desk in the shop tab, place it on cell (3,4), reload. Expected: desk still at (3,4) after reload; points header shows the new balance. Post a guestbook line in the `jisu` room; it appears at the top. Screenshot each state.
- [ ] **Step 4: Run** `npx tsc --noEmit && npm run lint && npm run build`. Expected: pass.
- [ ] **Step 5: Commit** `git add apps/web && git commit -m "fix(mobile): show errors instead of mock data"`

---

### Task 4: Demo runbook commands and smoke check

**Files:**
- Create: `package.json` (repo root), `scripts/demo-check.sh`
- Modify: `.env.example`, `README.md`

**Interfaces:**
- Consumes: scripts of `apps/web` (`seed`, `dev`) and `apps/desktop-pet` (`start`); `PUBLIC_HOST` and `PORT` from `.env.example`.
- Produces: root scripts `seed`, `dev:web`, `dev:pet`, `check` (runs `scripts/demo-check.sh`). `demo-check.sh` takes an optional base URL (default `http://localhost:3000`) and exits non-zero on the first failed step.

- [ ] **Step 1: Create the root `package.json`** with the four scripts delegating via `npm --prefix`.
- [ ] **Step 2: Write `scripts/demo-check.sh`** codifying the manual end-to-end sequence already run on 2026-11-22: enter `demo`; buy with 0 points → 400; create and complete a quest → points 100; complete again → `alreadyCompleted: true`; buy the desk; place at (3,4); place out of range (8,0) → 400; place a second item on an occupied cell → 400; retrieve; post a guestbook line to `jisu`; fetch `/`, `/room/demo`, `/room/jisu` → 200. Each step prints `OK <step>` or `FAIL <step>` with the response body.
- [ ] **Step 3: Run** `npm run seed && npm run dev:web` (background), then `npm run check`. Expected: every line `OK`, exit 0. Run `npm run seed` again afterwards to restore the clean demo state.
- [ ] **Step 4: LAN check.** With `PUBLIC_HOST` set to the Mac's address from `ipconfig getifaddr en0`, run `npm run check -- http://$PUBLIC_HOST:3000`. Expected: same result over the LAN address (what the phone will use). Document in `README.md` the 5-step demo setup from slide 8.
- [ ] **Step 5: Commit** `git add package.json scripts README.md .env.example && git commit -m "feat: demo runbook scripts and smoke check"`

---

## Out of Scope (decided)

- LM Studio switch and tool-call success-rate comparison (deferred by the user).
- Designer PNG assets (placeholders stay), friend adding, 사주 mode, age gate UI (planned next, after naming).
- Ownership checks on `/api/room/place` (contract has no nickname field; revisit with auth).
