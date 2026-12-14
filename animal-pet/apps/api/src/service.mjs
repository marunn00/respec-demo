import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LinearizableSqliteStore,
  OrderedLockManager,
  VirtualClock,
  WorkframeError,
  createTieredLlmRouter,
} from "../../../../packages/pet-workframe/src/index.mjs";
import {
  ANIMAL_TUNING,
  AAFP_PILLARS,
  BEHAVIOR_CARDS,
  ENCYCLOPEDIA_CARDS,
  TOXIC_DB,
  listCareActions,
  primaryCareActions,
  calculateFeedingAndWater,
  evaluateWalkSafety,
  lookupToxicity,
  classifyTriage,
  validateCuriosityQuestion,
  matchBehaviorCard,
  searchEncyclopedia,
  inspectPhoto,
  routineInsertAllowed,
  computeCareReward,
  computeObservationReward,
  computeCuriosityReward,
  computeTrainingAcceptReward,
  computeTrainingCompleteReward,
  computeMilestones,
  computeGrowth,
  buildVetSummary,
  buildCalendarIcs,
} from "../../../packages/pet-domain/src/index.mjs";
import {
  validatePetOnboarding,
  validateCareInput,
  validateChatInput,
  validateAnimalLlmOutput,
} from "../../../packages/contracts/src/index.mjs";
import { fetchDistrictWeather, fetchNearbyVetClinics, DISTRICT_COORDS } from "./connectors.mjs";

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../db/migrations");

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function createAnimalPetService({
  dbPath = ":memory:",
  clock = new VirtualClock(),
  fetchImpl = globalThis.fetch,
  lookup,
  devMode = false,
  ollamaUrl = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434",
  ollamaModel = process.env.OLLAMA_MODEL ?? "",
} = {}) {
  const store = new LinearizableSqliteStore({
    dbPath,
    migrationsDir: MIGRATIONS_DIR,
    clock,
  });
  const locks = new OrderedLockManager({ defaultTimeoutMs: ANIMAL_TUNING.LOCK_TIMEOUT_MS });
  const llm = createTieredLlmRouter({
    ollamaUrl,
    ollamaModel,
    timeoutMs: ANIMAL_TUNING.LLM_TIMEOUT_MS,
    maxOutputTokens: 140,
    fetchImpl,
  });

  // Configurable perceptual & operational tuning (persisted in SQLite meta).
  let tuning = { ...ANIMAL_TUNING, ...(store.getMeta("tuning_overrides", {}) ?? {}) };
  let weatherOverride = null; // Dev simulation override (clear/hot/rain/snow/dust)

  function getTuning() {
    return { ...tuning };
  }

  function updateTuning(patch = {}) {
    const allowed = [
      "UI_LOADING_HINT_MS",
      "UI_TOAST_MS",
      "UI_SPEECH_BUBBLE_MS",
      "UI_PET_WALK_INTERVAL_MS",
      "WALK_HEAT_C",
      "WALK_HEAT_BRACHY_C",
      "LLM_TIMEOUT_MS",
      "CONNECTOR_TIMEOUT_MS",
    ];
    const next = { ...tuning };
    for (const k of allowed) {
      if (patch[k] !== undefined && Number.isFinite(Number(patch[k])) && Number(patch[k]) > 0) {
        next[k] = Number(patch[k]);
      }
    }
    tuning = next;
    if (patch.LLM_TIMEOUT_MS) llm.configure({ timeoutMs: Number(patch.LLM_TIMEOUT_MS) });
    store.tx(() => {
      store.setMeta("tuning_overrides", next);
      store.bumpRevision();
    });
    return { tuning: getTuning(), revision: store.getRevision() };
  }

  function getActivePetRow(db = store.db) {
    return db.prepare("SELECT * FROM pet_profile ORDER BY created_at DESC LIMIT 1").get() ?? null;
  }

  function formatPet(row) {
    if (!row) return null;
    return {
      id: row.id,
      species: row.species,
      name: row.name,
      ageStage: row.age_stage,
      sizeOrCoat: row.size_or_coat,
      weightKg: row.weight_kg,
      neutered: Boolean(row.neutered),
      activityLevel: row.activity_level,
      region: row.region ?? "서울 강남구",
      focusTopics: JSON.parse(row.focus_topics || "[]"),
      avatarStyle: row.avatar_style,
      createdAt: row.created_at,
    };
  }

  function grantMilestonesIfDue(db, petId, localDate, nowIso) {
    const daysRow = db
      .prepare("SELECT COUNT(DISTINCT local_date) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind IN ('care','curiosity','observation','train_done')")
      .get(petId);
    const careDays = Number(daysRow?.cnt ?? 0);
    const existing = db
      .prepare("SELECT ref_key FROM reward_ledger WHERE pet_id = ? AND kind = 'milestone'")
      .all(petId)
      .map((r) => r.ref_key);
    const due = computeMilestones(careDays, existing, tuning);
    for (const m of due) {
      db.prepare(
        `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
         VALUES (?, ?, 'milestone', ?, ?, ?, ?, ?)`,
      ).run(randomUUID(), petId, m.refKey, m.points, 0, localDate, nowIso);
    }
    return due;
  }

  function buildStateSnapshot(db = store.db) {
    const petRow = getActivePetRow(db);
    const today = clock.localDate();
    if (!petRow) {
      return {
        onboarded: false,
        revision: store.getRevision(),
        today,
        pet: null,
        tuning: getTuning(),
        districts: Object.keys(DISTRICT_COORDS),
      };
    }

    const pet = formatPet(petRow);
    const todayCares = db
      .prepare("SELECT * FROM care_log WHERE pet_id = ? AND local_date = ? ORDER BY created_at DESC")
      .all(pet.id, today);
    const recentCares = db
      .prepare("SELECT * FROM care_log WHERE pet_id = ? ORDER BY created_at DESC LIMIT 20")
      .all(pet.id);
    const observations = db
      .prepare("SELECT * FROM health_observation WHERE pet_id = ? ORDER BY created_at DESC LIMIT 20")
      .all(pet.id)
      .map((o) => ({ ...o, checkQuestions: JSON.parse(o.check_questions || "[]") }));
    const routines = db
      .prepare("SELECT * FROM training_routine WHERE pet_id = ? ORDER BY accepted_at DESC")
      .all(pet.id)
      .map((r) => {
        const card = BEHAVIOR_CARDS.find((c) => c.id === r.card_id);
        return {
          id: r.id,
          cardId: r.card_id,
          title: card?.title ?? r.card_id,
          miniTraining: card?.miniTraining ?? "",
          difficulty: r.difficulty,
          acceptedAt: r.accepted_at,
          completedAt: r.completed_at,
        };
      });
    const unlockedIds = db
      .prepare("SELECT card_id, unlocked_at FROM encyclopedia_unlock WHERE pet_id = ? ORDER BY unlocked_at DESC")
      .all(pet.id);
    const encyclopedia = unlockedIds.map((u) => {
      const card = ENCYCLOPEDIA_CARDS.find((c) => c.id === u.card_id);
      return { ...(card ?? { id: u.card_id, title: u.card_id }), unlockedAt: u.unlocked_at };
    });

    const ledgerTotals = db
      .prepare("SELECT COALESCE(SUM(points), 0) AS pts, COALESCE(SUM(xp), 0) AS xp FROM reward_ledger WHERE pet_id = ?")
      .get(pet.id);
    const careDaysRow = db
      .prepare("SELECT COUNT(DISTINCT local_date) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind IN ('care','curiosity','observation','train_done')")
      .get(pet.id);
    const countsToday = {};
    for (const kind of ["care", "curiosity", "observation", "train_done"]) {
      const r = db
        .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind = ? AND local_date = ?")
        .get(pet.id, kind, today);
      countsToday[kind] = Number(r?.cnt ?? 0);
    }

    const totalDiaries = db.prepare("SELECT COUNT(*) AS cnt FROM care_log WHERE pet_id = ?").get(pet.id).cnt;
    const totalObs = db.prepare("SELECT COUNT(*) AS cnt FROM health_observation WHERE pet_id = ?").get(pet.id).cnt;
    const totalTrainDone = db
      .prepare("SELECT COUNT(*) AS cnt FROM training_routine WHERE pet_id = ? AND completed_at IS NOT NULL")
      .get(pet.id).cnt;

    const growth = computeGrowth(
      {
        cards: encyclopedia.length,
        trainingsCompleted: Number(totalTrainDone),
        diaries: Number(totalDiaries),
        observations: Number(totalObs),
        careDays: Number(careDaysRow?.cnt ?? 0),
        xp: Number(ledgerTotals?.xp ?? 0),
        observeScore: Number(totalObs) * 3 + encyclopedia.length * 2,
        trainScore: Number(totalTrainDone) * 4,
        activeScore: Number(totalDiaries) * 2,
      },
      tuning,
    );

    const recentChats = db
      .prepare("SELECT * FROM chat_turn WHERE pet_id = ? ORDER BY created_at DESC LIMIT 16")
      .all(pet.id)
      .reverse();

    const feeding = pet.weightKg
      ? calculateFeedingAndWater({
          species: pet.species,
          weightKg: pet.weightKg,
          neutered: pet.neutered,
          ageStage: pet.ageStage,
          activityLevel: pet.activityLevel,
        })
      : null;

    const vaccines = db
      .prepare("SELECT * FROM vaccine_schedule WHERE pet_id = ? ORDER BY next_on ASC")
      .all(pet.id);

    return {
      onboarded: true,
      revision: store.getRevision(),
      today,
      pet,
      wallet: {
        points: Number(ledgerTotals?.pts ?? 0),
        xp: Number(ledgerTotals?.xp ?? 0),
      },
      growth,
      dailyCaps: {
        care: { used: countsToday.care, max: tuning.CARE_DAILY_CAP },
        curiosity: { used: countsToday.curiosity, max: tuning.CURIOSITY_DAILY_CAP },
        observation: { used: countsToday.observation, max: tuning.OBSERVATION_DAILY_CAP },
        trainDone: { used: countsToday.train_done, max: tuning.TRAIN_COMPLETE_DAILY_CAP },
      },
      careActions: listCareActions(pet.species),
      primaryCareActions: primaryCareActions(pet.species),
      aafpPillars: pet.species === "cat" ? AAFP_PILLARS : [],
      todayCares,
      recentCares,
      observations,
      routines,
      encyclopedia,
      encyclopediaTotal: ENCYCLOPEDIA_CARDS.length,
      toxicDbCount: TOXIC_DB.length,
      feeding,
      vaccines,
      recentChats,
      suggestedChips:
        pet.species === "cat"
          ? ["왜 새벽에 갑자기 우다다를 해?", "백합 꽃잎이 위험해?"]
          : ["산책할 때 왜 냄새를 오래 맡아?", "포도나 초콜릿 먹으면 어떻게 해?"],
      tuning: getTuning(),
      districts: Object.keys(DISTRICT_COORDS),
    };
  }

  async function onboardPet(body, idemKey) {
    const input = validatePetOnboarding(body);
    return locks.withLocks(["pet:active", "ledger:active"], () => {
      const result = store.executeIdempotent({
        key: idemKey,
        payload: { op: "onboard", ...input },
        handler: (db, revision) => {
          const id = randomUUID();
          const nowIso = clock.iso();
          const today = clock.localDate();
          db.prepare(
            `INSERT INTO pet_profile
              (id, species, name, age_stage, size_or_coat, weight_kg, neutered, activity_level, region, focus_topics, avatar_style, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            id,
            input.species,
            input.name,
            input.ageStage,
            input.sizeOrCoat,
            input.weightKg,
            input.neutered ? 1 : 0,
            input.activityLevel,
            input.region,
            JSON.stringify(input.focusTopics),
            input.avatarStyle,
            nowIso,
          );

          // Seed default vaccine & monthly heartworm schedule for .ics export
          db.prepare(
            `INSERT INTO vaccine_schedule (id, pet_id, kind, title, next_on, rrule)
             VALUES (?, ?, 'heartworm', ?, ?, 'FREQ=MONTHLY')`,
          ).run(randomUUID(), id, `${input.name} 심장사상충 예방`, addDays(today, 7));
          db.prepare(
            `INSERT INTO vaccine_schedule (id, pet_id, kind, title, next_on, rrule)
             VALUES (?, ?, 'vaccine', ?, ?, 'FREQ=YEARLY')`,
          ).run(randomUUID(), id, `${input.name} 정기 예방접종·건강검진`, addDays(today, 30));

          llm.recordDeterministic("onboard_pet");
          return { statusCode: 201, body: { ok: true, revision, state: buildStateSnapshot(db) } };
        },
      });
      return result;
    });
  }

  async function updatePetProfile(body, idemKey) {
    return locks.withLocks(["pet:active"], () =>
      store.executeIdempotent({
        key: idemKey,
        payload: { op: "update_profile", ...body },
        handler: (db, revision) => {
          const petRow = getActivePetRow(db);
          if (!petRow) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
          const weightKg = body.weightKg !== undefined ? Number(body.weightKg) : petRow.weight_kg;
          if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 120)) {
            throw new WorkframeError(400, "INVALID_WEIGHT", "체중은 0보다 크고 120kg 이하로 입력해 주세요.");
          }
          const neutered = body.neutered !== undefined ? (body.neutered ? 1 : 0) : petRow.neutered;
          const activityLevel = ["low", "normal", "high"].includes(body.activityLevel)
            ? body.activityLevel
            : petRow.activity_level;
          const region = body.region ? String(body.region).trim().slice(0, 32) : petRow.region;
          db.prepare(
            "UPDATE pet_profile SET weight_kg = ?, neutered = ?, activity_level = ?, region = ? WHERE id = ?",
          ).run(weightKg, neutered, activityLevel, region, petRow.id);
          llm.recordDeterministic("update_profile");
          return { body: { ok: true, revision, state: buildStateSnapshot(db) } };
        },
      }),
    );
  }

  async function recordCare(body, idemKey) {
    const input = validateCareInput(body);
    const photo = inspectPhoto(input.photoBase64);
    return locks.withLocks(["pet:active", "ledger:active"], () =>
      store.executeIdempotent({
        key: idemKey,
        payload: { op: "care", kind: input.kind, note: input.note, photoHash: photo.hash },
        handler: (db, revision) => {
          const petRow = getActivePetRow(db);
          if (!petRow) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
          const today = clock.localDate();
          const nowIso = clock.iso();
          const todayCount = Number(
            db
              .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind = 'care' AND local_date = ?")
              .get(petRow.id, today).cnt,
          );
          const seenHashes = db
            .prepare("SELECT photo_hash FROM care_log WHERE pet_id = ? AND photo_hash IS NOT NULL")
            .all(petRow.id)
            .map((r) => r.photo_hash);

          const reward = computeCareReward(
            { todayCount, reflection: input.note, photo, seenHashes },
            tuning,
          );
          if (!reward.ok) {
            throw new WorkframeError(400, reward.code, reward.reason);
          }

          const logId = randomUUID();
          db.prepare(
            `INSERT INTO care_log (id, pet_id, kind, note, photo_hash, photo_valid, local_date, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(logId, petRow.id, input.kind, input.note || null, reward.photoHash ?? null, photo.valid ? 1 : 0, today, nowIso);

          if (reward.granted) {
            db.prepare(
              `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
               VALUES (?, ?, 'care', ?, ?, ?, ?, ?)`,
            ).run(randomUUID(), petRow.id, `care:${logId}`, reward.points, reward.xp, today, nowIso);
          }
          const milestones = grantMilestonesIfDue(db, petRow.id, today, nowIso);
          llm.recordDeterministic("care_log");
          return {
            body: {
              ok: true,
              revision,
              reward,
              milestones,
              state: buildStateSnapshot(db),
            },
          };
        },
      }),
    );
  }

  async function handleChat(body, idemKey) {
    const { text } = validateChatInput(body);
    const petSnapshot = formatPet(getActivePetRow());
    if (!petSnapshot) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");

    // 1. Deterministic pre-LLM emergency & 3-tier triage (NEVER awaits inside SQLite tx!)
    const triage = classifyTriage(text, petSnapshot.species);
    let nearbyClinics = null;
    if (triage.emergency) {
      // Async OSM lookup happens OUTSIDE any SQLite transaction (Deadlock Freedom + Liveness).
      nearbyClinics = await fetchNearbyVetClinics(petSnapshot.region, {
        timeoutMs: tuning.CONNECTOR_TIMEOUT_MS,
        fetchImpl,
        lookup,
      });
    }

    // 2. Deterministic toxicity & behavior & encyclopedia match
    const toxicMatch = !triage.emergency ? lookupToxicity(text, petSnapshot.species, petSnapshot.weightKg) : null;
    const behaviorCard = !triage.isHealth ? matchBehaviorCard(text, petSnapshot.species) : null;
    const ragCards = !triage.isHealth ? searchEncyclopedia(text, petSnapshot.species, 2) : [];

    // 3. Decide if LLM is needed (L0 bypass for emergency, exact toxicity hit, or non-curiosity; L2 compact LLM for open curiosity/behavior phrasing)
    let llmSource = "deterministic";
    let replyText = "";
    let emotion = "calm";

    if (triage.emergency) {
      replyText = triage.reply;
      emotion = "care";
      llm.recordDeterministic("emergency_block");
    } else if (triage.isHealth) {
      replyText = triage.reply;
      emotion = "care";
      llm.recordDeterministic("health_triage");
    } else if (toxicMatch?.matched) {
      const top = toxicMatch.top;
      const riskLabel =
        top.risk === "lethal" ? "치명적 위험" : top.risk === "high" ? "높은 위험" : top.risk === "caution" ? "주의 필요" : "소량 안전";
      replyText = `[${riskLabel}] ${top.name}: ${top.summary} ${top.action}`;
      emotion = top.risk === "safe" ? "happy" : "care";
      llm.recordDeterministic("toxicity_lookup");
    } else {
      const fallbackReply = behaviorCard
        ? `${behaviorCard.cause} 먼저 ${behaviorCard.followUpQuestion} 원하시면 5분 미니 훈련을 루틴에 넣을 수 있어요.`
        : ragCards.length > 0
          ? `${ragCards[0].summary} ${ragCards[0].tip}`
          : `${petSnapshot.name}에 대해 자세히 살펴봐 주셔서 좋아요. 언제부터 어떤 상황에서 나타났는지 조금 더 적어 주면 더 정확히 정리해 드릴게요.`;

      const llmRes = await llm.generateStructured({
        task: behaviorCard ? "behavior_coach" : "curiosity_answer",
        systemPrompt:
          "반려견·반려묘 돌봄 짝꿍. 다정한 한국어 2~3문장으로 답하고 JSON {\"reply\":string,\"emotion\":\"happy\"|\"calm\"|\"curious\"|\"care\"}만 출력. 진단 단정·포인트 언급·죄책감 표현 금지.",
        userMessage: text,
        facts: {
          species: petSnapshot.species,
          age: petSnapshot.ageStage,
          card: behaviorCard?.title ?? ragCards[0]?.title ?? null,
          hint: behaviorCard?.cause ?? ragCards[0]?.summary ?? null,
        },
        validate: (parsed) => validateAnimalLlmOutput(parsed, fallbackReply),
        fallback: () => ({ reply: fallbackReply, emotion: behaviorCard ? "curious" : "happy" }),
      });
      llmSource = llmRes.source;
      replyText = llmRes.data.reply;
      emotion = llmRes.data.emotion;
    }

    // 4. Short synchronous atomic SQLite commit (no async I/O inside!)
    return locks.withLocks(["pet:active", "ledger:active"], () =>
      store.executeIdempotent({
        key: idemKey,
        payload: { op: "chat", text },
        handler: (db, revision) => {
          const petRow = getActivePetRow(db);
          const today = clock.localDate();
          const nowIso = clock.iso();

          let reward = { granted: false, points: 0, xp: 0, reason: null };
          let unlockedCard = null;
          let intent = "general";
          let observationId = null;

          if (triage.isHealth) {
            intent = triage.emergency ? "emergency_red" : `health_${triage.triage}`;
            observationId = randomUUID();
            db.prepare(
              `INSERT INTO health_observation (id, pet_id, triage, symptoms, check_questions, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
            ).run(observationId, petRow.id, triage.triage, text, JSON.stringify(triage.checkQuestions ?? []), nowIso);

            const todayObsCount = Number(
              db
                .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind = 'observation' AND local_date = ?")
                .get(petRow.id, today).cnt,
            );
            reward = computeObservationReward(
              { emergency: triage.emergency, todayCount: todayObsCount, detailed: text.length >= 30 },
              tuning,
            );
            if (reward.granted) {
              db.prepare(
                `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
                 VALUES (?, ?, 'observation', ?, ?, ?, ?, ?)`,
              ).run(randomUUID(), petRow.id, `obs:${observationId}`, reward.points, reward.xp, today, nowIso);
            }
          } else {
            intent = behaviorCard ? "behavior_inquiry" : toxicMatch?.matched ? "food_safety" : "curiosity";
            const todayQuestions = db
              .prepare("SELECT text FROM chat_turn WHERE pet_id = ? AND role = 'user' AND substr(created_at,1,10) = ?")
              .all(petRow.id, today)
              .map((r) => r.text);
            const qCheck = validateCuriosityQuestion(text, todayQuestions, tuning);
            if (qCheck.valid) {
              const todayCurCount = Number(
                db
                  .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind = 'curiosity' AND local_date = ?")
                  .get(petRow.id, today).cnt,
              );
              reward = computeCuriosityReward({ todayCount: todayCurCount }, tuning);
              if (reward.granted) {
                db.prepare(
                  `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
                   VALUES (?, ?, 'curiosity', ?, ?, ?, ?, ?)`,
                ).run(randomUUID(), petRow.id, `cur:${today}:${todayCurCount + 1}`, reward.points, reward.xp, today, nowIso);
              }
              if (ragCards.length > 0) {
                const candidate = ragCards[0];
                const exists = db
                  .prepare("SELECT 1 FROM encyclopedia_unlock WHERE pet_id = ? AND card_id = ?")
                  .get(petRow.id, candidate.id);
                if (!exists) {
                  db.prepare("INSERT INTO encyclopedia_unlock (pet_id, card_id, unlocked_at) VALUES (?, ?, ?)").run(
                    petRow.id,
                    candidate.id,
                    nowIso,
                  );
                  unlockedCard = candidate;
                }
              }
            } else {
              reward = { granted: false, points: 0, xp: 0, code: qCheck.code, reason: qCheck.reason };
            }
          }

          // Emergency messages do not pollute chat reward flow, but observation timestamp is preserved.
          if (!triage.emergency) {
            db.prepare(
              "INSERT INTO chat_turn (id, pet_id, role, text, intent, created_at) VALUES (?, ?, 'user', ?, ?, ?)",
            ).run(randomUUID(), petRow.id, text, intent, nowIso);
            db.prepare(
              "INSERT INTO chat_turn (id, pet_id, role, text, intent, created_at) VALUES (?, ?, 'pet', ?, ?, ?)",
            ).run(randomUUID(), petRow.id, replyText, intent, nowIso);
          }

          const milestones = grantMilestonesIfDue(db, petRow.id, today, nowIso);
          return {
            body: {
              ok: true,
              revision,
              intent,
              source: llmSource,
              emotion,
              reply: replyText,
              triage: triage.isHealth ? triage : null,
              nearbyClinics,
              toxicMatch: toxicMatch?.matched ? toxicMatch : null,
              // Health issues NEVER recommend routine insertion.
              recommendedTraining: !triage.isHealth && behaviorCard ? behaviorCard : null,
              unlockedCard,
              reward,
              milestones,
              state: buildStateSnapshot(db),
            },
          };
        },
      }),
    );
  }

  async function acceptTrainingRoutine(body, idemKey) {
    const cardId = String(body.cardId ?? "").trim();
    const card = BEHAVIOR_CARDS.find((c) => c.id === cardId);
    if (!card) throw new WorkframeError(404, "TRAINING_NOT_FOUND", "해당 행동 훈련 카드를 찾을 수 없어요.");
    if (!routineInsertAllowed(body.source ?? "user_accept")) {
      throw new WorkframeError(403, "ROUTINE_ACCEPT_REQUIRED", "훈련은 보호자가 직접 수락 버튼을 눌렀을 때만 추가할 수 있어요.");
    }

    return locks.withLocks(["pet:active", "routine:active", "ledger:active"], () =>
      store.executeIdempotent({
        key: idemKey,
        payload: { op: "accept_routine", cardId },
        handler: (db, revision) => {
          const petRow = getActivePetRow(db);
          if (!petRow) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
          const existing = db
            .prepare("SELECT id FROM training_routine WHERE pet_id = ? AND card_id = ?")
            .get(petRow.id, cardId);
          const reward = computeTrainingAcceptReward({ alreadyAccepted: Boolean(existing) }, tuning);
          const nowIso = clock.iso();
          const today = clock.localDate();

          let routineId = existing?.id;
          if (!existing) {
            routineId = randomUUID();
            db.prepare(
              `INSERT INTO training_routine (id, pet_id, card_id, accepted_at, difficulty)
               VALUES (?, ?, ?, ?, ?)`,
            ).run(routineId, petRow.id, cardId, nowIso, card.difficulty);
            if (reward.granted) {
              db.prepare(
                `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
                 VALUES (?, ?, 'train_accept', ?, ?, 0, ?, ?)`,
              ).run(randomUUID(), petRow.id, `accept:${cardId}`, reward.points, today, nowIso);
            }
          }
          llm.recordDeterministic("accept_training");
          return {
            body: { ok: true, revision, routineId, card, reward, state: buildStateSnapshot(db) },
          };
        },
      }),
    );
  }

  async function completeTrainingRoutine(routineId, body, idemKey) {
    const note = typeof body.note === "string" ? body.note.trim() : "";
    const photo = inspectPhoto(body.photoBase64);
    if (photo.provided && !photo.valid) {
      throw new WorkframeError(400, "INVALID_PHOTO", "사진 형식을 확인하지 못했어요.");
    }

    return locks.withLocks(["pet:active", "routine:active", "ledger:active"], () =>
      store.executeIdempotent({
        key: idemKey,
        payload: { op: "complete_routine", routineId, note, photoHash: photo.hash },
        handler: (db, revision) => {
          const petRow = getActivePetRow(db);
          if (!petRow) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
          const routine = db
            .prepare("SELECT * FROM training_routine WHERE id = ? AND pet_id = ?")
            .get(routineId, petRow.id);
          if (!routine) throw new WorkframeError(404, "ROUTINE_NOT_FOUND", "수락된 훈련 루틴을 찾을 수 없어요.");
          if (routine.completed_at) {
            return { body: { ok: true, revision, alreadyCompleted: true, state: buildStateSnapshot(db) } };
          }
          const elapsedMs = clock.nowMs() - Date.parse(routine.accepted_at);
          const today = clock.localDate();
          const nowIso = clock.iso();
          const todayCount = Number(
            db
              .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE pet_id = ? AND kind = 'train_done' AND local_date = ?")
              .get(petRow.id, today).cnt,
          );
          const bonus = photo.valid || note.length >= tuning.REFLECTION_MIN_CHARS;
          const reward = computeTrainingCompleteReward(
            { difficulty: routine.difficulty, elapsedMs, todayCount, bonus },
            tuning,
          );
          if (!reward.ok) throw new WorkframeError(400, reward.code, reward.reason);

          db.prepare("UPDATE training_routine SET completed_at = ? WHERE id = ?").run(nowIso, routine.id);
          if (reward.granted) {
            db.prepare(
              `INSERT OR IGNORE INTO reward_ledger (id, pet_id, kind, ref_key, points, xp, local_date, created_at)
               VALUES (?, ?, 'train_done', ?, ?, 20, ?, ?)`,
            ).run(randomUUID(), petRow.id, `done:${routine.id}`, reward.points, today, nowIso);
          }
          const milestones = grantMilestonesIfDue(db, petRow.id, today, nowIso);
          llm.recordDeterministic("complete_training");
          return { body: { ok: true, revision, reward, milestones, state: buildStateSnapshot(db) } };
        },
      }),
    );
  }

  async function getWalkSafety(queryParams = {}) {
    const pet = formatPet(getActivePetRow());
    const region = queryParams.region || pet?.region || "서울 강남구";
    let wx;
    if (weatherOverride) {
      wx = { source: "dev_simulation", region, ...weatherOverride };
    } else {
      wx = await fetchDistrictWeather(region, {
        timeoutMs: tuning.CONNECTOR_TIMEOUT_MS,
        fetchImpl,
        lookup,
      });
    }
    const brachycephalic =
      queryParams.brachycephalic === "true" || /단두|퍼그|불독|시추|페키니즈/.test(pet?.sizeOrCoat ?? "");
    const assessment = evaluateWalkSafety(
      {
        tempC: queryParams.tempC !== undefined ? Number(queryParams.tempC) : wx.tempC,
        precipMm: queryParams.precipMm !== undefined ? Number(queryParams.precipMm) : wx.precipMm,
        windKmh: wx.windKmh,
        uvIndex: wx.uvIndex,
        pm25: wx.pm25,
        brachycephalic,
        ageStage: pet?.ageStage ?? "adult",
      },
      tuning,
    );
    llm.recordDeterministic("walk_safety");
    return { ...assessment, weatherSource: wx.source, region: wx.region, note: wx.note ?? null };
  }

  function checkToxicity(query, speciesOverride) {
    const pet = formatPet(getActivePetRow());
    const res = lookupToxicity(query, speciesOverride || pet?.species || "dog", pet?.weightKg ?? null);
    llm.recordDeterministic("toxicity_check");
    return res;
  }

  function calcFeeding(params = {}) {
    const pet = formatPet(getActivePetRow());
    const res = calculateFeedingAndWater({
      species: params.species || pet?.species || "dog",
      weightKg: params.weightKg ?? pet?.weightKg,
      neutered: params.neutered ?? pet?.neutered ?? false,
      ageStage: params.ageStage || pet?.ageStage || "adult",
      activityLevel: params.activityLevel || pet?.activityLevel || "normal",
    });
    llm.recordDeterministic("feeding_calc");
    return res;
  }

  function getVetSummary() {
    const pet = formatPet(getActivePetRow());
    if (!pet) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
    const observations = store.db
      .prepare("SELECT * FROM health_observation WHERE pet_id = ? ORDER BY created_at DESC LIMIT 60")
      .all(pet.id);
    const cares = store.db
      .prepare("SELECT * FROM care_log WHERE pet_id = ? ORDER BY created_at DESC LIMIT 60")
      .all(pet.id);
    llm.recordDeterministic("vet_summary");
    return buildVetSummary({ pet, observations, cares, now: clock.now(), windowDays: 14 });
  }

  function getCalendarIcs() {
    const pet = formatPet(getActivePetRow());
    if (!pet) throw new WorkframeError(404, "NO_PET", "먼저 반려동물 프로필을 만들어 주세요.");
    const events = store.db.prepare("SELECT * FROM vaccine_schedule WHERE pet_id = ?").all(pet.id);
    llm.recordDeterministic("calendar_ics");
    return buildCalendarIcs({ petName: pet.name, events, stamp: clock.now() });
  }

  async function getHealth() {
    const ollama = await llm.probeOllama();
    const current = ollama.reachable && ollama.model ? "ollama" : "template";
    return {
      ok: true,
      app: "respec-animal-pet",
      devMode,
      revision: store.getRevision(),
      today: clock.localDate(),
      judge: {
        current,
        gpu: { configured: false },
        ollama,
      },
      diagnostics: {
        locks: { ...locks.stats },
        efficiency: llm.meter.summary(),
      },
    };
  }

  function setDevClock({ offsetDays, advanceMinutes, weatherSim } = {}) {
    if (!devMode) throw new WorkframeError(403, "DEV_ONLY", "날짜·날씨 시뮬레이션은 개발 모드에서만 열려 있어요.");
    if (offsetDays !== undefined) clock.setOffsetDays(Number(offsetDays));
    if (advanceMinutes !== undefined) clock.advanceMs(Number(advanceMinutes) * 60_000);
    if (weatherSim !== undefined) {
      const presets = {
        clear: null,
        hot: { tempC: 32, precipMm: 0, windKmh: 6, uvIndex: 9, pm25: 15 },
        rain: { tempC: 17, precipMm: 14, windKmh: 22, uvIndex: 1, pm25: 10 },
        snow: { tempC: -4, precipMm: 3, windKmh: 18, uvIndex: 2, pm25: 12 },
        dust: { tempC: 19, precipMm: 0, windKmh: 8, uvIndex: 4, pm25: 88 },
      };
      weatherOverride = weatherSim in presets ? presets[weatherSim] : null;
    }
    return { ok: true, today: clock.localDate(), iso: clock.iso(), weatherOverride };
  }

  function resetAll() {
    return store.tx((db) => {
      for (const tbl of [
        "vaccine_schedule",
        "chat_turn",
        "reward_ledger",
        "encyclopedia_unlock",
        "training_routine",
        "health_observation",
        "care_log",
        "pet_profile",
        "_wf_idempotency",
      ]) {
        db.exec(`DELETE FROM ${tbl}`);
      }
      weatherOverride = null;
      llm.cache.clear();
      llm.meter.reset();
      const revision = store.bumpRevision();
      return { ok: true, revision, state: buildStateSnapshot(db) };
    });
  }

  return {
    store,
    locks,
    clock,
    llm,
    getHealth,
    getState: () => buildStateSnapshot(),
    onboardPet,
    updatePetProfile,
    recordCare,
    handleChat,
    acceptTrainingRoutine,
    completeTrainingRoutine,
    getWalkSafety,
    checkToxicity,
    calcFeeding,
    getVetSummary,
    getCalendarIcs,
    getTuning,
    updateTuning,
    setDevClock,
    resetAll,
    close: () => store.close(),
  };
}
