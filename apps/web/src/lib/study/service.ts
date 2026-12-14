/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/api/src/service.ts).
 *
 * 공부 펫 서비스. 보상·완료·성장은 여기(앱 서버)에서만 결정한다.
 * LLM은 판단 후보만 주고, 원장 기록은 트랜잭션 + 유일 키로 한 번만 남긴다.
 *
 * Integration notes (re:spec main app):
 * - One study pet per Pet row (category "study"); their single `pet` table becomes StudyProfile.
 * - Dates are Asia/Seoul keys from our clock (src/lib/life/clock.ts), so the dev clock moves them too.
 * - Their ledger stays the source of growth: Pet.formStage for a study pet = computeStage(ledger).
 *   Streak-based evolution never applies to it (see checkEvolutionEligible).
 * - Each new ledger event also grants our points/xp once (grantPetProgress with an idempotency key),
 *   so the wallet and level work like every other pet.
 * - Settings (model picker / GPU) are not ported: our LLM chain is configured by env, local only.
 */
import type { Prisma } from "@prisma/client";
import { prisma, runSqliteTx } from "../db";
import { kstDateKey, now as clockNow } from "../life/clock";
import { emitPetProgressed, grantPetProgress, type GrantPetProgressResult } from "../progression";
import { ApiError } from "../users";
import type { LlmCallConfig } from "../llm/client";
import {
  DiagnosticReq,
  GoalCandidatesReq,
  ProfileZ,
  ReflectionReq,
  SetupReq,
  TeachReq,
  TimerFinishReq,
  TimerStartReq,
  UnitDraftZ,
  curriculumTask,
  diagnosticTask,
  goalCandidatesTask,
  runStudyTask,
  teachJudgeTask,
  type JudgeSource,
  type StudySetupProfile,
  type UnitDraft,
} from "./ai";
import {
  BANNED_PHRASES,
  DEFAULT_RULES,
  STAGE_NAMES,
  checkFeasibility,
  computeStage,
  daysBetween,
  evaluateRecognition,
  isReturnDay,
  isoWeek,
  keywordRelated,
  nextStageTarget,
  taskMinutes,
  teachVerdict,
  timerEvidence,
  weekday,
  weeklyAchieved,
  type GoalKind,
  type Rules,
  type Stage,
  type TaskMode,
} from "./rules";
import { z } from "zod";

export const RULES_VERSION = "rules-2026-12-v1";

const g = globalThis as unknown as { __respecStudyRules?: Rules };
/** Current rule numbers (their `service.rules`). Tests may swap them; the ledger records RULES_VERSION. */
export function studyRules(): Rules {
  return g.__respecStudyRules ?? DEFAULT_RULES;
}
export function setStudyRules(rules: Rules | null): void {
  g.__respecStudyRules = rules ?? undefined;
}

/** Our wallet/xp grant per ledger event (their ledger only counts returns/points for growth). */
export const STUDY_PROGRESS: Record<string, { xp: number; bondXp: number; points: number; label: string }> = {
  return: { xp: 10, bondXp: 6, points: 5, label: "공부한 날" },
  daily: { xp: 5, bondXp: 2, points: 2, label: "오늘 분량" },
  weekly: { xp: 20, bondXp: 5, points: 10, label: "주간 목표" },
  milestone: { xp: 40, bondXp: 10, points: 20, label: "마일스톤 완료" },
};

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

export function studyToday(): string {
  return kstDateKey(clockNow());
}

/** Shame-free guard (their BANNED_PHRASES): any pet line that contains one is replaced by a safe line. */
export function shameFree(text: string, fallback: string): string {
  return BANNED_PHRASES.some((p) => text.includes(p)) ? fallback : text;
}

function parse<T>(schema: z.ZodType<T>, raw: unknown, code = "invalid_study_input"): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new ApiError(400, code);
  return r.data;
}

// ---------- 펫 · 프로필 ----------

export async function loadStudyPet(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { studyProfile: true } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category !== "study") throw new ApiError(400, "not_study_pet");
  return pet;
}

async function requireProfile(userId: number, petId: number) {
  const pet = await loadStudyPet(userId, petId);
  if (!pet.studyProfile) throw new ApiError(404, "study_setup_required");
  return { pet, profile: pet.studyProfile };
}

type ProfileRow = NonNullable<Awaited<ReturnType<typeof loadStudyPet>>["studyProfile"]>;

function studyDaysOf(p: { studyDaysJson: string }): number[] {
  try {
    const v = JSON.parse(p.studyDaysJson) as unknown;
    return Array.isArray(v) ? v.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  } catch {
    return [];
  }
}
function jsonList(s: string): string[] {
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// ---------- 펫 만들기 ----------

export async function studyGoalCandidates(raw: unknown, config?: LlmCallConfig) {
  const b = parse(GoalCandidatesReq, raw);
  const r = await runStudyTask(goalCandidatesTask(b.subject, b.purpose), config);
  return { candidates: r.data.candidates, source: r.source };
}

export async function studyDiagnostic(raw: unknown, config?: LlmCallConfig) {
  const b = parse(DiagnosticReq, raw);
  const r = await runStudyTask(diagnosticTask(b.subject, b.gradeStage), config);
  if (!r.data) return { questions: null, source: r.source };
  // 모델이 정답을 한 자리에 몰아 두는 경향이 있어 보기 순서를 섞는다
  const questions = r.data.questions.map((q) => {
    const order = q.choices.map((_, i) => i).sort(() => Math.random() - 0.5);
    return { ...q, choices: order.map((i) => q.choices[i]), answerIndex: order.indexOf(q.answerIndex) };
  });
  return { questions, source: r.source };
}

export async function studyCurriculumPreview(rawProfile: unknown, config?: LlmCallConfig) {
  const profile = parse(ProfileZ, rawProfile);
  const r = await runStudyTask(curriculumTask(profile), config);
  const n = r.data.units.length;
  const per = n <= 6 ? 2 : 3;
  const units: UnitDraft[] = r.data.units.map((u, i) => ({
    title: u.title,
    learn: u.learn,
    concepts: u.concepts.slice(0, 5),
    estMinutes: Math.min(2400, Math.max(30, u.estMinutes)),
    goalTags: u.goalTags.slice(0, 3),
    milestone: Math.floor(i / per) + 1,
    skipped: false,
  }));
  return { units, feasibility: studyFeasibility(profile, units), source: r.source };
}

export function studyFeasibility(profile: StudySetupProfile, units: UnitDraft[]) {
  const total = units.filter((u) => !u.skipped).reduce((a, u) => a + u.estMinutes, 0);
  const f = checkFeasibility({
    totalMinutes: total,
    periodDays: profile.periodDays,
    studyDaysPerWeek: profile.studyDays.length,
    dailyMinutes: profile.dailyMinutes,
  });
  return {
    ...f,
    totalMinutes: total,
    suggestion: f.ok
      ? null
      : `이 기간에 다 하려면 하루 ${f.neededDailyMinutes}분 정도가 필요해. 목표 수준을 한 단계 낮추거나, 기간을 늘리거나, 하루 시간을 늘려 볼까?`,
  };
}

export function studyFeasibilityFromRaw(raw: unknown) {
  const b = parse(z.object({ profile: ProfileZ, units: z.array(UnitDraftZ).min(1).max(40) }), raw);
  return studyFeasibility(b.profile, b.units);
}

/** Their `adopt`, for an existing re:spec pet: saves profile, goals and curriculum once per key. */
export async function setupStudyPet(userId: number, petId: number, raw: unknown) {
  const input = parse(SetupReq, raw);
  await loadStudyPet(userId, petId);
  if (input.units.every((u) => u.skipped)) throw new ApiError(400, "study_no_units");
  const result = await runSqliteTx(
    async (tx) => {
      const same = await tx.studyProfile.findUnique({ where: { setupKey: input.idempotencyKey } });
      if (same) {
        if (same.petId !== petId) throw new ApiError(409, "study_setup_key_reused");
        return { duplicate: true };
      }
      const existing = await tx.studyProfile.findUnique({ where: { petId } });
      if (existing) throw new ApiError(409, "study_profile_exists");
      const p = input.profile;
      const at = clockNow();
      await tx.studyProfile.create({
        data: {
          petId,
          subject: p.subject,
          gradeStage: p.gradeStage,
          explainLevel: p.explainLevel,
          level: p.level,
          purpose: p.purpose,
          periodEnd: new Date(at.getTime() + p.periodDays * 86400000),
          dailyMinutes: p.dailyMinutes,
          studyDaysJson: JSON.stringify([...new Set(p.studyDays)].sort()),
          setupKey: input.idempotencyKey,
          createdAt: at,
        },
      });
      await tx.studyGoal.createMany({
        data: p.goals.map((goal, i) => ({ petId, title: goal.title, kind: goal.kind, targetLevel: goal.targetLevel, position: i })),
      });
      await tx.studyUnit.createMany({
        data: input.units.map((u, i) => ({
          petId,
          position: i,
          title: u.title,
          learn: u.learn,
          conceptsJson: JSON.stringify(u.concepts),
          estMinutes: u.estMinutes,
          goalTagsJson: JSON.stringify(u.goalTags),
          milestone: u.milestone,
          skipped: u.skipped,
          sessionsNeeded: Math.max(1, Math.ceil(u.estMinutes / p.dailyMinutes)),
        })),
      });
      // A study pet's form is its ledger stage; a fresh ledger starts at 일용.
      await tx.pet.update({ where: { id: petId }, data: { formStage: 1 } });
      return { duplicate: false };
    },
    { retryOnUnique: true }
  );
  return { ...result, state: await getStudyState(userId, petId) };
}

export async function acknowledgeStudyStage(userId: number, petId: number) {
  const { profile } = await requireProfile(userId, petId);
  const stage = computeStage(await studyStats(petId), studyRules());
  await prisma.studyProfile.update({ where: { id: profile.id }, data: { seenStage: stage } });
  return { stage };
}

// ---------- 조회 ----------

export async function studyStats(petId: number, db: Db = prisma) {
  const [sum, ms, total] = await Promise.all([
    db.studyRewardEvent.aggregate({ where: { petId }, _sum: { returnsDelta: true, pointsDelta: true } }),
    db.studyRewardEvent.count({ where: { petId, kind: "milestone" } }),
    db.studyUnit.findMany({ where: { petId, skipped: false }, select: { milestone: true }, distinct: ["milestone"] }),
  ]);
  return {
    returns: sum._sum.returnsDelta ?? 0,
    points: sum._sum.pointsDelta ?? 0,
    milestonesDone: ms,
    milestonesTotal: total.length,
  };
}

async function goalKind(petId: number, db: Db = prisma): Promise<GoalKind> {
  const goal = await db.studyGoal.findFirst({ where: { petId }, orderBy: { position: "asc" } });
  return (goal?.kind as GoalKind | undefined) ?? "exam";
}

async function recognizedForUnit(unitId: number, db: Db = prisma): Promise<number> {
  return db.studyDailyTask.count({ where: { unitId, status: "recognized" } });
}

export async function lastRecognizedDate(petId: number, before = studyToday(), db: Db = prisma): Promise<string | null> {
  const r = await db.studyDailyTask.findFirst({
    where: { petId, status: "recognized", date: { lt: before } },
    orderBy: { date: "desc" },
    select: { date: true },
  });
  return r?.date ?? null;
}

export type StudyTaskRow = Awaited<ReturnType<typeof prisma.studyDailyTask.findFirstOrThrow>>;

function taskView(t: StudyTaskRow) {
  return {
    id: t.id,
    date: t.date,
    unitId: t.unitId,
    concept: t.concept,
    text: t.text,
    minutes: t.minutes,
    mode: t.mode as TaskMode,
    status: t.status as "open" | "recognized" | "later",
    teachAttempts: t.teachAttempts,
  };
}

/** 오늘 분량은 하루 하나. 공부 요일이 아닌 날에도 만들고 "쉬는 요일 · 해도 돼"로 표시한다. */
export async function ensureStudyToday(petId: number, profile: ProfileRow) {
  const date = studyToday();
  const rules = studyRules();
  const last = await lastRecognizedDate(petId, date);
  const gap = last ? daysBetween(last, date) - 1 : null;
  let task = await prisma.studyDailyTask.findUnique({ where: { petId_date: { petId, date } } });
  if (!task) {
    const mode: TaskMode = isReturnDay(last, date, rules) ? "return" : "normal";
    const unit = await prisma.studyUnit.findFirst({ where: { petId, skipped: false, doneAt: null }, orderBy: { position: "asc" } });
    const minutes = taskMinutes(mode, profile.dailyMinutes, rules);
    let concept: string | null = null;
    let text: string;
    if (unit) {
      const concepts = jsonList(unit.conceptsJson);
      concept = concepts[(await recognizedForUnit(unit.id)) % Math.max(1, concepts.length)] ?? unit.title;
      text =
        mode === "return"
          ? `${unit.title} · ${concept} 한 가지만 다시 보기`
          : `${unit.title} · ${concept} 익히고, 배운 걸 펫에게 한 줄로 설명하기`;
    } else {
      text = "모든 단원을 마쳤어! 배운 단원을 펫에게 가르쳐 보자.";
    }
    try {
      task = await prisma.studyDailyTask.create({
        data: { petId, date, unitId: unit?.id ?? null, concept, text, minutes, mode, createdAt: clockNow() },
      });
    } catch {
      task = await prisma.studyDailyTask.findUniqueOrThrow({ where: { petId_date: { petId, date } } });
    }
  }
  const studyDay = studyDaysOf(profile).includes(weekday(date));
  return { task: { ...taskView(task), studyDay }, lastRecognizedGapDays: gap };
}

export async function studyEvidenceState(taskId: number, db: Db = prisma) {
  const rows = await db.studyEvidence.findMany({ where: { taskId, accepted: true }, select: { kind: true } });
  const has = (k: string) => rows.some((r) => r.kind === k);
  return { time: has("time"), content: has("teach"), reflection: has("reflection") };
}

/** 선톡 (앱을 열 때 먼저 건네는 말, 템플릿): 복귀 인사 → 다시 볼 곳 → 지난번 개념 → 첫 인사. */
export async function studyGreeting(petId: number, task: { mode: TaskMode; status: string }) {
  const stats = await studyStats(petId);
  if (task.status === "recognized") return "오늘 것 다 했어! 내일 또 보자.";
  if (task.mode === "return") return `돌아왔네. 지금까지 ${stats.returns}번 돌아왔어. 오늘은 하나만 하자.`;
  const review = await pendingReviewPoint(petId);
  if (review) return `지난번 ${review.concept}, 다시 볼 곳으로 표시해 뒀어. 오늘 한 번만 떠올려 볼까?`;
  const last = await prisma.studyEvidence.findFirst({
    where: { kind: "teach", accepted: true, task: { petId, date: { lt: studyToday() } } },
    orderBy: { task: { date: "desc" } },
    include: { task: { select: { concept: true } } },
  });
  if (last?.task.concept) return `지난번에 본 ${last.task.concept}, 하나만 다시 떠올려 볼까?`;
  return "안녕! 오늘 분량 한 장만 같이 해 보자.";
}

export async function pendingReviewPoint(petId: number) {
  return prisma.studyReviewPoint.findFirst({ where: { petId, resolvedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
}

/** The whole study-pet screen. Without a StudyProfile the sheet shows the setup flow. */
export async function getStudyState(userId: number, petId: number) {
  const pet = await loadStudyPet(userId, petId);
  const profile = pet.studyProfile;
  if (!profile) {
    return { needsSetup: true as const, pet: { id: pet.id, name: pet.name, species: pet.species } };
  }
  const rules = studyRules();
  const today = await ensureStudyToday(petId, profile);
  const stats = await studyStats(petId);
  const stage = computeStage(stats, rules);
  if (pet.formStage !== stage) await prisma.pet.update({ where: { id: petId }, data: { formStage: stage } });
  const [goals, units, recognizedCounts, teacher, lastTeacher, reviews, evidence] = await Promise.all([
    prisma.studyGoal.findMany({ where: { petId }, orderBy: { position: "asc" } }),
    prisma.studyUnit.findMany({ where: { petId }, orderBy: { position: "asc" } }),
    prisma.studyDailyTask.groupBy({ by: ["unitId"], where: { petId, status: "recognized" }, _count: { _all: true } }),
    prisma.studyTeacherSession.findFirst({ where: { petId, status: { not: "answered" } }, orderBy: { milestone: "asc" } }),
    prisma.studyTeacherSession.findFirst({ where: { petId, status: "answered" }, orderBy: { milestone: "desc" } }),
    prisma.studyReviewPoint.findMany({ where: { petId, resolvedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 }),
    studyEvidenceState(today.task.id),
  ]);
  const doneBy = new Map(recognizedCounts.map((r) => [r.unitId, r._count._all]));
  return {
    needsSetup: false as const,
    pet: {
      id: pet.id,
      name: pet.name,
      species: pet.species,
      subject: profile.subject,
      gradeStage: profile.gradeStage,
      explainLevel: profile.explainLevel,
      level: profile.level,
      dailyMinutes: profile.dailyMinutes,
      studyDays: studyDaysOf(profile),
      periodEnd: profile.periodEnd.toISOString(),
      stage,
      stageName: STAGE_NAMES[stage],
      stageUp: stage > profile.seenStage,
      sleeping: today.lastRecognizedGapDays !== null && today.lastRecognizedGapDays >= 7,
    },
    goals: goals.map((x) => ({ id: x.id, title: x.title, kind: x.kind as GoalKind, targetLevel: x.targetLevel })),
    units: units.map((u) => ({
      id: u.id,
      title: u.title,
      learn: u.learn,
      concepts: jsonList(u.conceptsJson),
      estMinutes: u.estMinutes,
      goalTags: jsonList(u.goalTagsJson),
      milestone: u.milestone,
      skipped: u.skipped,
      done: !!u.doneAt,
      sessionsNeeded: u.sessionsNeeded,
      sessionsDone: doneBy.get(u.id) ?? 0,
    })),
    stats,
    next: nextStageTarget(stats, rules),
    today: today.task,
    evidence,
    greeting: shameFree(await studyGreeting(petId, today.task), "안녕! 오늘 분량 한 장만 같이 해 보자."),
    teacher: teacher ? { id: teacher.id, milestone: teacher.milestone, status: teacher.status } : null,
    lastTeacher: lastTeacher
      ? {
          id: lastTeacher.id,
          milestone: lastTeacher.milestone,
          question: lastTeacher.question,
          answer: lastTeacher.answer,
          verdict: lastTeacher.verdict,
          objection: lastTeacher.objection,
          judgeSource: lastTeacher.judgeSource,
        }
      : null,
    reviews: reviews.map((r) => ({ id: r.id, concept: r.concept, source: r.source, createdAt: r.createdAt.toISOString() })),
    date: studyToday(),
    rulesVersion: RULES_VERSION,
  };
}

export type StudyStateDto = Awaited<ReturnType<typeof getStudyState>>;

// ---------- 오늘 분량 ----------

async function requireTask(petId: number, taskId: number, db: Db = prisma) {
  const t = await db.studyDailyTask.findFirst({ where: { id: taskId, petId } });
  if (!t) throw new ApiError(404, "study_task_not_found");
  return t;
}

async function requireTodayOpen(petId: number, taskId: number) {
  const t = await requireTask(petId, taskId);
  if (t.date !== studyToday()) throw new ApiError(409, "study_task_not_today");
  return t;
}

export async function studyTenMinute(userId: number, petId: number, taskId: number) {
  await requireProfile(userId, petId);
  const t = await requireTodayOpen(petId, taskId);
  if (t.status !== "open") throw new ApiError(409, "study_task_closed");
  if (t.mode === "normal") {
    const unit = t.unitId ? await prisma.studyUnit.findUnique({ where: { id: t.unitId }, select: { title: true } }) : null;
    const text = unit ? `${unit.title} · ${t.concept} 하나만 10분 보기` : t.text;
    await prisma.studyDailyTask.update({ where: { id: t.id }, data: { mode: "ten", minutes: studyRules().tenMinutes, text } });
  }
  return getStudyState(userId, petId);
}

// ---------- 타이머 (시간 증거) ----------

export async function studyTimerStart(userId: number, petId: number, raw: unknown) {
  await requireProfile(userId, petId);
  const b = parse(TimerStartReq, raw);
  const t = await requireTodayOpen(petId, b.taskId);
  const at = clockNow();
  const s = await prisma.studyTimerSession.create({ data: { taskId: t.id, plannedMinutes: b.minutes, startedAt: at } });
  return { sessionId: s.id, startedAt: at.toISOString(), plannedMinutes: b.minutes };
}

export async function studyTimerFinish(userId: number, petId: number, sessionId: number, raw: unknown) {
  await requireProfile(userId, petId);
  const b = parse(TimerFinishReq, raw);
  const s = await prisma.studyTimerSession.findFirst({ where: { id: sessionId, task: { petId } } });
  if (!s) throw new ApiError(404, "study_timer_not_found");
  if (s.finishedAt) {
    return {
      effectiveSeconds: s.effectiveSeconds ?? 0,
      valid: !!s.valid,
      duplicate: true,
      evaluation: await runEvaluate(petId, s.taskId),
    };
  }
  const at = clockNow();
  const elapsed = Math.max(0, Math.round((at.getTime() - s.startedAt.getTime()) / 1000));
  const ev = timerEvidence({ plannedMinutes: s.plannedMinutes, elapsedSeconds: elapsed, awaySegments: b.awaySegments }, studyRules());
  const outcome = await runSqliteTx(
    async (tx) => {
      const claimed = await tx.studyTimerSession.updateMany({
        where: { id: s.id, finishedAt: null },
        data: { finishedAt: at, effectiveSeconds: ev.effectiveSeconds, valid: ev.valid, finishKey: b.idempotencyKey },
      });
      if (claimed.count === 0) return { duplicate: true as const, ...(await evaluateTx(tx, petId, s.taskId)) };
      if (ev.valid) await addEvidence(tx, s.taskId, "time", true, null, "rule", b.idempotencyKey);
      return { duplicate: false as const, ...(await evaluateTx(tx, petId, s.taskId)) };
    },
    { retryOnUnique: true }
  );
  emitAll(outcome.progress);
  return { ...ev, duplicate: outcome.duplicate, evaluation: outcome.evaluation };
}

// ---------- 내용 증거 ----------

export async function studyTeach(userId: number, petId: number, raw: unknown, config?: LlmCallConfig) {
  const { pet, profile } = await requireProfile(userId, petId);
  const b = parse(TeachReq, raw);
  const prev = await prisma.studyEvidence.findUnique({ where: { idempotencyKey: b.idempotencyKey }, include: { task: true } });
  if (prev) {
    if (prev.task.petId !== petId) throw new ApiError(409, "study_key_reused");
    return { duplicate: true, verdict: prev.accepted ? "recognized" : "retry", evaluation: await runEvaluate(petId, prev.taskId) };
  }
  const t = await requireTodayOpen(petId, b.taskId);
  if (t.status === "later") throw new ApiError(409, "study_task_later");
  const unit = t.unitId ? await prisma.studyUnit.findUnique({ where: { id: t.unitId } }) : null;
  const concepts = unit ? jsonList(unit.conceptsJson) : [];
  const judged = await runStudyTask(
    teachJudgeTask({ subject: profile.subject, unitTitle: unit?.title ?? profile.subject, concepts, todayConcept: t.concept, text: b.text }),
    config
  );
  const attempt = t.teachAttempts + 1;
  const verdict = teachVerdict(judged.data.related, attempt);
  const outcome = await runSqliteTx(
    async (tx) => {
      const dup = await tx.studyEvidence.findUnique({ where: { idempotencyKey: b.idempotencyKey } });
      if (dup) return { duplicate: true, ...(await evaluateTx(tx, petId, t.id)) };
      await tx.studyDailyTask.update({ where: { id: t.id }, data: { teachAttempts: attempt } });
      await addEvidence(tx, t.id, "teach", verdict === "recognized", b.text, judged.source, b.idempotencyKey);
      if (verdict === "recognized") {
        // (re:spec addition) a review point is settled when a later explanation covers it again.
        const open = await tx.studyReviewPoint.findMany({ where: { petId, resolvedAt: null } });
        for (const r of open) {
          if (keywordRelated(b.text, [r.concept])) await tx.studyReviewPoint.update({ where: { id: r.id }, data: { resolvedAt: clockNow() } });
        }
        for (const c of judged.data.mistakenConcepts) {
          await tx.studyReviewPoint.create({ data: { petId, unitId: unit?.id ?? null, concept: c, source: "teach", createdAt: clockNow() } });
        }
      }
      if (verdict === "later" && t.status === "open") {
        await tx.studyDailyTask.update({ where: { id: t.id }, data: { status: "later" } });
      }
      return { duplicate: false, ...(await evaluateTx(tx, petId, t.id)) };
    },
    { retryOnUnique: true }
  );
  emitAll(outcome.progress);
  if (outcome.duplicate) return { duplicate: true, verdict, evaluation: outcome.evaluation };
  const retryLine = `오늘 본 ${t.concept ?? unit?.title ?? "것"} 말이야, 네 말로 한 문장만 더 해 줄래?`;
  return {
    duplicate: false,
    verdict,
    // 한 번 더 · 다음에는 상황에 맞는 정해진 문구를 쓴다 (모델 문장은 인정됐을 때만)
    reply:
      verdict === "later"
        ? "괜찮아, 내일 이어서 하자. 깎이는 건 없어."
        : verdict === "retry"
          ? retryLine
          : shameFree(judged.data.reply, "오, 그렇구나! 오늘 것 잘 들었어."),
    emotion: verdict === "recognized" ? judged.data.emotion : verdict === "retry" ? "curious" : "comforting",
    reviewConcepts: verdict === "recognized" ? judged.data.mistakenConcepts : [],
    source: judged.source,
    evaluation: outcome.evaluation,
    petName: pet.name,
  };
}

export async function studyReflection(userId: number, petId: number, raw: unknown) {
  await requireProfile(userId, petId);
  const b = parse(ReflectionReq, raw);
  const prev = await prisma.studyEvidence.findUnique({ where: { idempotencyKey: b.idempotencyKey }, include: { task: true } });
  if (prev) {
    if (prev.task.petId !== petId) throw new ApiError(409, "study_key_reused");
    return { duplicate: true, accepted: prev.accepted, evaluation: await runEvaluate(petId, prev.taskId) };
  }
  const t = await requireTodayOpen(petId, b.taskId);
  const accepted = b.text.trim().length >= 5;
  const outcome = await runSqliteTx(
    async (tx) => {
      await addEvidence(tx, t.id, "reflection", accepted, b.text, "rule", b.idempotencyKey);
      return evaluateTx(tx, petId, t.id);
    },
    { retryOnUnique: true }
  );
  emitAll(outcome.progress);
  return { duplicate: false, accepted, evaluation: outcome.evaluation };
}

async function addEvidence(
  tx: Tx,
  taskId: number,
  kind: "time" | "teach" | "reflection",
  accepted: boolean,
  text: string | null,
  source: JudgeSource,
  key: string
) {
  const exists = await tx.studyEvidence.findUnique({ where: { idempotencyKey: key } });
  if (exists) return;
  await tx.studyEvidence.create({
    data: { taskId, kind, accepted, text, judgeSource: source, idempotencyKey: key, createdAt: clockNow() },
  });
}

export interface StudyEvaluation {
  recognized: boolean;
  need: "time" | "content" | "reflection" | null;
  awarded: string[];
}

async function runEvaluate(petId: number, taskId: number): Promise<StudyEvaluation> {
  const r = await runSqliteTx((tx) => evaluateTx(tx, petId, taskId), { retryOnUnique: true });
  emitAll(r.progress);
  return r.evaluation;
}

/** 증거를 모아 인정 여부를 정하고, 인정되면 원장에 한 번만 기록한다. */
async function evaluateTx(
  tx: Tx,
  petId: number,
  taskId: number
): Promise<{ evaluation: StudyEvaluation; progress: GrantPetProgressResult[] }> {
  const t = await requireTask(petId, taskId, tx);
  const ev = await studyEvidenceState(t.id, tx);
  const r = evaluateRecognition(t.mode as TaskMode, await goalKind(petId, tx), ev);
  if (!r.recognized || t.status === "recognized") {
    return {
      evaluation: { recognized: t.status === "recognized", need: t.status === "recognized" ? null : r.need, awarded: [] },
      progress: [],
    };
  }
  const { awarded, progress } = await award(tx, t);
  return { evaluation: { recognized: true, need: null, awarded }, progress };
}

async function award(tx: Tx, t: StudyTaskRow): Promise<{ awarded: string[]; progress: GrantPetProgressResult[] }> {
  const rules = studyRules();
  const at = clockNow();
  const awarded: string[] = [];
  const events: { kind: string; ref: string }[] = [];
  const add = async (kind: string, ref: string, returnsDelta: number, pointsDelta: number) => {
    const exists = await tx.studyRewardEvent.findUnique({ where: { petId_kind_ref: { petId: t.petId, kind, ref } } });
    if (exists) return;
    await tx.studyRewardEvent.create({
      data: { petId: t.petId, kind, ref, returnsDelta, pointsDelta, rulesVersion: RULES_VERSION, createdAt: at },
    });
    awarded.push(kind);
    events.push({ kind, ref });
  };
  const upd = await tx.studyDailyTask.updateMany({
    where: { id: t.id, status: { not: "recognized" } },
    data: { status: "recognized", recognizedAt: at },
  });
  if (upd.count === 0) return { awarded, progress: [] };

  // 돌아온 횟수: 하루 한 번
  await add("return", t.date, 1, 0);
  // 오늘 목표 점수: 하루 최대 dailyPointCap
  const todayDaily = await tx.studyRewardEvent.count({ where: { petId: t.petId, kind: "daily", ref: { startsWith: `${t.date}:` } } });
  if (todayDaily < rules.dailyPointCap) await add("daily", `${t.date}:${t.id}`, 0, 1);

  // 단원 · 마일스톤
  if (t.unitId) {
    const unit = await tx.studyUnit.findUnique({ where: { id: t.unitId } });
    if (unit && !unit.doneAt && (await recognizedForUnit(unit.id, tx)) >= unit.sessionsNeeded) {
      await tx.studyUnit.update({ where: { id: unit.id }, data: { doneAt: at } });
      const left = await tx.studyUnit.count({
        where: { petId: t.petId, milestone: unit.milestone, skipped: false, doneAt: null },
      });
      if (left === 0) {
        await add("milestone", `m${unit.milestone}`, 0, rules.milestonePoints);
        const exists = await tx.studyTeacherSession.findUnique({
          where: { petId_milestone: { petId: t.petId, milestone: unit.milestone } },
        });
        if (!exists) {
          await tx.studyTeacherSession.create({
            data: { petId: t.petId, milestone: unit.milestone, status: "pending", createdAt: at },
          });
        }
      }
    }
  }

  // 주간 목표: 이번 주 공부 요일의 80% 이상 인정
  const profile = await tx.studyProfile.findUniqueOrThrow({ where: { petId: t.petId } });
  const week = isoWeek(t.date);
  const days = (
    await tx.studyDailyTask.findMany({ where: { petId: t.petId, status: "recognized" }, select: { date: true } })
  ).filter((d) => isoWeek(d.date) === week).length;
  if (weeklyAchieved(days, studyDaysOf(profile).length, rules)) await add("weekly", week, 0, rules.weeklyPoints);

  // Growth = ledger stage (their rules). Our formStage mirrors it; streak evolution is off for study pets.
  const stage: Stage = computeStage(await studyStats(t.petId, tx), rules);
  await tx.pet.update({ where: { id: t.petId }, data: { formStage: stage } });

  // Wallet/xp, once per ledger event (idempotent on the same key as the ledger row).
  const progress: GrantPetProgressResult[] = [];
  for (const { kind, ref } of events) {
    const grant = STUDY_PROGRESS[kind];
    if (!grant) continue;
    progress.push(
      await grantPetProgress(tx, {
        petId: t.petId,
        source: "study",
        xp: grant.xp,
        bondXp: grant.bondXp,
        points: grant.points,
        label: grant.label,
        idempotencyKey: `study:${t.petId}:${kind}:${ref}`,
        at,
      })
    );
  }
  return { awarded, progress };
}

function emitAll(progress: GrantPetProgressResult[]) {
  for (const p of progress) emitPetProgressed(p, "study");
}

// ---------- 다시 볼 곳 ----------

export async function resolveStudyReview(userId: number, petId: number, reviewId: number) {
  await requireProfile(userId, petId);
  const r = await prisma.studyReviewPoint.updateMany({ where: { id: reviewId, petId, resolvedAt: null }, data: { resolvedAt: clockNow() } });
  if (r.count === 0) throw new ApiError(404, "study_review_not_found");
  return getStudyState(userId, petId);
}

// ---------- 데이터 ----------

/** Their DELETE /data, scoped to one pet: removes the study profile and its whole ledger. */
export async function deleteStudyData(userId: number, petId: number, confirmed: unknown) {
  await loadStudyPet(userId, petId);
  if (confirmed !== true) throw new ApiError(400, "confirm_required");
  await runSqliteTx(async (tx) => {
    await tx.studyDailyTask.deleteMany({ where: { petId } });
    await tx.studyReviewPoint.deleteMany({ where: { petId } });
    await tx.studyTeacherSession.deleteMany({ where: { petId } });
    await tx.studyRewardEvent.deleteMany({ where: { petId } });
    await tx.studyUnit.deleteMany({ where: { petId } });
    await tx.studyGoal.deleteMany({ where: { petId } });
    await tx.studyProfile.deleteMany({ where: { petId } });
    await tx.pet.update({ where: { id: petId }, data: { formStage: 1 } });
  });
}

// ---------- chat / life-engine helpers ----------

/** Study days (per the profile) that passed without a recognized day, counted up to yesterday. */
export function idleStudyDays(lastRecognized: string | null, anchor: string, today: string, studyDays: number[]): number {
  const from = lastRecognized ?? anchor;
  const span = daysBetween(from, today) - 1;
  if (span <= 0) return 0;
  let n = 0;
  for (let i = 1; i <= span; i++) {
    const [y, m, d] = from.split("-").map(Number);
    const key = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (studyDays.includes(weekday(key))) n += 1;
  }
  return n;
}

/** Facts the chat and the life engine need about a study pet (null when not set up). */
export async function studyFacts(petId: number) {
  const profile = await prisma.studyProfile.findUnique({ where: { petId } });
  if (!profile) return null;
  const date = studyToday();
  const [last, review, task] = await Promise.all([
    lastRecognizedDate(petId, date),
    pendingReviewPoint(petId),
    prisma.studyDailyTask.findUnique({ where: { petId_date: { petId, date } } }),
  ]);
  return {
    subject: profile.subject,
    idleStudyDays: idleStudyDays(last, kstDateKey(profile.createdAt), date, studyDaysOf(profile)),
    lastRecognized: last,
    reviewConcept: review?.concept ?? null,
    todayText: task?.text ?? null,
    todayStatus: task?.status ?? null,
  };
}

/**
 * One study pet, two people's work: marunn00's focus sessions (src/lib/study/session.ts) reward
 * deadline work by minutes. Minutes already spent inside a study-pet timer must not be paid twice,
 * so a focus claim whose window overlaps a study-pet timer of the same owner is refused.
 */
export async function assertNoStudyTimerOverlap(userId: number, durationMin: unknown, at: Date = clockNow()) {
  if (typeof durationMin !== "number" || !Number.isFinite(durationMin) || durationMin <= 0) return;
  const from = new Date(at.getTime() - durationMin * 60_000);
  const overlap = await prisma.studyTimerSession.findFirst({
    where: {
      task: { pet: { userId } },
      startedAt: { lt: at },
      OR: [{ finishedAt: null }, { finishedAt: { gt: from } }],
    },
    select: { id: true, finishedAt: true, startedAt: true },
  });
  // An unfinished timer started long ago (abandoned tab) only blocks while it could still be running.
  if (overlap && (overlap.finishedAt || at.getTime() - overlap.startedAt.getTime() < 3 * 3600_000)) {
    throw new ApiError(409, "focus_covered_by_study_timer");
  }
}
