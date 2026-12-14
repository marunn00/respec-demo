import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LinearizableSqliteStore,
  OrderedLockManager,
  VirtualClock,
  WorkframeError,
  createTieredLlmRouter,
  GUILT_WORDS_RE,
} from "../../../../packages/pet-workframe/src/index.mjs";
import {
  PLAN_TUNING,
  addDays,
  weekdayOf,
  parseSmartCapture,
  solveFreeSlots,
  exportBusyFreeSlots,
  generateScheduleIcs,
  detectPeriodMode,
  diagnosePersonality,
  evaluateSevenDayDrift,
  modeLabelKo,
  daysBetween,
  fixedMinutesForWeekday,
  PERSONALITY_PRESETS,
  computeAffinityDelta,
  buildDailyPlan,
  activeStudyMinutes,
  verifyTier1,
  verifyShortcutDwell,
  comparePdfSnapshots,
  acceptLocalVerification,
  evaluateStudyReward,
  resolveForm,
  resolveArchetype,
  tutorReply,
  detectDirectAnswerLeak,
} from "../../../packages/pet-domain/src/index.mjs";
import { assertPublicLlmOutput } from "../../../packages/contracts/src/index.mjs";
import { probeLocalConnectors, probeNeis } from "./connectors.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MIGRATIONS = resolve(ROOT, "db/migrations");

function fail(status, code, message) {
  throw new WorkframeError(status, code, message);
}

function parseClockTime(text, fallback) {
  const match = String(text ?? "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

function camelProfile(row) {
  if (!row) return null;
  return {
    studentRole: row.student_role,
    personality: row.personality,
    favoriteSubject: row.favorite_subject,
    weakSubject: row.weak_subject,
    preferredWindow: row.preferred_window,
    sleepStart: row.sleep_start,
    sleepEnd: row.sleep_end,
    isVacation: Boolean(row.is_vacation),
    examDate: row.exam_date,
    examTitle: row.exam_title,
    avatarStyle: row.avatar_style,
    petName: row.pet_name,
    onboarded: Boolean(row.onboarded),
  };
}

export function createPlanService({
  dbPath = ":memory:",
  clock = new VirtualClock(),
  fetchImpl = globalThis.fetch,
  llmTimeoutMs = PLAN_TUNING.LLM_TIMEOUT_MS,
  probeTimeoutMs = PLAN_TUNING.PROBE_TIMEOUT_MS,
  dev = false,
} = {}) {
  const store = new LinearizableSqliteStore({ dbPath, migrationsDir: MIGRATIONS, clock });
  const locks = new OrderedLockManager();
  const router = createTieredLlmRouter({ fetchImpl, timeoutMs: llmTimeoutMs, ollamaModel: "" });
  let connectors = {
    activityWatch: { available: false, source: "activitywatch" },
    anki: { available: false, source: "anki" },
    neis: { available: false, source: "offline" },
  };

  store.tx(() => {
    const existing = store.db.prepare("SELECT id FROM plan_profile WHERE id = 1").get();
    if (!existing) {
      store.db.prepare(
        `INSERT INTO plan_profile
          (id, student_role, personality, favorite_subject, weak_subject, preferred_window, sleep_start, sleep_end, is_vacation, exam_date, exam_title, avatar_style, pet_name, onboarded, updated_at)
         VALUES (1, 'high', 'steady', '수학', '영어', 'evening', '23:30', '07:00', 0, NULL, NULL, 'fox', '하루', 0, ?)`,
      ).run(clock.iso());
    }
  });

  function tuning() {
    return { ...PLAN_TUNING, ...(store.getMeta("tuning", {}) ?? {}) };
  }

  function readState(db = store.db) {
    const profile = db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
    const today = clock.localDate();
    const classBlocks = db.prepare("SELECT * FROM class_block ORDER BY weekday, start_min").all();
    const blocks = db.prepare("SELECT * FROM study_block WHERE date = ? ORDER BY start_min, id").all(today);
    const drafts = db.prepare("SELECT * FROM capture_draft WHERE status = 'pending' ORDER BY id").all();
    const deadlines = db.prepare("SELECT * FROM capture_draft WHERE status = 'approved' AND due_at IS NOT NULL ORDER BY due_at").all();
    const affinities = db.prepare("SELECT * FROM subject_affinity ORDER BY score DESC").all();
    const score = db.prepare("SELECT COALESCE(SUM(points), 0) AS total FROM reward_ledger WHERE pet_id = 1").get().total;
    const dayRows = db.prepare("SELECT DISTINCT substr(created_at, 1, 10) AS day FROM reward_ledger WHERE pet_id = 1 AND points > 0").all();
    const cumulativeDays = dayRows.length;
    const form = resolveForm(cumulativeDays, score);
    const deepCount = db.prepare("SELECT COUNT(*) AS n FROM study_block WHERE status = 'completed' AND block_type = 'deep_work'").get().n;
    const doneCount = db.prepare("SELECT COUNT(*) AS n FROM study_block WHERE status = 'completed'").get().n;
    const crammerStarts = db.prepare("SELECT COUNT(*) AS n FROM study_block WHERE status = 'completed' AND actual_min BETWEEN 15 AND 25").get().n;
    const grantsToday = db.prepare("SELECT COUNT(*) AS n FROM reward_ledger WHERE pet_id = 1 AND points > 0 AND substr(created_at, 1, 10) = ?").get(clock.iso().slice(0, 10)).n;
    const recent = db.prepare("SELECT * FROM study_block WHERE date >= ? ORDER BY date").all(addDays(today, -6));
    const drift = evaluateSevenDayDrift(recent.map(publicBlock), profile.personality);
    const weekday = clock.localWeekday();
    const fixed = fixedMinutesForWeekday(classBlocks.map(publicClass), weekday, Boolean(profile.is_vacation));
    const mode = detectPeriodMode({
      dateStr: today,
      weekday,
      examDate: profile.exam_date,
      isVacation: Boolean(profile.is_vacation),
      fixedMinutesToday: fixed,
      recentOverworkDays: 0,
    });
    const preset = PERSONALITY_PRESETS[profile.personality] ?? PERSONALITY_PRESETS.steady;
    const cap = profile.personality === "crammer" ? tuning().REWARD_DAILY_CAP : tuning().REWARD_DAILY_CAP_MAX;
    return {
      profile: camelProfile(profile),
      today,
      mode: { ...mode, label: modeLabelKo(mode, profile.favorite_subject) },
      blocks: blocks.map(publicBlock),
      drafts: drafts.map(publicDraft),
      deadlines: deadlines.map(publicDraft),
      classBlocks: classBlocks.map(publicClass),
      affinities,
      growth: {
        ...form,
        score,
        cumulativeDays,
        archetype: resolveArchetype({
          deepWorkRatio: doneCount ? deepCount / doneCount : 0,
          crammerStarts,
          personality: profile.personality,
        }),
      },
      reward: { todayGrants: grantsToday, cap, todayPoints: score },
      drift,
      layer1Visible: preset.layer1Visible,
      dev: Boolean(dev),
      connectors,
      meter: router.meter.summary(),
      tuning: tuning(),
      llm: router.getConfig(),
      revision: store.getRevision(),
    };
  }

  function mutate(keys, idemKey, payload, handler) {
    return locks.withLocks(keys, () => store.executeIdempotent({
      key: idemKey || null,
      payload,
      handler: (db, revision) => {
        if (Number.isInteger(payload?.expectedRevision) && payload.expectedRevision < revision - 1) {
          fail(409, "STALE_REVISION", "이전 화면 기준이라 반영하지 않았어. 최신 상태를 다시 불러 올게.");
        }
        return handler(db, revision);
      },
    }));
  }

  function saveProfile(body, idemKey) {
    const answers = body.answers;
    const diagnosed = answers ? diagnosePersonality(answers) : null;
    const next = {
      student_role: body.studentRole,
      personality: body.personality || diagnosed?.personality,
      favorite_subject: body.favoriteSubject || diagnosed?.favoriteSubject,
      weak_subject: body.weakSubject || diagnosed?.weakSubject,
      preferred_window: body.preferredWindow,
      sleep_start: body.sleepStart,
      sleep_end: body.sleepEnd,
      is_vacation: body.isVacation === undefined ? undefined : body.isVacation ? 1 : 0,
      exam_date: body.examDate,
      exam_title: body.examTitle,
      avatar_style: body.avatarStyle,
      pet_name: body.petName,
      onboarded: body.onboarded === undefined ? (diagnosed ? 1 : undefined) : body.onboarded ? 1 : 0,
    };
    const allowedPersonality = new Set(["crammer", "steady", "deep_focus", "recovery"]);
    const allowedWindow = new Set(["morning", "afternoon", "evening", "night"]);
    const allowedRole = new Set(["middle", "high", "univ", "cert"]);
    const allowedAvatar = new Set(["fox", "owl"]);
    if (next.personality && !allowedPersonality.has(next.personality)) fail(400, "INVALID_PROFILE", "성향 값이 올바르지 않아.");
    if (next.preferred_window && !allowedWindow.has(next.preferred_window)) fail(400, "INVALID_PROFILE", "선호 시간대 값이 올바르지 않아.");
    if (next.student_role && !allowedRole.has(next.student_role)) fail(400, "INVALID_PROFILE", "신분 값이 올바르지 않아.");
    if (next.avatar_style && !allowedAvatar.has(next.avatar_style)) fail(400, "INVALID_PROFILE", "펫 모양이 올바르지 않아.");
    router.recordDeterministic("profile");
    const result = mutate(["profile:1"], idemKey, body, (db) => {
      const current = db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
      const merged = { ...current };
      for (const [key, value] of Object.entries(next)) {
        if (value !== undefined) merged[key] = value;
      }
      db.prepare(
        `UPDATE plan_profile SET student_role=?, personality=?, favorite_subject=?, weak_subject=?, preferred_window=?, sleep_start=?, sleep_end=?, is_vacation=?, exam_date=?, exam_title=?, avatar_style=?, pet_name=?, onboarded=?, updated_at=? WHERE id=1`,
      ).run(
        merged.student_role,
        merged.personality,
        merged.favorite_subject,
        merged.weak_subject,
        merged.preferred_window,
        merged.sleep_start,
        merged.sleep_end,
        merged.is_vacation,
        merged.exam_date,
        merged.exam_title,
        merged.avatar_style,
        merged.pet_name,
        merged.onboarded,
        clock.iso(),
      );
      if (merged.favorite_subject) ensureAffinity(db, merged.favorite_subject, 1);
      if (merged.weak_subject) ensureAffinity(db, merged.weak_subject, 0);
      return { body: { ok: true, diagnosis: diagnosed, state: readState(db) } };
    });
    return result;
  }

  function capture(body, idemKey) {
    const referenceDate = String(body.referenceDate || clock.localDate()).slice(0, 10);
    const parsed = parseSmartCapture(body.rawText ?? "", referenceDate);
    router.recordDeterministic("smart_capture");
    return mutate(["plan:1", "profile:1"], idemKey, body, (db) => {
      const ids = [];
      for (const item of parsed.items) {
        const info = db.prepare(
          `INSERT INTO capture_draft
            (source_type, title, due_at, quote_span, weekday, start_min, end_min, kind, buffer_before_min, buffer_after_min, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        ).run(
          item.sourceType,
          item.title,
          item.dueAt,
          item.quoteSpan,
          item.weekday,
          item.startMin,
          item.endMin,
          item.kind,
          item.bufferBeforeMin ?? 0,
          item.bufferAfterMin ?? 0,
          clock.iso(),
        );
        ids.push(Number(info.lastInsertRowid));
      }
      return { body: { ok: true, created: ids, rejected: parsed.rejected, state: readState(db) } };
    });
  }

  function approveCapture(id, idemKey) {
    router.recordDeterministic("capture_approve");
    return mutate(["capture:" + id, "plan:1", "profile:1"], idemKey, { id, op: "approve" }, (db) => {
      const draft = db.prepare("SELECT * FROM capture_draft WHERE id = ?").get(id);
      if (!draft) fail(404, "NOT_FOUND", "초안을 찾지 못했어.");
      if (draft.status === "approved") return { body: { ok: true, already: true, state: readState(db) } };
      db.prepare("UPDATE capture_draft SET status = 'approved' WHERE id = ?").run(id);
      if (draft.weekday !== null && draft.start_min !== null && draft.end_min !== null && draft.kind) {
        db.prepare(
          `INSERT INTO class_block
            (kind, title, weekday, start_min, end_min, buffer_before_min, buffer_after_min, locked, quote_span, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(draft.kind, draft.title, draft.weekday, draft.start_min, draft.end_min, draft.buffer_before_min, draft.buffer_after_min, draft.quote_span, clock.iso());
      }
      return { body: { ok: true, state: readState(db) } };
    });
  }

  function dismissCapture(id, idemKey) {
    return mutate(["capture:" + id, "profile:1"], idemKey, { id, op: "dismiss" }, (db) => {
      const draft = db.prepare("SELECT * FROM capture_draft WHERE id = ?").get(id);
      if (!draft) fail(404, "NOT_FOUND", "초안을 찾지 못했어.");
      db.prepare("UPDATE capture_draft SET status = 'dismissed' WHERE id = ?").run(id);
      return { body: { ok: true, state: readState(db) } };
    });
  }

  function generateBlocks(body = {}, idemKey) {
    const profile = store.db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
    const dateStr = String(body.date || clock.localDate()).slice(0, 10);
    const weekday = weekdayOf(dateStr);
    const classBlocks = store.db.prepare("SELECT * FROM class_block").all().map(publicClass);
    const affinities = store.db.prepare("SELECT * FROM subject_affinity").all();
    const solved = solveFreeSlots({
      dateStr,
      weekday,
      classBlocks,
      sleepStartMin: parseClockTime(profile.sleep_start, PLAN_TUNING.SLEEP_START_MIN),
      sleepEndMin: parseClockTime(profile.sleep_end, PLAN_TUNING.SLEEP_END_MIN),
      isVacation: Boolean(profile.is_vacation),
    });
    const fixed = fixedMinutesForWeekday(classBlocks, weekday, Boolean(profile.is_vacation));
    const last = store.db.prepare("SELECT date FROM study_block WHERE status = 'completed' ORDER BY date DESC LIMIT 1").get();
    const gap = last ? daysBetween(last.date, dateStr) : 0;
    const isComeback = Boolean(last) && gap >= PLAN_TUNING.COMEBACK_GAP_DAYS;
    const mode = detectPeriodMode({
      dateStr,
      weekday,
      examDate: profile.exam_date,
      isVacation: Boolean(profile.is_vacation),
      fixedMinutesToday: fixed,
    });
    const academyEnds = classBlocks.filter((block) => block.weekday === weekday && block.kind === "academy").map((block) => block.endMin);
    const plan = buildDailyPlan({
      dateStr,
      mode: mode.mode,
      personality: profile.personality,
      freeSlots: solved.free,
      affinities,
      favoriteSubject: profile.favorite_subject,
      weakSubject: profile.weak_subject,
      daysUntilExam: mode.daysUntil,
      isComeback,
      preferredWindow: profile.preferred_window,
      academyEndMin: academyEnds.length ? Math.max(...academyEnds) : null,
    });
    router.recordDeterministic("generate_blocks");
    return mutate(["plan:1", "profile:1"], idemKey, { ...body, date: dateStr }, (db) => {
      db.prepare("DELETE FROM study_block WHERE date = ? AND status = 'planned'").run(dateStr);
      for (const item of plan.blocks) {
        db.prepare(
          `INSERT INTO study_block
            (date, subject, planned_min, actual_min, block_type, status, start_min, started_at, ended_at, away_min, extended_min, verification_tier, verification_meta_json, reason_text, created_at)
           VALUES (?, ?, ?, 0, ?, 'planned', ?, NULL, NULL, 0, 0, NULL, NULL, ?, ?)`,
        ).run(dateStr, item.subject, item.plannedMin, item.blockType, item.startMin, item.reasonText, clock.iso());
      }
      return { body: { ok: true, plan, mode, state: readState(db) } };
    });
  }

  function startBlock(id, idemKey) {
    router.recordDeterministic("block_start");
    return mutate(["block:" + id, "profile:1"], idemKey, { id, op: "start" }, (db) => {
      const block = db.prepare("SELECT * FROM study_block WHERE id = ?").get(id);
      if (!block) fail(404, "NOT_FOUND", "블록을 찾지 못했어.");
      if (block.status === "completed") fail(409, "ALREADY_DONE", "이미 마친 블록이야.");
      db.prepare("UPDATE study_block SET status = 'running', started_at = ? WHERE id = ?").run(clock.iso(), id);
      return { body: { ok: true, state: readState(db) } };
    });
  }

  function adjustBlock(id, body, idemKey) {
    const action = body.action;
    if (!["shorten10", "extend15", "defer"].includes(action)) fail(400, "INVALID_ACTION", "조정 방법을 찾지 못했어.");
    router.recordDeterministic("block_adjust");
    return mutate(["block:" + id, "plan:1"], idemKey, { id, ...body }, (db) => {
      const block = db.prepare("SELECT * FROM study_block WHERE id = ?").get(id);
      if (!block) fail(404, "NOT_FOUND", "블록을 찾지 못했어.");
      if (block.status === "completed") fail(409, "ALREADY_DONE", "이미 마친 블록은 조정하지 않아.");
      if (action === "shorten10") {
        db.prepare("UPDATE study_block SET planned_min = 10, block_type = 'comeback' WHERE id = ?").run(id);
      } else if (action === "extend15") {
        const next = Math.min(90, Number(block.planned_min) + 15);
        db.prepare("UPDATE study_block SET planned_min = ?, extended_min = extended_min + 15 WHERE id = ?").run(next, id);
        const profile = db.prepare("SELECT favorite_subject FROM plan_profile WHERE id = 1").get();
        if (block.subject === profile.favorite_subject) {
          const delta = computeAffinityDelta({ extended: true });
          addAffinity(db, block.subject, delta.delta, { extensions: 1 });
        }
      } else {
        db.prepare("UPDATE study_block SET date = ?, status = 'planned', started_at = NULL WHERE id = ?").run(addDays(block.date, 1), id);
      }
      return { body: { ok: true, state: readState(db) } };
    });
  }

  function verificationFor(db, block, body, activeMin) {
    const local = body.local ? acceptLocalVerification(body.local) : { ok: false };
    let pdfOk = false;
    let pdfMeta = null;
    if (body.pdf) {
      if (body.pdf.pdfBase64 || body.pdf.body) fail(400, "PDF_BODY_FORBIDDEN", "필기 본문은 서버에 저장하지 않아.");
      const prev = db.prepare("SELECT * FROM pdf_snapshot WHERE file_name = ? ORDER BY id DESC LIMIT 1").get(body.pdf.fileName);
      const diff = comparePdfSnapshots(
        prev ? { fileName: prev.file_name, pageCount: prev.page_count, annotsHashJson: prev.annots_hash_json } : null,
        body.pdf,
      );
      pdfOk = Boolean(prev) && diff.changed;
      pdfMeta = { fileName: body.pdf.fileName, pagesChanged: diff.pagesChanged, pageCount: body.pdf.pageCount };
    }
    const shortcut = body.shortcut?.startIso ? verifyShortcutDwell(body.shortcut) : { ok: false, dwellMin: 0 };
    const tier1 = verifyTier1({ activeMin, teachBack: body.teachBack, photo: body.photoBase64 });
    if (local.ok) return { tier: 4, ok: true, actualMin: Math.max(activeMin, Number(body.local.activeMin) || activeMin), meta: local.meta };
    if (pdfOk) return { tier: 3, ok: true, actualMin: activeMin, meta: pdfMeta };
    if (shortcut.ok) return { tier: 2, ok: true, actualMin: Math.max(activeMin, shortcut.dwellMin), meta: { dwellMin: shortcut.dwellMin } };
    if (tier1.ok) return { tier: 1, ok: true, actualMin: activeMin, meta: tier1.meta };
    return { tier: null, ok: false, actualMin: activeMin, meta: tier1.meta };
  }

  function completeBlock(id, body, idemKey) {
    const block = store.db.prepare("SELECT * FROM study_block WHERE id = ?").get(id);
    if (!block) fail(404, "NOT_FOUND", "블록을 찾지 못했어.");
    const started = block.started_at ? Date.parse(block.started_at) : clock.nowMs();
    const elapsed = Math.floor((clock.nowMs() - started) / 60_000);
    const activeMin = activeStudyMinutes({ elapsedMin: body.elapsedMin ?? elapsed, awayMin: body.awayMin ?? 0 });
    router.recordDeterministic("verify_and_reward");
    return mutate(["block:" + id, "ledger:1", "profile:1"], idemKey, { id, ...body, photoBase64: body.photoBase64 ? "photo" : undefined }, (db) => {
      const current = db.prepare("SELECT * FROM study_block WHERE id = ?").get(id);
      if (!current) fail(404, "NOT_FOUND", "블록을 찾지 못했어.");
      if (current.status === "completed") {
        const prior = db.prepare("SELECT points FROM reward_ledger WHERE pet_id = 1 AND kind = 'study_block' AND ref_key = ?").get(String(id));
        return { body: { ok: true, already: true, points: prior?.points ?? 0, state: readState(db) } };
      }
      const startedAt = current.started_at ? Date.parse(current.started_at) : clock.nowMs();
      const elapsedMin = Math.floor((clock.nowMs() - startedAt) / 60_000);
      const active = activeStudyMinutes({ elapsedMin: body.elapsedMin ?? elapsedMin, awayMin: body.awayMin ?? 0 });
      const verdict = verificationFor(db, current, body, active);
      if (verdict.actualMin < PLAN_TUNING.TIMER_MIN_VALID_MIN) fail(422, "TOO_SHORT", "5분이 안 되어 이번 기록은 남기지 않았어.");
      if (!verdict.ok) fail(422, "NEEDS_TRACE", "한 줄 설명이나 사진이 있어야 기록으로 인정해.");
      const profile = db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
      const cap = profile.personality === "crammer" ? tuning().REWARD_DAILY_CAP : tuning().REWARD_DAILY_CAP_MAX;
      const grants = db.prepare("SELECT COUNT(*) AS n FROM reward_ledger WHERE pet_id = 1 AND points > 0 AND substr(created_at, 1, 10) = ?").get(clock.iso().slice(0, 10)).n;
      const last = db.prepare("SELECT created_at FROM reward_ledger WHERE pet_id = 1 AND points > 0 ORDER BY id DESC LIMIT 1").get();
      const since = last ? Math.floor((clock.nowMs() - Date.parse(last.created_at)) / 60_000) : null;
      const warmup = db.prepare("SELECT id FROM study_block WHERE date = ? AND status = 'completed' AND block_type = 'warmup' AND subject = ?").get(current.date, profile.weak_subject);
      const bridgeUsed = db.prepare("SELECT id FROM reward_ledger WHERE pet_id = 1 AND kind = 'bridge' AND ref_key = ?").get(current.date);
      const bridge = Boolean(warmup) && current.subject === profile.favorite_subject && !bridgeUsed;
      const days = db.prepare("SELECT COUNT(DISTINCT substr(created_at, 1, 10)) AS n FROM reward_ledger WHERE pet_id = 1 AND points > 0").get().n;
      const reward = evaluateStudyReward({
        actualMin: verdict.actualMin,
        verified: true,
        cumulativeDays: days,
        bridgeComboEligible: bridge,
        blocksCompletedToday: grants,
        minutesSinceLastBlock: since,
        maxBlocksPerDay: cap,
      });
      const meta = { ...verdict.meta, points: reward.accepted ? reward.points : 0, reason: reward.reason };
      db.prepare(
        `UPDATE study_block
         SET status='completed', actual_min=?, ended_at=?, away_min=?, verification_tier=?, verification_meta_json=?
         WHERE id=?`,
      ).run(verdict.actualMin, clock.iso(), Number(body.awayMin ?? 0), verdict.tier, JSON.stringify(meta), id);
      if (reward.accepted && reward.points > 0) {
        db.prepare(
          `INSERT INTO reward_ledger (pet_id, kind, ref_key, points, meta_json, created_at) VALUES (1, 'study_block', ?, ?, ?, ?)`,
        ).run(String(id), reward.points, JSON.stringify({ tier: verdict.tier, bridge: reward.bridge }), clock.iso());
        if (bridge) {
          db.prepare(
            `INSERT INTO reward_ledger (pet_id, kind, ref_key, points, meta_json, created_at) VALUES (1, 'bridge', ?, 0, '{}', ?)`,
          ).run(current.date, clock.iso());
        }
      }
      const rate = current.planned_min ? verdict.actualMin / current.planned_min : 0;
      const delta = computeAffinityDelta({
        extended: current.extended_min > 0,
        completionRate: rate,
        positiveReflection: Boolean(body.positiveReflection),
      });
      addAffinity(db, current.subject, delta.delta, {
        completions: rate >= 0.8 ? 1 : 0,
        positive_reflections: body.positiveReflection ? 1 : 0,
      });
      if (body.pdf && !body.pdf.pdfBase64) {
        db.prepare("INSERT INTO pdf_snapshot (file_name, page_count, annots_hash_json, updated_at) VALUES (?, ?, ?, ?)").run(
          body.pdf.fileName,
          Number(body.pdf.pageCount ?? 0),
          JSON.stringify(body.pdf.annots ?? {}),
          clock.iso(),
        );
      }
      return { body: { ok: true, reward, tier: verdict.tier, state: readState(db) } };
    });
  }

  function shortcutEvent(body) {
    if (!["session_start", "session_end"].includes(body.event)) fail(400, "INVALID_SHORTCUT", "시작 또는 종료만 받을 수 있어.");
    const at = body.at || clock.iso();
    router.recordDeterministic("shortcut");
    return mutate(["profile:1"], null, body, (db) => {
      const prev = store.getMeta("shortcut") ?? {};
      const next = body.event === "session_start" ? { startIso: at, endIso: null } : { ...prev, endIso: at };
      store.setMeta("shortcut", next);
      const dwell = next.startIso && next.endIso ? verifyShortcutDwell(next) : { ok: false, dwellMin: 0 };
      return { body: { ok: true, shortcut: { ...next, ...dwell }, state: readState(db) } };
    });
  }

  function pdfDiff(body) {
    if (body.pdfBase64 || body.body) fail(400, "PDF_BODY_FORBIDDEN", "필기 본문은 서버에 저장하지 않아.");
    router.recordDeterministic("pdf_diff");
    return mutate(["profile:1"], null, { fileName: body.fileName, pageCount: body.pageCount, annots: body.annots }, (db) => {
      const prev = db.prepare("SELECT * FROM pdf_snapshot WHERE file_name = ? ORDER BY id DESC LIMIT 1").get(body.fileName);
      const diff = comparePdfSnapshots(
        prev ? { fileName: prev.file_name, pageCount: prev.page_count, annotsHashJson: prev.annots_hash_json } : null,
        body,
      );
      db.prepare("INSERT INTO pdf_snapshot (file_name, page_count, annots_hash_json, updated_at) VALUES (?, ?, ?, ?)").run(
        body.fileName,
        Number(body.pageCount ?? 0),
        JSON.stringify(body.annots ?? {}),
        clock.iso(),
      );
      return { body: { ok: true, diff, state: readState(db) } };
    });
  }

  async function refreshConnectors() {
    const started = Date.now();
    const [local, neis] = await Promise.all([
      probeLocalConnectors({ fetchImpl, timeoutMs: probeTimeoutMs }),
      probeNeis({ fetchImpl }),
    ]);
    connectors = { ...local, neis };
    router.recordDeterministic("connectors", Date.now() - started);
    return connectors;
  }

  async function tutor(body) {
    const profile = store.db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
    const subject = body.subject || profile.favorite_subject;
    const userText = String(body.message ?? "").slice(0, 500);
    const fallback = () => {
      const reply = tutorReply({ userText, subject });
      return { text: reply.text, conceptLine: reply.conceptLine, hintStep: reply.hintStep, askBack: reply.askBack, chips: reply.chips };
    };
    const generated = await router.generateStructured({
      task: "hint_tutor",
      systemPrompt: "정답을 주지 말고 개념 한 줄, 1단계 힌트, 되묻기만 JSON으로 답한다.",
      userMessage: userText,
      facts: { subject, personality: profile.personality },
      fallback,
      validate(parsed) {
        assertPublicLlmOutput(parsed);
        const text = String(parsed.text || parsed.reply || "");
        if (detectDirectAnswerLeak(text) || GUILT_WORDS_RE.test(text)) throw new Error("UNSAFE_TUTOR");
        return parsed;
      },
    });
    const data = generated.data?.text ? generated.data : fallback();
    if (detectDirectAnswerLeak(data.text) || GUILT_WORDS_RE.test(data.text || "")) {
      Object.assign(data, fallback());
    }
    const result = mutate(["profile:1"], null, { message: userText, subject }, (db) => {
      db.prepare("INSERT INTO chat_turn (role, content, source, created_at) VALUES ('user', ?, 'student', ?)").run(userText, clock.iso());
      db.prepare("INSERT INTO chat_turn (role, content, source, created_at) VALUES ('pet', ?, ?, ?)").run(data.text, generated.source, clock.iso());
      const delta = computeAffinityDelta({ askedQuestion: true });
      addAffinity(db, subject, delta.delta, { questions: 1 });
      return { body: { ok: true, tutor: data, source: generated.source, state: readState(db) } };
    });
    return result;
  }

  async function busyFree(dateStr) {
    const profile = store.db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
    const day = String(dateStr || clock.localDate()).slice(0, 10);
    const classBlocks = store.db.prepare("SELECT * FROM class_block").all().map(publicClass);
    const slots = exportBusyFreeSlots({
      dateStr: day,
      weekday: weekdayOf(day),
      classBlocks,
      sleepStartMin: parseClockTime(profile.sleep_start, PLAN_TUNING.SLEEP_START_MIN),
      sleepEndMin: parseClockTime(profile.sleep_end, PLAN_TUNING.SLEEP_END_MIN),
      isVacation: Boolean(profile.is_vacation),
    }).map((slot) => ({ startMin: slot.startMin, endMin: slot.endMin, status: slot.status }));
    router.recordDeterministic("busy_free");
    const saved = await mutate(["plan:1"], null, { date: day, op: "busy-free" }, (db) => {
      db.prepare("DELETE FROM meeting_poll WHERE date = ?").run(day);
      for (const slot of slots) {
        db.prepare("INSERT INTO meeting_poll (date, start_min, end_min, status, created_at) VALUES (?, ?, ?, ?, ?)").run(day, slot.startMin, slot.endMin, slot.status, clock.iso());
      }
      return { body: { ok: true, state: readState(db) } };
    });
    return { ok: true, date: day, slots, revision: saved.revision, state: saved.body.state };
  }

  function calendarIcs() {
    const profile = store.db.prepare("SELECT * FROM plan_profile WHERE id = 1").get();
    const blocks = store.db.prepare("SELECT * FROM study_block WHERE status != 'skipped' ORDER BY date, id").all();
    const deadlines = store.db.prepare("SELECT * FROM capture_draft WHERE status = 'approved' AND due_at IS NOT NULL").all();
    router.recordDeterministic("ics_export");
    const ics = generateScheduleIcs({
      blocks: blocks.map((block) => ({
        date: block.date,
        startMin: block.start_min ?? 19 * 60,
        endMin: (block.start_min ?? 19 * 60) + block.planned_min,
        subject: block.subject,
        plannedMin: block.planned_min,
      })),
      deadlines: deadlines.map((item) => ({ dueAt: item.due_at, title: item.title })),
      petName: profile.pet_name,
    });
    return ics;
  }

  function updateTuning(body) {
    const current = tuning();
    const next = { ...current };
    for (const [key, value] of Object.entries(body ?? {})) {
      if (!Object.prototype.hasOwnProperty.call(PLAN_TUNING, key)) continue;
      const num = Number(value);
      if (!Number.isFinite(num)) continue;
      next[key] = num;
    }
    store.tx(() => store.setMeta("tuning", next));
    return { ok: true, tuning: next, revision: store.getRevision() };
  }

  function configureLlm(body) {
    const config = router.configure(body ?? {});
    return { ok: true, llm: config, meter: router.meter.summary() };
  }

  function devClock(body) {
    if (body.offsetDays !== undefined) clock.setOffsetDays(body.offsetDays);
    if (body.advanceMs !== undefined) clock.advanceMs(body.advanceMs);
    if (body.reset) clock.reset();
    return { ok: true, iso: clock.iso(), today: clock.localDate(), revision: store.getRevision() };
  }

  function resetAll() {
    return mutate(["profile:1", "plan:1", "ledger:1"], null, { op: "reset" }, (db) => {
      for (const table of ["class_block", "capture_draft", "study_block", "subject_affinity", "pdf_snapshot", "reward_ledger", "chat_turn", "meeting_poll"]) {
        db.prepare(`DELETE FROM ${table}`).run();
      }
      db.prepare(
        `UPDATE plan_profile SET student_role='high', personality='steady', favorite_subject='수학', weak_subject='영어', preferred_window='evening', sleep_start='23:30', sleep_end='07:00', is_vacation=0, exam_date=NULL, exam_title=NULL, avatar_style='fox', pet_name='하루', onboarded=0, updated_at=? WHERE id=1`,
      ).run(clock.iso());
      return { body: { ok: true, state: readState(db) } };
    });
  }

  function close() {
    store.close();
  }

  return {
    store,
    clock,
    locks,
    router,
    root: ROOT,
    getRevision: () => store.getRevision(),
    state: () => readState(),
    saveProfile,
    capture,
    approveCapture,
    dismissCapture,
    generateBlocks,
    startBlock,
    adjustBlock,
    completeBlock,
    shortcutEvent,
    pdfDiff,
    refreshConnectors,
    tutor,
    busyFree,
    calendarIcs,
    updateTuning,
    configureLlm,
    devClock,
    resetAll,
    close,
  };
}

function publicBlock(row) {
  let meta = null;
  try {
    meta = row.verification_meta_json ? JSON.parse(row.verification_meta_json) : null;
  } catch {
    meta = null;
  }
  return {
    id: row.id,
    date: row.date,
    startMin: row.start_min ?? null,
    subject: row.subject,
    plannedMin: row.planned_min,
    actualMin: row.actual_min,
    blockType: row.block_type,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    awayMin: row.away_min,
    extendedMin: row.extended_min,
    verificationTier: row.verification_tier,
    verificationMeta: meta,
    reasonText: row.reason_text,
  };
}

function publicDraft(row) {
  return {
    id: row.id,
    sourceType: row.source_type,
    title: row.title,
    dueAt: row.due_at,
    quoteSpan: row.quote_span,
    weekday: row.weekday,
    startMin: row.start_min,
    endMin: row.end_min,
    kind: row.kind,
    status: row.status,
  };
}

function publicClass(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    weekday: row.weekday,
    startMin: row.start_min,
    endMin: row.end_min,
    bufferBeforeMin: row.buffer_before_min,
    bufferAfterMin: row.buffer_after_min,
    locked: row.locked,
  };
}

function ensureAffinity(db, subject, score) {
  db.prepare(
    `INSERT INTO subject_affinity (subject, score, extensions, completions, questions, positive_reflections, updated_at)
     VALUES (?, ?, 0, 0, 0, 0, ?)
     ON CONFLICT(subject) DO NOTHING`,
  ).run(subject, score, new Date().toISOString());
}

function addAffinity(db, subject, delta, extra) {
  ensureAffinity(db, subject, 0);
  db.prepare(
    `UPDATE subject_affinity
     SET score = score + ?, extensions = extensions + ?, completions = completions + ?, questions = questions + ?, positive_reflections = positive_reflections + ?, updated_at = ?
     WHERE subject = ?`,
  ).run(delta, extra.extensions ?? 0, extra.completions ?? 0, extra.questions ?? 0, extra.positive_reflections ?? 0, new Date().toISOString(), subject);
}
