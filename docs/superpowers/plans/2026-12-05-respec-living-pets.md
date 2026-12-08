# re:spec v3 Living Pets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the v3 re:spec experience (saju + meal living pets, mobile PWA, 2.5D pixel village/room, life engine with proactive contact and web push, Raon local LLM, Mac desktop summon) by Monday 2026-12-07.

**Architecture:** Keep the existing Next.js 15 server (saju, meal, agent, ledger, SSE). Five workstreams build in parallel, each in its own git worktree/branch and owning disjoint files; they meet only through `apps/web/src/lib/contracts.ts` and the existing `UserEvent` SSE types. The coordinator merges W1 → W4 → W3 → W2 → W5 and runs the demo checklist.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, three.js 0.187, Prisma 6 + SQLite, `@respec/pixel-engine` (designer v4), `web-push` (VAPID), Electron 45, KRAFTON llama.cpp `llama-server` (Raon-1 nano), Ollama gemma4:e4b (vision only), vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-respec-living-pets-design.md`

## Global Constraints

- No paid AI API. Text LLM order: Spark only if `LLM_API_KEY` set → Raon (`LOCAL_LLM_BASE_URL`, default `http://127.0.0.1:8000/v1`, `LOCAL_LLM_MODEL` default `Raon-1-nano`) → Ollama → template. Vision unchanged (gemma4:e4b).
- No external deployment. Demo origin is `https://macbookair-1.tail0934b6.ts.net` via `tailscale serve --bg 3000` (tailnet only, never Funnel).
- Users are 14+. Existing `checkRisk`, meal minor rules (`isMealMinor`, no lose/gain under 19, 70% EER floor) must stay on every new path.
- Rewards, kcal, saju values come only from server code; LLM text never states points/XP/kcal it invented (`sanitizeReply` stays on).
- Proactive caps: per pet 4/day, per user 6/day, no push 23:00–07:00 KST (in-app only). Times are Asia/Seoul.
- Original village art: no Animal Crossing characters, buildings or UI copies.
- Existing 157 tests keep passing; every task adds its own tests.
- Copy is Korean, 반말 for pets, plain 해요체 for app UI; no emoji in pet replies (existing rule).
- Mac only for the desktop app this round; add no new macOS-only APIs.
- Workstream file ownership (spec §9, §10.2) is binding; touching another stream's files requires coordinator approval.

## Review Focus

1. Dev clock jumps backward/forward across midnight → daily counters (`contactsToday`, caps) reset by KST date, never double-fire the same rule on the same date. (W4 Task 4.3 test `does_not_refire_same_rule_same_kst_date_after_clock_jump`.)
2. A pet with a risk signal (MealSignal "alert" today) → proactive contact uses only the safety copy path. (W4 Task 4.3 test `risk_signal_forces_safety_copy`.)
3. iPhone Safari not installed as PWA → no push prompt shown, in-app badge still works. (W2 Task 2.2 test `push_prompt_hidden_when_not_standalone_on_ios`.)
4. User with 0 pets or 1 pet → village still renders with empty lots and `+` adopt entry; no crash on missing life-state. (W3 Task 3.1 test `village_layout_with_zero_and_one_pet`; W2 Task 2.4 test `home_renders_empty_state`.)
5. Raon server down → chat still answers via fallback within the chat timeout and source is reported. (W4 Task 4.1 test `falls_back_when_local_llm_unreachable`.)

---

## Task 0 (coordinator, done before dispatch)

- [x] `apps/web/src/lib/contracts.ts` with `PetLifeStateDto`, `InboxThreadDto`, `DevClockDto`, `VillagePetInput`, `VillageEngineApi`, `RECOMMENDED_SPECIES`, `MAX_DESKTOP_PETS`.
- [x] `UserEventType` gains `"life_state_changed" | "inbox_updated"`.
- [x] Commit on `main` before workers branch.

---

## W1 — Pixel engine v4 (branch `v3/w1-pixel`)

### Task 1.1: Swap engine sources to designer v4

**Files:**
- Modify: `packages/pixel-engine/src/{types,palettes,primitives,parts,speciesSprites}.ts` (replace with `~/Downloads/respec-pets-v4.zip` contents)
- Modify: `packages/pixel-engine/src/compositor.ts` only if v4 exports changed names
- Test: `packages/pixel-engine/tests/compositor.test.ts`

**Interfaces:**
- Produces: `SpeciesId` = `"panda"|"deer"|"penguin"|"koala"|"axolotl"|"fox"|"cat"|"redpanda"|"tiger"|"puppy"|"spirit"|"owl"|"dragon"|"shiba"`; `composePetFrame`, `createPetSpriteDataUrl`, `encodeRgbaToPngBytes(width, height, rgba)` unchanged signatures.

- [ ] **Step 1:** Extend `compositor.test.ts` with `it.each(ALL_SPECIES)("renders %s forms 1-3 in 4 facings with binary alpha")` over the 14 ids × forms 1..3 × `front|back|left|right` × states `idle|walk|talk|happy|rest`, asserting length `64*64*4`, alpha ∈ {0,255}, ≥ 300 opaque pixels.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run ../../packages/pixel-engine/tests` → FAIL (unknown species).
- [ ] **Step 3:** Unzip v4 files over `packages/pixel-engine/src/`; fix compile errors in `compositor.ts` against new exports.
- [ ] **Step 4:** Run the same command → PASS; run full `npx vitest run` → all pass.
- [ ] **Step 5:** Commit `feat(pixel-engine): adopt designer pets v4 (14 species)`.

### Task 1.2: Species catalog for adoption

**Files:**
- Modify: `apps/web/src/lib/catalog.ts` (species list section only)
- Test: `apps/web/tests/lib/species-catalog.test.ts`

**Interfaces:**
- Produces: `export const SPECIES_CATALOG: { id: SpeciesId; label: string }[]` (Korean labels: 판다, 사슴, 펭귄, 코알라, 우파루파, 여우, 고양이, 레서판다, 호랑이, 강아지, 정령, 부엉이, 드래곤, 시바) and `export function speciesForCategory(category: PetCategory): SpeciesId[]` (recommended first from `RECOMMENDED_SPECIES`, then the rest).

- [ ] **Step 1:** Test: `speciesForCategory("saju")[0] === "spirit"`, `speciesForCategory("meal")` starts with `["panda","koala","penguin","puppy"]`, length 14, no duplicates; `createPet` accepts `species: "panda"`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; make server species validation accept all 14. **Step 4:** PASS + full suite. **Step 5:** Commit.

---

## W4 — Life engine, push, Raon router (branch `v3/w4-life`)

### Task 4.1: Raon tier in LLM router + server script + eval

**Files:**
- Modify: `apps/web/src/lib/llm/client.ts`
- Create: `scripts/raon-server.sh`, `apps/web/tests/llm-eval/raon-cases.json`, `apps/web/scripts/llm-eval.ts`
- Test: `apps/web/tests/lib/llm-client.test.ts`

**Interfaces:**
- Produces: `LlmSource` adds `"raon"`; `LlmCallConfig` adds `localBaseUrl?: string; localModel?: string; skipLocal?: boolean`.

- [ ] **Step 1:** Tests: `uses_local_openai_endpoint_when_LOCAL_LLM_BASE_URL_set` (mock fetch: first call URL ends `/chat/completions` at the local base, body has `response_format.type === "json_schema"`, result `source === "raon"`); `falls_back_when_local_llm_unreachable` (local fetch rejects → Ollama mock called → `source === "ollama"`, or template when both fail, total < chat timeout).
- [ ] **Step 2:** Run `npx vitest run tests/lib/llm-client.test.ts` → FAIL.
- [ ] **Step 3:** Add local tier between Spark and Ollama reusing `requestSparkJson` (apiKey `"local"`, no semaphore); enabled only when `LOCAL_LLM_BASE_URL` (or config) is set.
- [ ] **Step 4:** PASS + full suite.
- [ ] **Step 5:** `scripts/raon-server.sh`: env `RAON_LLAMA_DIR`, `RAON_GGUF` (default `raon-1-nano-Q8_0_MTP.gguf`), runs `llama-server -m $RAON_GGUF --host 127.0.0.1 --port 8000 --alias Raon-1-nano --ctx-size 16384 --parallel 2 --temp 0.1 --presence-penalty 1.5 --reasoning off --chat-template-kwargs '{"enable_thinking": false}'`; header comment with KRAFTON branch build steps (`-DLLAMA_CURL=OFF -DLLAMA_BUILD_UI=OFF`). Download Q8_0 MTP GGUF and verify SHA256 against the repo's `SHA256SUMS`.
- [ ] **Step 6:** `raon-cases.json` ≥ 30 cases `{input, todos[], expectIntent, expectTaskIndex|null, expectMemory: boolean}` covering completion (incl. second-todo), partial/negation ("하기 싫다", "외우는 중"), memory (exam dates, sleep time), chit-chat; `scripts/llm-eval.ts` prints accuracy, JSON validity, mean latency against `LOCAL_LLM_BASE_URL`.
- [ ] **Step 7:** Commit `feat(llm): Raon local tier, server script, eval set`.

### Task 4.2: Deterministic judgment before LLM (Raon accuracy)

**Files:**
- Create: `apps/web/src/lib/llm/judge.ts`
- Modify: `apps/web/src/lib/llm/agent.ts` (dialogue path: call judge first; few-shot per category in system prompt)
- Test: `apps/web/tests/lib/judge.test.ts`

**Interfaces:**
- Produces: `judgeCompletion(message: string, todos: {id:number;title:string}[]): { taskId: number | null; confidence: "rule" | "ambiguous" | "none" }`; `extractMemoryFact(message: string, now: Date): { key: string; content: string; importance: 1|2|3 } | null` (Korean date/time patterns: 다음주 금요일, 12월 9일, 매일 밤 11시, 시험/중간고사/기말).

- [ ] **Step 1:** Tests: "영어 단어 다 외웠다" with todos [수학 20분, 영어 단어 30개] → taskId of 영어; "수학 하기 싫다" → none; "영어 30개 외우는 중이야" → none; "방금 수학 끝! 영어는 내일" → 수학; "다음주 금요일이 중간고사야" → memory key `exam` with resolved date; "나 매일 밤 11시에 자" → memory key `sleep_time`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; in `agent.ts`, rule result overrides LLM intent/taskIndex; LLM only decides when `ambiguous`; memory from `extractMemoryFact` wins over LLM `memoryNote`.
- [ ] **Step 4:** PASS; existing `tests/lib/agent.test.ts` still PASS.
- [ ] **Step 5:** Run eval against live Raon; record numbers in commit message. Target ≥ 90% judgment, 100% JSON, ≤ 1 s mean. Commit.

### Task 4.3: Life engine (state, routine, contact rules, dev clock)

**Files:**
- Modify: `apps/web/prisma/schema.prisma` (+`PetLifeState`, +`PushSubscription`, +`ChatMessage.readAt DateTime?`)
- Create: `apps/web/src/lib/life/{clock,routine,state,rules,engine}.ts`, `apps/web/src/instrumentation.ts`
- Create: `apps/web/src/app/api/pets/[id]/life-state/route.ts`, `apps/web/src/app/api/dev/clock/route.ts`, `apps/web/src/app/api/inbox/route.ts`, `apps/web/src/app/api/inbox/read/route.ts`
- Modify: `apps/web/tests/helpers/db.ts` (clear new tables)
- Test: `apps/web/tests/lib/life-engine.test.ts`, `apps/web/tests/api/life-inbox.test.ts`

**Interfaces:**
- Consumes: `contracts.ts` DTOs; `generateProactiveGreeting`-style text generation via `callLlmJson`; `computeDailyFortune`; meal service `getMealToday`.
- Produces: `now(): Date` (dev-clock aware), `kstDateKey(d)`; `routineSlotAt(category, d): RoutineSlot`; `locationFor(category, slot): VillageLocation` (saju: night/evening→observatory, meal: meal→kitchen, morning→garden, rest→plaza, else home); `evaluatePet(petId, at): Promise<ContactDecision | null>`; `runLifeTick(at?: Date): Promise<number>` (returns contacts sent); `startLifeTicker()` (60 s interval, idempotent across HMR via `globalThis`).
- Prisma: `PetLifeState { id, petId @unique, mood Int @default(70), energy Int @default(80), lastContactAt DateTime?, contactsDate String @default(""), contactsToday Int @default(0), firedRulesJson String @default("{}"), updatedAt }`; `PushSubscription { id, userId, endpoint @unique, p256dh, auth, createdAt }`.

- [ ] **Step 1:** Tests (`life-engine.test.ts`), using `setDevClock`: `saju_morning_reading_fires_once_between_7_and_10`; `meal_lunch_nudge_at_1330_without_lunch_log` and not when a lunch log exists; `water_nudge_at_15_under_30_percent`; `memory_event_today_cheers_once`; `three_day_absence_hello_no_guilt_words` (reply has none of 왜, 실망, 벌); `caps_pet_4_user_6_per_kst_day`; `no_push_between_23_and_07_but_message_saved`; `does_not_refire_same_rule_same_kst_date_after_clock_jump`; `risk_signal_forces_safety_copy`; mood +8 on meal log/reading, −2 per 6 h idle, floor 10.
- [ ] **Step 2:** FAIL. **Step 3:** Implement rules as pure functions over a snapshot (`rules.ts`), engine persists `firedRulesJson` keyed `rule:kstDate`; text from `callLlmJson` with template fallback; save `ChatMessage{role:"pet", isProactive:true}`, `publishUserEvent({type:"proactive_message"})` and `inbox_updated`, then push (Task 4.4).
- [ ] **Step 4:** API tests (`life-inbox.test.ts`): life-state DTO shape for owner, 404 cross-user; inbox threads sorted by last message desc with unread counts from `readAt null && role=="pet"`; read endpoint zeroes unread; dev clock 404 unless `DEV_CLOCK=1`.
- [ ] **Step 5:** PASS + full suite. **Step 6:** Commit `feat(life): living pet engine, inbox, dev clock`.

### Task 4.4: Web push

**Files:**
- Create: `apps/web/src/lib/push/{vapid,send}.ts`, `apps/web/src/app/api/push/subscribe/route.ts`, `apps/web/src/app/api/push/public-key/route.ts`, `apps/web/scripts/gen-vapid.ts`
- Modify: `apps/web/package.json` (+`web-push`)
- Test: `apps/web/tests/api/push.test.ts`

**Interfaces:**
- Produces: `sendPushToUser(userId, {title, body, url, tag}): Promise<{sent:number; removed:number}>` (removes subscriptions on 404/410); env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.

- [ ] **Step 1:** Tests with `web-push` mocked: subscribe upserts by endpoint; public-key returns null when unset; send prunes 410s; engine calls `sendPushToUser` with `url: "/inbox/<petId>"` outside quiet hours only.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Commit.

### Task 4.5: Demo seed

**Files:** Modify `apps/web/prisma/seed.ts`.
- [ ] Seed user `demo` (birthYear 2004, birthDate 2004-03-15, birthHour 9) with saju pet "별이" (spirit, form 2) and meal pet "콩이" (panda, form 1) with a meal profile (adult, balance) and no lunch log today; `jisu`/`minsu` kept. Test: `tests/api/seed-demo.test.ts` runs the seed function against test DB and asserts the two pets and categories. Commit.

---

## W3 — Village & room 3D (branch `v3/w3-village`)

### Task 3.1: Village layout model (pure, testable)

**Files:**
- Create: `apps/web/src/scene/village/layout.ts`
- Test: `apps/web/tests/scene/village-layout.test.ts`

**Interfaces:**
- Produces: `buildVillageLayout(pets: VillagePetInput[]): VillageLayout` where `VillageLayout = { size: 24; tiles: TileKind[][] /* grass|sand|path|water|bridge|flower|cliff */; heights: number[][] /* 0|1 */; lots: {lotId:number; x:number; z:number; petId:number|null; houseKind:"observatory"|"kitchen"|"cottage"|"empty"}[]; spots: Record<VillageLocation, {x:number; z:number}> }`; `findPath(layout, from, to): {x:number;z:number}[]` (A* on walkable tiles).

- [ ] **Step 1:** Tests: `village_layout_with_zero_and_one_pet` (0 pets → ≥4 lots all `empty`; 1 saju pet → its lot `observatory`); meal pet → `kitchen`; deterministic for same input; every lot and spot reachable by `findPath`; water tiles never walkable except bridge.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Commit.

### Task 3.2: Village renderer + VillageEngineApi

**Files:**
- Create: `apps/web/src/scene/village/{VillageScene,terrain,houses,nature,ambient,VillageApi}.ts`
- Modify: `apps/web/src/scene/DioramaEngine.ts` (route hub mode to the village; keep room mode)
- Modify: `apps/web/src/scene/petBillboard.ts` (path-following walk between spots, `!` badge sprite)

**Interfaces:**
- Consumes: `buildVillageLayout`, `findPath`, `composePetFrame` (v4 species), `scene/clock.ts`.
- Produces: `createVillageEngine(canvas: HTMLCanvasElement, opts: {reducedMotion: boolean}): VillageEngineApi` (contract in `contracts.ts`).

- [ ] **Step 1:** Terrain: two height levels, 16 px nearest-filter pixel textures per tile kind, beach, river + wooden bridge, path, flower patches. Houses: observatory (round roof, telescope, star flag), kitchen cottage (chimney smoke particles, garden beds, well), plaza (notice board, fountain), empty lot sign "새 펫 입양". Nature: trees/grass vertex-shader sway, water ripple, butterflies (day) fireflies (night), cloud shadows. Lighting from `clock.ts` periods + window glow at night.
- [ ] **Step 2:** Camera: fixed quarter view, yaw ±25°, two pinch/wheel zoom stops, drag pan clamped to island; `focusHouse` / `enterRoom` 600 ms ease; tap raycast → `onPetTap` / `onHouseTap` / `onEmptyLotTap`.
- [ ] **Step 3:** Pets walk along `findPath` to `spots[location]` when `setVillagePets` changes location; avoid overlap (0.6 tile separation); `hasUnread` shows bobbing `!`.
- [ ] **Step 4:** Verify in browser at 390×844 and 1440×900: 50+ fps on this Mac (Chrome perf overlay), no console errors, screenshots saved to scratchpad. Existing `tests/scene/*` PASS.
- [ ] **Step 5:** Commit `feat(scene): Starwood island village`.

### Task 3.3: Themed rooms + routine actions

**Files:** Modify `apps/web/src/scene/DioramaEngine.ts` (room themes), `apps/web/src/scene/textures.ts`, `apps/web/src/scene/furniture3d.ts`; reuse `mealScene.ts`.
- [ ] Saju room: constellation wallpaper, star projector lamp, bookshelf, telescope. Meal room: small kitchen, dining table, water dispenser (existing meal actions). Routine animations by `routineSlot`: wake stretch (happy), meal eat, rest/sleep (rest frames), evening read. `playReaction(petId, kind)` triggers particles (hearts/stars/levelup). Test: `tests/scene/room-theme.test.ts` asserts theme selection by category and that `playReaction` on unknown pet is a no-op. Commit.

---

## W2 — PWA app shell & UI (branch `v3/w2-app`)

### Task 2.1: Design tokens + shell layout

**Files:**
- Create: `apps/web/src/app/(app)/layout.tsx`, `apps/web/src/styles/tokens.css`, `apps/web/src/components/shell/{TabBar,BottomSheet,Toast,Badge,PetAvatar,Skeleton}.tsx`
- Modify: `apps/web/src/app/layout.tsx` (fonts, theme-color, manifest link, viewport-fit=cover)
- Test: `apps/web/tests/ui/bottom-sheet.test.tsx` (vitest + jsdom/@testing-library if present; otherwise pure reducer test for snap logic in `components/shell/sheetSnap.ts`)

**Interfaces:**
- Produces: tokens `--bg #f6f3ea, --surface #fffdf7, --ink #1f2a24, --muted #6b766f, --brand #4f8a6b, --accent #e8a33d, --saju #5b5fc7, --meal #e2674f`, night overrides under `[data-time="night"]`; radii 12/20/28; spacing 4 px scale. `BottomSheet` snaps `0.35 | 0.6 | 0.92` of viewport, drag-down closes, spring stiffness 400 damping 36, `prefers-reduced-motion` → no spring.
- [ ] Steps: test snap selection by drag velocity/position → FAIL → implement → PASS → commit.

### Task 2.2: PWA (manifest, icons, service worker, install & push prompts)

**Files:**
- Create: `apps/web/src/app/manifest.ts`, `apps/web/public/sw.js`, `apps/web/public/icons/` (192, 512, maskable, apple-touch 180; rendered from pixel-engine spirit/panda via a script `apps/web/scripts/gen-icons.ts`), `apps/web/src/lib/pwa/{register,installPrompt,push}.ts`, `apps/web/src/components/shell/InstallSheet.tsx`
- Test: `apps/web/tests/ui/pwa.test.ts`

**Interfaces:**
- Consumes: `GET /api/push/public-key`, `POST /api/push/subscribe`.
- Produces: `isStandalone(): boolean`, `isIos(): boolean`, `shouldShowPushPrompt(env): boolean`, SW handles `push` (show notification with `tag`, `data.url`) and `notificationclick` (focus/open `data.url`).
- [ ] Tests: `push_prompt_hidden_when_not_standalone_on_ios`; shown when standalone and permission `default`; manifest has `display: "standalone"`, `start_url: "/home"`, Korean name "re:spec". FAIL → implement → PASS → commit.

### Task 2.3: Onboarding + adoption

**Files:** Create `apps/web/src/app/page.tsx` (replace), `apps/web/src/app/(app)/adopt/page.tsx`, `apps/web/src/components/onboarding/{NameStep,BirthStep,PickTypeStep,SpeciesCarousel,NameYourPet,MealProfileStep,HouseBuildIntro}.tsx`
- Flow per spec §6.2 steps 1–3: nickname, birth year (under-14 blocked with message from existing 403 `under_age`), optional birth date/hour; type saju|meal; species carousel from `speciesForCategory` (swipe, pet rotates front→right→back→left); name; meal profile (minor hides 감량/증량); then house-build intro and route `/home`.
- [ ] Test `tests/ui/adopt-flow.test.ts` on pure step machine `onboardingReducer`: under-14 → error step; meal + minor → modes exclude `lose|gain`. FAIL → implement → PASS → commit.

### Task 2.4: Home (village), Inbox, Chat sheet, Records, Me

**Files:** Create `apps/web/src/app/(app)/{home,inbox,inbox/[petId],records,me}/page.tsx`, `apps/web/src/components/home/{VillageCanvas,TodayCard,PetQuickActions}.tsx`, `apps/web/src/components/chat/{ChatSheet,MessageBubble,SajuCard,MealDraftCard,QuickChips}.tsx`, `apps/web/src/components/records/{DateStrip,MealRing,MealCards,SajuTimeline}.tsx`, `apps/web/src/components/me/{Profile,NotificationSettings,DesktopSection}.tsx`, `apps/web/src/hooks/{useLifeState,useInbox,useDevClock}.ts`
- Consumes: `VillageEngineApi` (`createVillageEngine` from W3; until merged, a stub implementing the interface), life-state/inbox/dev-clock APIs (W4), existing chat/meal/life-reading/tasks/desktop APIs via `lib/apiClient.ts` (extend, keep old functions).
- Behaviour: home header date·weather·time·bell badge; tap pet → bubble + quick actions (대화·기록·방·PC로 꺼내기); tap house → `enterRoom`; tap empty lot or `+` → `/adopt`; SSE `proactive_message`/`inbox_updated` → badge + `!`; chat sheet = DM style with SajuCard/MealDraftCard attachments and chips (식단 기록, 오늘 사주, 궁합); records: date strip, meal ring (kcal range + water), meal cards, saju cards; me: profile, birth info, notifications (push subscribe), install guide, desktop section ("PC로 꺼내기" per pet, max 2), dev clock panel when `DEV_CLOCK=1` (morning/13:30/15:00/night presets).
- Motion: tab content fade+8 px 180 ms; village→room circle wipe in pet color 600 ms; tap pet bounce 4 px; save → `navigator.vibrate?.(10)` + particles via `playReaction`.
- [ ] Tests: `home_renders_empty_state` (reducer/view-model `buildHomeModel(pets=[])` → shows adopt CTA), `inbox_sorts_and_badges`, `chat_attaches_meal_draft_card`. FAIL → implement → PASS.
- [ ] Browser verification at 390×844 (iPhone viewport) and 1440×900: full demo flow §10 with screenshots; no console errors. Commit.

---

## W5 — Mac desktop pet (branch `v3/w5-desktop`)

### Task 5.1: v4 sprites, summon UX, tray, chat popover

**Files:** Modify `apps/desktop/{main.js,connection.js,preload-main.js,preload-pet.js,renderer/pet.js,renderer/pet.html,renderer/pet.css,scripts/bundle-pixel-engine.mjs}`; Create `apps/desktop/renderer/chat.html`, `apps/desktop/renderer/chat.js`; Test `apps/desktop/test/summon.test.js`.

**Interfaces:**
- Consumes: SSE `desktop_toggled {petId, isOnDesktop}`, `proactive_message`, `task_completed`, `meal_logged`, `life_state_changed {routineSlot}`; `POST /api/pets/[id]/desktop`; `GET /api/pets/[id]/life-state`; chat `POST /api/pets/[id]/chat`.
- Produces: `desktopPetSet` pure module `applySummon(state, event, max=2)` → `{pets, evicted}` (oldest evicted beyond 2).
- Behaviour: up to 2 pet windows; tray menu "펫 부르기 ▸ (my pets)" toggles via API; night routine → REST/drowsy; proactive message → bubble 8 s; click pet → small chat popover window (last 5 messages + input); server URL default `https://macbookair-1.tail0934b6.ts.net`, overridable in connect screen.
- [ ] Tests: `applySummon` adds/removes, evicts oldest at 3rd, ignores duplicate; existing `node --test test/*.test.js` PASS. Manual: `npm --prefix apps/desktop run dev` against local server, summon from web "PC로 꺼내기", screenshots. Commit.

---

## Integration (coordinator)

- [ ] Merge order W1 → W4 → W3 → W2 → W5 into `main`; resolve conflicts only in shared seams (`DioramaEngine.ts`, `apiClient.ts`).
- [ ] `npx prisma db push` (dev), seed, full `vitest run`, `tsc --noEmit`, desktop tests.
- [ ] Build Raon Q8_0 MTP via `scripts/raon-server.sh`; set `.env.local`: `LOCAL_LLM_BASE_URL`, `VAPID_*`, `DEV_CLOCK=1`, empty `LLM_API_KEY`.
- [ ] `npm --prefix apps/web run build && next start -p 3000`; `tailscale serve --bg 3000`; iPhone: open tailnet URL, add to home screen, allow notifications.
- [ ] Rehearse spec §10 demo end to end twice; fix blockers; commit.
