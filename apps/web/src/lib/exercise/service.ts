/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 *
 * 운동 펫 서버 로직 (프로토타입 "2. 저장" + "3. 서버 계산"의 Prisma 판).
 *  - 하루 기록: ExerciseDay (petId+date 유일), 제안: ExerciseSuggestion, 설정: ExerciseProfile.
 *  - 보상은 새 원장을 만들지 않고 PointLog + grantPetProgress, idempotencyKey로 날짜·종류마다 한 번.
 *  - 날짜는 서울 기준 (life/clock.now()).
 */
import { z } from "zod";
import type { ExerciseDay, ExerciseProfile, ExerciseSuggestion } from "@prisma/client";
import { prisma, runSqliteTx } from "../db";
import { kstDateKey, kstTime, now as clockNow } from "../life/clock";
import { emitPetProgressed, grantPetProgress } from "../progression";
import { ApiError } from "../users";
import { LINES } from "./dialogue";
import {
  MAX_LEVEL,
  MAX_WEEKLY,
  PLAN_B,
  PLAN_B_MINUTES,
  REWARD,
  START,
  adjustPatch,
  answerPatch,
  canAsk,
  clamp,
  diffDays,
  evaluateSuggestion,
  goalHint,
  goalText,
  isAskExpired,
  isReturnDay,
  isSport,
  isStartAnswer,
  nudgeDue,
  rewardDiff,
  shift,
  SUGGEST_MSG,
  streakWeeks,
  toOurProgress,
  unitOf,
  weekOf,
  weekStart,
  type DayLike,
  type ExerciseKind,
  type ExerciseSport,
  type SuggestionChange,
  type WeekStat,
} from "./rules";

/* ───────── DTO ───────── */

export interface ExerciseProfileDto {
  sport: ExerciseSport;
  sportName: string;
  unit: "km" | "min";
  level: number;
  weekly: number;
  maxLevel: number;
  maxWeekly: number;
  goal: string;
  hint: string | null;
  startDate: string;
  painHold: boolean;
  memoryNote: string;
}

export interface ExerciseDayDto {
  date: string;
  mode: "main" | "planB";
  planB: string;
  planBIndex: number;
  done: "main" | "planB" | null;
  sick: boolean;
  proof: string | null;
  km: number | null;
  minutes: number | null;
  returnDay: boolean;
  note: string | null;
}

export type ExerciseStatus = "painHold" | "sick" | "done-main" | "done-planB" | "planB" | "main";

export interface ExerciseCalendarCell {
  date: string;
  state: "main" | "planB" | "sick" | "none";
  today: boolean;
  future: boolean;
}

export interface ExerciseSuggestionDto {
  id: number;
  date: string;
  rule: number;
  change: SuggestionChange;
  message: string;
}

export interface ExerciseTodayDto {
  needsSetup: false;
  date: string;
  petName: string;
  profile: ExerciseProfileDto;
  today: ExerciseDayDto;
  status: ExerciseStatus;
  week: WeekStat;
  streakWeeks: number;
  greet: string;
  returnDay: boolean;
  suggestion: ExerciseSuggestionDto | null;
  calendar: ExerciseCalendarCell[];
  planBMinutes: number;
  reward: typeof REWARD;
}

export type ExerciseHomeDto = ExerciseTodayDto | { needsSetup: true; petName: string; date: string };

/* ───────── 펫·프로필 ───────── */

export async function loadExercisePet(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: { user: { select: { id: true, nickname: true, birthYear: true } }, exerciseProfile: true },
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category !== "exercise") throw new ApiError(400, "not_exercise_pet");
  return pet;
}

async function requireProfile(userId: number, petId: number) {
  const pet = await loadExercisePet(userId, petId);
  if (!pet.exerciseProfile) throw new ApiError(409, "exercise_setup_required");
  return { pet, profile: pet.exerciseProfile };
}

function sportOf(p: Pick<ExerciseProfile, "sport">): ExerciseSport {
  return isSport(p.sport) ? p.sport : "custom";
}
export function goalOf(p: Pick<ExerciseProfile, "sport" | "sportName" | "level">): string {
  return goalText(sportOf(p), p.sportName, p.level);
}

function serializeProfile(p: ExerciseProfile): ExerciseProfileDto {
  const sport = sportOf(p);
  return {
    sport,
    sportName: p.sportName,
    unit: unitOf(sport),
    level: p.level,
    weekly: p.weekly,
    maxLevel: MAX_LEVEL,
    maxWeekly: MAX_WEEKLY,
    goal: goalOf(p),
    hint: goalHint(sport),
    startDate: p.startDate,
    painHold: p.painHold,
    memoryNote: p.memoryNote,
  };
}

const SetupSchema = z.object({
  sport: z.enum(["gym", "run", "home", "custom"]),
  sportName: z.string().trim().min(1).max(12).optional(),
  answer: z.enum(["none", "some", "often"]),
  level: z.number().int().min(1).max(MAX_LEVEL).optional(),
  weekly: z.number().int().min(1).max(MAX_WEEKLY).optional(),
});

const SPORT_NAMES: Record<Exclude<ExerciseSport, "custom">, string> = { gym: "헬스장", run: "러닝", home: "홈트" };

/** 처음 설정 (탭 3번의 마지막 '이대로 시작'). 다시 부르면 플랜을 새로 정한다 (기록은 유지). */
export async function setupExercise(userId: number, petId: number, raw: unknown, at = clockNow()) {
  await loadExercisePet(userId, petId);
  const parsed = SetupSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_exercise_setup");
  const input = parsed.data;
  if (input.sport === "custom" && !input.sportName) throw new ApiError(400, "invalid_sport_name");
  if (!isStartAnswer(input.answer)) throw new ApiError(400, "invalid_exercise_setup");
  const base = START[input.answer];
  const t = kstDateKey(at);
  const sportName = input.sport === "custom" ? input.sportName!.replace(/\s+/g, " ") : SPORT_NAMES[input.sport];
  const data = {
    sport: input.sport,
    sportName,
    unit: unitOf(input.sport),
    startAnswer: input.answer,
    level: clamp(input.level ?? base.level, 1, MAX_LEVEL),
    weekly: clamp(input.weekly ?? base.weekly, 1, MAX_WEEKLY),
  };
  const existing = await prisma.exerciseProfile.findUnique({ where: { petId } });
  const row = existing
    ? await prisma.exerciseProfile.update({ where: { petId }, data })
    : await prisma.exerciseProfile.create({ data: { petId, ...data, startDate: t, basisDate: t } });
  return serializeProfile(row);
}

/* ───────── 하루 기록 ───────── */

function toDayLike(d: Pick<ExerciseDay, "date" | "done" | "sick">): DayLike {
  return { date: d.date, done: d.done, sick: d.sick };
}

async function dayMap(petId: number, from?: string): Promise<{ rows: ExerciseDay[]; map: Map<string, DayLike> }> {
  const rows = await prisma.exerciseDay.findMany({ where: { petId, ...(from ? { date: { gte: from } } : {}) }, orderBy: { date: "asc" } });
  return { rows, map: new Map(rows.map((r) => [r.date, toDayLike(r)])) };
}

/**
 * 오늘 기록. 처음 만들 때 7일 이상 쉬었으면 '복귀 첫날'(플랜 B로 시작), 난이도 판단 기록도 새로 모은다.
 */
export async function ensureDay(petId: number, profile: ExerciseProfile, t: string): Promise<ExerciseDay> {
  const found = await prisma.exerciseDay.findUnique({ where: { petId_date: { petId, date: t } } });
  if (found) return found;
  const lastDone = await prisma.exerciseDay.findFirst({ where: { petId, date: { lt: t }, done: { not: null } }, orderBy: { date: "desc" } });
  const returnDay = isReturnDay(lastDone?.date ?? null, profile.startDate, t);
  // 첫날(시작일)은 복귀가 아니다.
  const isReturn = returnDay && t !== profile.startDate;
  if (isReturn) await prisma.exerciseProfile.update({ where: { petId }, data: { basisDate: t } });
  try {
    return await prisma.exerciseDay.create({
      data: { petId, date: t, mode: isReturn ? "planB" : "main", planB: Math.floor(Math.random() * PLAN_B.length), returnDay: isReturn },
    });
  } catch {
    // 동시에 만들어졌으면 그 줄을 쓴다
    return prisma.exerciseDay.findUniqueOrThrow({ where: { petId_date: { petId, date: t } } });
  }
}

function serializeDay(d: ExerciseDay): ExerciseDayDto {
  const idx = ((d.planB % PLAN_B.length) + PLAN_B.length) % PLAN_B.length;
  return {
    date: d.date,
    mode: d.mode === "planB" ? "planB" : "main",
    planB: PLAN_B[idx],
    planBIndex: idx,
    done: d.done === "main" || d.done === "planB" ? d.done : null,
    sick: d.sick,
    proof: d.proof,
    km: d.km,
    minutes: d.minutes,
    returnDay: d.returnDay,
    note: d.note,
  };
}

function statusOf(profile: ExerciseProfile, d: ExerciseDay): ExerciseStatus {
  if (profile.painHold) return "painHold";
  if (d.sick && !d.done) return "sick";
  if (d.done) return d.done === "planB" ? "done-planB" : "done-main";
  return d.mode === "planB" ? "planB" : "main";
}

/* ───────── 2주 난이도 제안 ───────── */

function serializeAsk(a: ExerciseSuggestion): ExerciseSuggestionDto {
  return { id: a.id, date: a.date, rule: a.rule, change: a.change as SuggestionChange, message: a.message };
}

async function pendingSuggestion(petId: number, profile: ExerciseProfile, map: ReadonlyMap<string, DayLike>, t: string): Promise<ExerciseSuggestion | null> {
  const open = await prisma.exerciseSuggestion.findFirst({ where: { petId, answer: null }, orderBy: { id: "desc" } });
  if (open) {
    if (!isAskExpired(open.date, t)) return open;
    await prisma.exerciseSuggestion.update({ where: { id: open.id }, data: { answer: "ignored" } }); // 무시하면 유지
  }
  if (!canAsk(profile, t)) return null;
  const s = evaluateSuggestion(profile, map, t);
  if (!s) return null;
  await prisma.exerciseProfile.update({ where: { petId }, data: { lastAskDate: t } });
  return prisma.exerciseSuggestion.create({ data: { petId, date: t, rule: s.rule, change: s.change, message: SUGGEST_MSG[s.rule] } });
}

/* ───────── 오늘 요약 ───────── */

function calendarOf(map: ReadonlyMap<string, DayLike>, t: string): ExerciseCalendarCell[] {
  const from = shift(weekStart(t), -7);
  return Array.from({ length: 14 }, (_, i) => {
    const date = shift(from, i);
    const d = map.get(date);
    const state: ExerciseCalendarCell["state"] = d?.done === "main" ? "main" : d?.done === "planB" ? "planB" : d?.sick ? "sick" : "none";
    return { date, state, today: date === t, future: date > t };
  });
}

function greetOf(profile: ExerciseProfile, d: ExerciseDay, week: WeekStat, goal: string, planB: string): string {
  if (profile.painHold) return LINES.painHold();
  if (d.returnDay && !d.done) return LINES.returnBack();
  if (d.sick && !d.done) return LINES.sickAgain();
  if (d.done) return week.done >= week.target ? LINES.restDay() : LINES.already();
  if (d.mode === "planB") return LINES.light(planB);
  return LINES.home(week.done, week.target, goal);
}

export async function getExerciseToday(userId: number, petId: number, at = clockNow()): Promise<ExerciseHomeDto> {
  const pet = await loadExercisePet(userId, petId);
  const t = kstDateKey(at);
  if (!pet.exerciseProfile) return { needsSetup: true, petName: pet.name, date: t };
  const day = await ensureDay(petId, pet.exerciseProfile, t);
  const profile = await prisma.exerciseProfile.findUniqueOrThrow({ where: { petId } });
  const { map } = await dayMap(petId);
  const week = weekOf(map, weekStart(t), profile.weekly);
  const goal = goalOf(profile);
  const dayDto = serializeDay(day);
  const ask = profile.painHold ? null : await pendingSuggestion(petId, profile, map, t);
  return {
    needsSetup: false,
    date: t,
    petName: pet.name,
    profile: serializeProfile(profile),
    today: dayDto,
    status: statusOf(profile, day),
    week,
    streakWeeks: streakWeeks(map, profile.weekly, profile.startDate, t),
    greet: greetOf(profile, day, week, goal, dayDto.planB),
    returnDay: day.returnDay && !day.done,
    suggestion: ask ? serializeAsk(ask) : null,
    calendar: calendarOf(map, t),
    planBMinutes: PLAN_B_MINUTES,
    reward: REWARD,
  };
}

/* ───────── 완료 · 보상 ───────── */

export type ProofSource = "gym" | "record" | "trace" | "self" | "chat";

export interface ExerciseCompleteResult {
  already: boolean;
  kind: ExerciseKind;
  granted: { xp: number; points: number } | null;
  line: string;
  levelUp: number | null;
}

/**
 * 인증. 오늘 카드가 플랜 B면 플랜 B, 아니면 메인으로 센다 (프로토타입과 같음).
 * 하루 한 번, 플랜 B 뒤 메인은 차액만. PointLog.idempotencyKey = exercise:{petId}:{date}:{kind}.
 */
export async function completeExercise(
  userId: number,
  petId: number,
  proof: ProofSource,
  extra: { km?: number | null; minutes?: number | null; kind?: ExerciseKind } = {},
  at = clockNow()
): Promise<ExerciseCompleteResult> {
  const { profile } = await requireProfile(userId, petId);
  const t = kstDateKey(at);
  const d = await ensureDay(petId, profile, t);
  const kind: ExerciseKind = extra.kind ?? (d.mode === "planB" ? "planB" : "main");
  const diff = rewardDiff(d.done, kind);
  if (!diff) return { already: true, kind: (d.done as ExerciseKind) ?? kind, granted: null, line: LINES.already(), levelUp: null };

  const ours = toOurProgress(diff);
  const levelBefore = (await prisma.pet.findUniqueOrThrow({ where: { id: petId }, select: { level: true } })).level;
  const granted = await runSqliteTx(async (tx) => {
    await tx.exerciseDay.update({
      where: { id: d.id },
      data: { done: kind, proof, mode: "main", km: extra.km ?? d.km, minutes: extra.minutes ?? d.minutes },
    });
    return grantPetProgress(tx, {
      petId,
      source: "exercise",
      xp: ours.xp,
      bondXp: ours.bondXp,
      points: ours.points,
      label: kind === "planB" ? "운동 플랜 B" : "운동 인증",
      idempotencyKey: `exercise:${petId}:${t}:${kind}`,
      at,
    });
  });
  emitPetProgressed(granted, "exercise", at);
  if (!granted.applied) return { already: true, kind, granted: null, line: LINES.already(), levelUp: null };
  return {
    already: false,
    kind,
    granted: { xp: ours.xp, points: ours.points },
    line: kind === "planB" ? LINES.completeLight() : LINES.complete(),
    levelUp: granted.pet.level > levelBefore ? granted.pet.level : null,
  };
}

/** 플랜 B 카드로 바꾸기 (next=다른 거) / 원래 목표로. 복귀 첫날은 원래 목표로 못 돌린다. */
export async function setExerciseMode(userId: number, petId: number, mode: "planB" | "main", next = false, at = clockNow()) {
  const { profile } = await requireProfile(userId, petId);
  const t = kstDateKey(at);
  const d = await ensureDay(petId, profile, t);
  if (d.done) return { day: serializeDay(d), line: LINES.already() };
  if (mode === "main") {
    if (d.returnDay) return { day: serializeDay(d), line: LINES.returnBack() };
    const row = await prisma.exerciseDay.update({ where: { id: d.id }, data: { mode: "main" } });
    return { day: serializeDay(row), line: LINES.suggestMain(goalOf(profile)) };
  }
  const row = await prisma.exerciseDay.update({
    where: { id: d.id },
    data: { mode: "planB", ...(next ? { planB: (d.planB + 1) % PLAN_B.length } : {}) },
  });
  const day = serializeDay(row);
  return { day, line: next ? `그럼 '${day.planB}' 어때?` : LINES.light(day.planB) };
}

/** 아파서 쉬기: 오늘 퀘스트를 닫고 이번 주 횟수를 1번 줄임. 하루 한 번. 이미 운동한 날은 줄이지 않음. */
export async function markExerciseSick(userId: number, petId: number, ongoing: boolean, at = clockNow()) {
  const { profile } = await requireProfile(userId, petId);
  const t = kstDateKey(at);
  const d = await ensureDay(petId, profile, t);
  if (ongoing) await prisma.exerciseProfile.update({ where: { petId }, data: { painHold: true } });
  if (d.done) return { afterDone: true, again: false, line: ongoing ? LINES.sickOngoing() : LINES.sickAfterDone() };
  const again = d.sick;
  if (!again) await prisma.exerciseDay.update({ where: { id: d.id }, data: { sick: true } });
  return { afterDone: false, again, line: ongoing ? LINES.sickOngoing() : again ? LINES.sickAgain() : LINES.sick() };
}

/** "괜찮아졌어, 다시 시작" */
export async function resumeExercise(userId: number, petId: number) {
  await requireProfile(userId, petId);
  await prisma.exerciseProfile.update({ where: { petId }, data: { painHold: false } });
  return { line: LINES.painResume() };
}

/** 한 줄 회고 (쓰고 싶을 때만, 100자) */
export async function saveExerciseReflection(userId: number, petId: number, note: unknown, at = clockNow()) {
  const { profile } = await requireProfile(userId, petId);
  if (note !== null && typeof note !== "string") throw new ApiError(400, "invalid_note");
  const t = kstDateKey(at);
  const d = await ensureDay(petId, profile, t);
  const text = typeof note === "string" ? note.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  const row = await prisma.exerciseDay.update({ where: { id: d.id }, data: { note: text || null } });
  return { day: serializeDay(row), line: LINES.noted() };
}

/** 플랜 카드: 쉽게 / 어렵게 / 횟수 */
export async function adjustExercisePlan(userId: number, petId: number, action: unknown, weekly?: unknown) {
  const { profile } = await requireProfile(userId, petId);
  if (action !== "easier" && action !== "harder" && action !== "weekly") throw new ApiError(400, "invalid_adjust");
  if (action === "weekly" && (typeof weekly !== "number" || !Number.isFinite(weekly))) throw new ApiError(400, "invalid_weekly");
  const patch = adjustPatch(profile, action, typeof weekly === "number" ? weekly : undefined);
  if (!patch) {
    return { changed: false, profile: serializeProfile(profile), line: action === "easier" ? LINES.cantEasier() : LINES.cantHarder() };
  }
  const row = await prisma.exerciseProfile.update({ where: { petId }, data: patch });
  const line = action === "weekly" ? LINES.weekly(row.weekly) : action === "easier" ? LINES.easier(goalOf(row)) : LINES.harder(goalOf(row));
  return { changed: true, profile: serializeProfile(row), line };
}

/** 2주 제안에 '좋아' / '그대로' */
export async function respondExerciseSuggestion(userId: number, petId: number, id: unknown, yes: unknown, at = clockNow()) {
  const { profile } = await requireProfile(userId, petId);
  if (!Number.isSafeInteger(id) || typeof yes !== "boolean") throw new ApiError(400, "invalid_suggestion_answer");
  const ask = await prisma.exerciseSuggestion.findFirst({ where: { id: Number(id), petId, answer: null } });
  if (!ask) throw new ApiError(404, "suggestion_not_found");
  const t = kstDateKey(at);
  const patch = answerPatch(profile, ask.change as SuggestionChange, yes, t);
  const [, row] = await prisma.$transaction([
    prisma.exerciseSuggestion.update({ where: { id: ask.id }, data: { answer: yes ? "yes" : "no" } }),
    prisma.exerciseProfile.update({ where: { petId }, data: patch }),
  ]);
  return { profile: serializeProfile(row), line: yes ? LINES.suggestYes(goalOf(row), row.weekly) : LINES.suggestNo() };
}

/** 기억 노트 저장 (대화가 갱신) */
export async function saveExerciseMemoryNote(petId: number, note: string) {
  await prisma.exerciseProfile.updateMany({ where: { petId }, data: { memoryNote: note.slice(0, 60) } });
}

/** 지난 n주 기록 (기록 탭 · 달력) */
export async function getExerciseCalendar(userId: number, petId: number, weeks = 2, at = clockNow()) {
  const { profile } = await requireProfile(userId, petId);
  const t = kstDateKey(at);
  const n = clamp(Math.round(weeks), 1, 12);
  const from = shift(weekStart(t), -7 * (n - 1));
  const { rows, map } = await dayMap(petId);
  const cells = Array.from({ length: 7 * n }, (_, i) => {
    const date = shift(from, i);
    const d = map.get(date);
    const row = rows.find((r) => r.date === date);
    return {
      date,
      state: (d?.done === "main" ? "main" : d?.done === "planB" ? "planB" : d?.sick ? "sick" : "none") as ExerciseCalendarCell["state"],
      today: date === t,
      future: date > t,
      note: row?.note ?? null,
    };
  });
  const weeksOut = Array.from({ length: n }, (_, i) => weekOf(map, shift(from, i * 7), profile.weekly));
  return { cells, weeks: weeksOut, streakWeeks: streakWeeks(map, profile.weekly, profile.startDate, t), weekly: profile.weekly };
}

/* ───────── 저녁 말 걸기 (life engine) ───────── */

/**
 * 저녁 넛지가 지금 필요한가 (규칙만, 부작용 없음). life/rules.ts의 exercise_evening_nudge가 쓴다.
 * 하루 한 번 · 조용한 시간 · 하루 상한은 라이프 엔진이 지킨다.
 */
export async function exerciseNudgeFacts(petId: number, at = clockNow()): Promise<{ goal: string; week: WeekStat; planB: string } | null> {
  const profile = await prisma.exerciseProfile.findUnique({ where: { petId } });
  if (!profile) return null;
  const t = kstDateKey(at);
  const { rows, map } = await dayMap(petId, shift(weekStart(t), -1));
  const today = rows.find((r) => r.date === t);
  const week = weekOf(map, weekStart(t), profile.weekly);
  const lastDoneRow = await prisma.exerciseDay.findFirst({ where: { petId, date: { lt: t }, done: { not: null } }, orderBy: { date: "desc" } });
  const last = today?.done ? t : lastDoneRow?.date ?? null;
  const gap = diffDays(last ?? profile.startDate, t);
  const due = nudgeDue({
    hour: kstTime(at).hour,
    todayDone: Boolean(today?.done),
    todaySick: Boolean(today?.sick),
    painHold: profile.painHold,
    week,
    gapDays: gap,
  });
  if (!due) return null;
  const idx = today ? ((today.planB % PLAN_B.length) + PLAN_B.length) % PLAN_B.length : 0;
  return { goal: goalOf(profile), week, planB: PLAN_B[idx] };
}

