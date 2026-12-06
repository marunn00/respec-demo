/**
 * 식단 펫 서버 로직: 프로필, 끼니 기록, 물, 체중, 주간 통계, 보상 연결.
 *
 * 보상은 새 원장을 만들지 않고 기존 할 일 시스템(completeTaskWithProof)을 쓴다.
 * 매일 "식단:" 할 일 3개를 자동으로 만들고, 기록하면 그 할 일이 완료되어
 * 포인트·XP·스트릭·진화·SSE가 다른 펫과 똑같이 처리된다.
 */
import { z } from "zod";
import { prisma, runSqliteTx } from "../db";
import { emitPetProgressed, recordMealLoggedProgressTx } from "../progression";
import { emitRitualUpdated } from "../rituals";
import { now as clockNow } from "../life/clock";
import { publishUserEvent } from "../events";
import { completeTaskWithProof } from "../tasks";
import { ApiError } from "../users";
import { FOOD_BY_CODE, findFood, itemNutrition, PORTIONS } from "./foods";
import { bumpUserFoods, listUserFoods } from "./customFoods";
import {
  ageFromBirthYear,
  dayStatus,
  isMealMinor,
  mealTargets,
  type MealMode,
  type MealProfileInput,
  type MealSex,
  type MealTargets,
} from "./targets";

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const MEAL_SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

export const MEAL_TASK_TITLES = {
  first: "식단: 첫 끼 기록하기",
  second: "식단: 두 번째 끼 기록하기",
  water: "식단: 물 목표 채우기",
} as const;
const MEAL_TASK_TITLE_LIST = Object.values(MEAL_TASK_TITLES);

/* ───────── 날짜 (서울 기준) ───────── */

export function kstDateKey(d = clockNow()): string {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return k.toISOString().slice(0, 10);
}

export function shiftDateKey(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return kstDateKey(d);
}

function dayRange(key: string): { start: Date; end: Date } {
  const start = new Date(`${key}T00:00:00+09:00`);
  return { start, end: new Date(start.getTime() + 24 * 3600_000) };
}

/** 서울 시각 기준으로 끼니를 추정한다. */
export function guessSlot(now = clockNow()): MealSlot {
  const h = new Date(now.getTime() + 9 * 3600_000).getUTCHours();
  if (h >= 5 && h < 10) return "breakfast";
  if (h >= 10 && h < 15) return "lunch";
  if (h >= 17 && h < 21) return "dinner";
  return "snack";
}

/* ───────── 펫·프로필 ───────── */

export interface MealProfileSummary {
  sex: MealSex;
  heightCm: number;
  weightKg: number | null;
  activity: 1 | 2 | 3 | 4;
  mode: MealMode;
  showKcal: boolean;
  allergies: string;
  adjustKcal: number;
  cupMl: number;
}

async function loadMealPet(userId: number, petId: number) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    include: { user: { select: { id: true, nickname: true, birthYear: true } }, mealProfile: true },
  });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category !== "meal") throw new ApiError(400, "not_meal_pet");
  return pet;
}

function serializeProfile(row: {
  sex: string;
  heightCm: number;
  weightKg: number | null;
  activity: number;
  mode: string;
  showKcal: boolean;
  allergies: string;
  adjustKcal: number;
  cupMl: number;
}): MealProfileSummary {
  return {
    sex: row.sex === "M" ? "M" : "F",
    heightCm: row.heightCm,
    weightKg: row.weightKg,
    activity: Math.min(4, Math.max(1, row.activity)) as 1 | 2 | 3 | 4,
    mode: (["balance", "maintain", "lose", "gain"].includes(row.mode) ? row.mode : "balance") as MealMode,
    showKcal: row.showKcal,
    allergies: row.allergies,
    adjustKcal: row.adjustKcal,
    cupMl: row.cupMl,
  };
}

function toTargetInput(p: MealProfileSummary): MealProfileInput {
  return {
    sex: p.sex,
    heightCm: p.heightCm,
    weightKg: p.weightKg,
    activity: p.activity,
    mode: p.mode,
    adjustKcal: p.adjustKcal,
  };
}

const ProfileSchema = z.object({
  sex: z.enum(["F", "M"]),
  heightCm: z.number().min(120).max(220),
  weightKg: z.number().min(25).max(250).nullable().optional(),
  activity: z.number().int().min(1).max(4),
  mode: z.enum(["balance", "maintain", "lose", "gain"]).default("balance"),
  showKcal: z.boolean().optional(),
  allergies: z.string().max(200).optional(),
  cupMl: z.number().int().min(100).max(1000).optional(),
});

export async function upsertMealProfile(userId: number, petId: number, raw: unknown) {
  const pet = await loadMealPet(userId, petId);
  const parsed = ProfileSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_meal_profile");
  const age = ageFromBirthYear(pet.user.birthYear);
  const minor = isMealMinor(age);
  const input = parsed.data;
  if (minor && (input.mode === "lose" || input.mode === "gain")) {
    throw new ApiError(403, "minor_mode");
  }
  const data = {
    sex: input.sex,
    heightCm: input.heightCm,
    weightKg: minor ? null : input.weightKg ?? null,
    activity: input.activity,
    mode: input.mode,
    showKcal: input.showKcal ?? !minor,
    allergies: input.allergies ?? "",
    cupMl: input.cupMl ?? 250,
  };
  const row = await prisma.mealProfile.upsert({
    where: { petId },
    create: { petId, ...data },
    update: data,
  });
  return serializeProfile(row);
}

/* ───────── 매일 할 일 (보상 연결) ───────── */

export async function ensureDailyMealTasks(petId: number, date: string) {
  const { start, end } = dayRange(date);
  // 지난날 남은 식단 할 일은 건너뜀 처리 (목록이 쌓이지 않게)
  await prisma.task.updateMany({
    where: { petId, status: "todo", title: { in: MEAL_TASK_TITLE_LIST }, dueDate: { lt: start } },
    data: { status: "skipped" },
  });
  const existing = await prisma.task.findMany({
    where: { petId, title: { in: MEAL_TASK_TITLE_LIST }, dueDate: { gte: start, lt: end } },
  });
  const due = new Date(`${date}T12:00:00+09:00`);
  for (const title of MEAL_TASK_TITLE_LIST) {
    if (!existing.some((t) => t.title === title)) {
      await prisma.task.create({
        data: { petId, title, phase: 1, difficulty: 1, points: 10, status: "todo", dueDate: due },
      });
    }
  }
  return prisma.task.findMany({
    where: { petId, title: { in: MEAL_TASK_TITLE_LIST }, dueDate: { gte: start, lt: end } },
    orderBy: { id: "asc" },
  });
}

/* ───────── 오늘 요약 ───────── */

export interface MealItemSummary {
  id: number;
  code: string;
  name: string;
  portion: number;
  grams: number;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  sure: boolean;
}

export interface MealLogSummary {
  id: number;
  date: string;
  slot: MealSlot;
  mode: string;
  note: string;
  hasPhoto: boolean;
  createdAt: string;
  items: MealItemSummary[];
}

export interface DayTotals {
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  count: number;
}

function serializeLog(row: {
  id: number;
  date: string;
  slot: string;
  mode: string;
  note: string;
  photoPath: string | null;
  createdAt: Date;
  items: {
    id: number;
    foodCode: string;
    name: string;
    portion: number;
    grams: number;
    kcal: number;
    carbG: number;
    proteinG: number;
    fatG: number;
    sugarG: number;
    sodiumMg: number;
    sure: boolean;
  }[];
}): MealLogSummary {
  return {
    id: row.id,
    date: row.date,
    slot: (MEAL_SLOTS as readonly string[]).includes(row.slot) ? (row.slot as MealSlot) : "snack",
    mode: row.mode,
    note: row.note,
    hasPhoto: Boolean(row.photoPath),
    createdAt: row.createdAt.toISOString(),
    items: row.items.map((i) => ({
      id: i.id,
      code: i.foodCode,
      name: i.name,
      portion: i.portion,
      grams: i.grams,
      kcal: i.kcal,
      carbG: i.carbG,
      proteinG: i.proteinG,
      fatG: i.fatG,
      sugarG: i.sugarG,
      sodiumMg: i.sodiumMg,
      sure: i.sure,
    })),
  };
}

async function totalsFor(petId: number, date: string): Promise<DayTotals> {
  const items = await prisma.mealItem.findMany({ where: { meal: { petId, date } } });
  const t: DayTotals = { kcal: 0, carbG: 0, proteinG: 0, fatG: 0, sugarG: 0, sodiumMg: 0, count: 0 };
  for (const i of items) {
    t.kcal += i.kcal;
    t.carbG += i.carbG;
    t.proteinG += i.proteinG;
    t.fatG += i.fatG;
    t.sugarG += i.sugarG;
    t.sodiumMg += i.sodiumMg;
    t.count += 1;
  }
  t.kcal = Math.round(t.kcal);
  t.carbG = Math.round(t.carbG);
  t.proteinG = Math.round(t.proteinG);
  t.fatG = Math.round(t.fatG);
  t.sugarG = Math.round(t.sugarG);
  t.sodiumMg = Math.round(t.sodiumMg);
  return t;
}

async function waterTotal(petId: number, date: string) {
  const rows = await prisma.waterLog.findMany({ where: { petId, date }, orderBy: { id: "asc" } });
  const ml = rows.reduce((a, r) => a + r.ml, 0);
  const drinks = rows.filter((r) => r.source === "food").reduce((a, r) => a + r.ml, 0);
  return {
    ml,
    plainMl: ml - drinks,
    drinkMl: drinks,
    logs: rows.map((r) => ({ id: r.id, ml: r.ml, source: r.source, foodCode: r.foodCode, createdAt: r.createdAt.toISOString() })),
  };
}

async function latestWeightKg(petId: number): Promise<number | null> {
  const row = await prisma.weightLog.findFirst({ where: { petId }, orderBy: { date: "desc" } });
  return row?.kg ?? null;
}

export async function getMealTargetsFor(petId: number, birthYear: number, profile: MealProfileSummary) {
  const age = ageFromBirthYear(birthYear);
  const latest = isMealMinor(age) ? null : await latestWeightKg(petId);
  return mealTargets(toTargetInput(profile), age, latest);
}

/** 화면에 보여 줄 목표. 숫자를 숨기는 사용자에게는 kcal 숫자를 지운다. */
function publicTargets(t: MealTargets, showKcal: boolean) {
  if (showKcal) return t;
  return { ...t, eer: null, min: null, max: null, floor: null };
}

export async function getMealToday(userId: number, petId: number, date = kstDateKey()) {
  const pet = await loadMealPet(userId, petId);
  const age = ageFromBirthYear(pet.user.birthYear);
  const minor = isMealMinor(age);
  if (!pet.mealProfile) {
    return { needsSetup: true as const, minor, date };
  }
  const profile = serializeProfile(pet.mealProfile);
  const targets = await getMealTargetsFor(petId, pet.user.birthYear, profile);
  const tasks = await ensureDailyMealTasks(petId, date);
  const logs = await prisma.mealLog.findMany({
    where: { petId, date },
    include: { items: { orderBy: { id: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
  const totals = await totalsFor(petId, date);
  const water = await waterTotal(petId, date);
  const week = await weekDots(petId, targets, date);
  const concern = await hasConcern(petId, date, targets);
  const showKcal = profile.showKcal;
  return {
    needsSetup: false as const,
    minor,
    date,
    profile,
    targets: publicTargets(targets, showKcal),
    totals: showKcal ? totals : { ...totals, kcal: null },
    status: dayStatus(totals.kcal, targets, totals.count),
    logs: logs.map((l) => {
      const s = serializeLog(l);
      return showKcal ? s : { ...s, items: s.items.map((i) => ({ ...i, kcal: null })) };
    }),
    water: { ...water, goalMl: targets.waterGoalMl },
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status })),
    week,
    concern,
    radar: nutrientRadar(totals, targets, water.ml),
  };
}

/** 남은 양 (서버 안에서만 씀, 화면에 안 나감). 프로필 없으면 600. */
export async function remainingKcalFor(userId: number, petId: number, date = kstDateKey()): Promise<number> {
  const pet = await loadMealPet(userId, petId);
  if (!pet.mealProfile) return 600;
  const targets = await getMealTargetsFor(petId, pet.user.birthYear, serializeProfile(pet.mealProfile));
  const totals = await totalsFor(petId, date);
  return Math.max(250, (targets.min + targets.max) / 2 - totals.kcal);
}

export interface RadarAxis {
  key: "carb" | "protein" | "fat" | "sugar" | "sodium" | "water";
  label: string;
  value: number;
  unit: "g" | "mg" | "mL";
  /** 기준값 (범위형은 권장 범위의 가운데, 상한형은 상한, 목표형은 목표) */
  ref: number;
  kind: "range" | "limit" | "goal";
  /** 기준 대비 % (그래프용, 0~150으로 자름) */
  pct: number;
  /** 범위형일 때 권장 범위 (기준 대비 %) */
  band: [number, number] | null;
}

/**
 * 하루 영양 육각형. 2020 한국인 영양소 섭취기준(KDRIs) 에너지 적정비율을 그램으로 바꿔 쓴다.
 * 탄수화물 55~65%, 단백질 7~20%, 지방 15~30%, 총당류 10~20%(상한 20%), 나트륨 2,300mg(만성질환위험감소섭취량), 물은 개인 목표.
 * 에너지 숫자를 숨기는 사용자에게도 그램/퍼센트만 보여 준다.
 */
export function nutrientRadar(totals: DayTotals, targets: MealTargets, waterMl: number): RadarAxis[] {
  const e = targets.eer;
  const range = (key: RadarAxis["key"], label: string, value: number, lo: number, hi: number, kcalPerG: number): RadarAxis => {
    const loG = (e * lo) / kcalPerG;
    const hiG = (e * hi) / kcalPerG;
    const ref = (loG + hiG) / 2;
    return {
      key,
      label,
      value: Math.round(value),
      unit: "g",
      ref: Math.round(ref),
      kind: "range",
      pct: clampPct((value / ref) * 100),
      band: [Math.round((loG / ref) * 100), Math.round((hiG / ref) * 100)],
    };
  };
  const sugarCap = (e * 0.2) / 4;
  return [
    range("carb", "탄수화물", totals.carbG, 0.55, 0.65, 4),
    range("protein", "단백질", totals.proteinG, 0.07, 0.2, 4),
    range("fat", "지방", totals.fatG, 0.15, 0.3, 9),
    { key: "sugar", label: "당류", value: Math.round(totals.sugarG), unit: "g", ref: Math.round(sugarCap), kind: "limit", pct: clampPct((totals.sugarG / sugarCap) * 100), band: null },
    { key: "sodium", label: "나트륨", value: Math.round(totals.sodiumMg), unit: "mg", ref: 2300, kind: "limit", pct: clampPct((totals.sodiumMg / 2300) * 100), band: null },
    { key: "water", label: "물", value: Math.round(waterMl), unit: "mL", ref: targets.waterGoalMl, kind: "goal", pct: clampPct((waterMl / targets.waterGoalMl) * 100), band: null },
  ];
}

const clampPct = (n: number) => Math.max(0, Math.min(150, Math.round(Number.isFinite(n) ? n : 0)));

async function weekDots(petId: number, targets: MealTargets, date: string) {
  const out: { date: string; status: "none" | "under" | "in" | "over"; waterDone: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = shiftDateKey(date, -i);
    const t = await totalsFor(petId, d);
    const w = await prisma.waterLog.aggregate({ where: { petId, date: d }, _sum: { ml: true } });
    out.push({ date: d, status: dayStatus(t.kcal, targets, t.count), waterDone: (w._sum.ml ?? 0) >= targets.waterGoalMl });
  }
  return out;
}

/* ───────── 끼니 저장 ───────── */

const SaveMealSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  slot: z.enum(MEAL_SLOTS),
  mode: z.enum(["text", "photo", "recent", "manual"]).default("text"),
  note: z.string().max(200).optional(),
  items: z
    .array(
      z.object({
        code: z.string(),
        portion: z.number(),
        sure: z.boolean().optional(),
      })
    )
    .min(1)
    .max(12),
});

export interface SaveMealResult {
  log: MealLogSummary;
  reward: { rewardPoints: number; rewardXp: number; bonusApplied: boolean } | null;
  waterAddedMl: number;
  waterReward: { rewardPoints: number; rewardXp: number } | null;
}

/** v4: meal/water logs that didn't settle a reward task still light the 끼니 lamp and give a little growth. */
async function recordExtraMealProgress(userId: number, petId: number, kind: "meal" | "water", logId: number) {
  try {
    const out = await runSqliteTx((tx) => recordMealLoggedProgressTx(tx, userId, petId, kind, logId));
    if (out.progress) emitPetProgressed(out.progress, kind);
    if (out.ritual && (out.ritual.litTransition || out.ritual.welcomeBackGranted)) {
      emitRitualUpdated(out.ritual.nickname, out.ritual.dto);
    }
  } catch (err) {
    console.warn("[meal] extra progress failed", err);
  }
}

export async function saveMeal(
  userId: number,
  petId: number,
  raw: unknown,
  opts?: { photoPath?: string }
): Promise<SaveMealResult> {
  const pet = await loadMealPet(userId, petId);
  if (!pet.mealProfile) throw new ApiError(409, "meal_profile_required");
  const parsed = SaveMealSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_meal");
  const input = parsed.data;
  const mine = await listUserFoods(userId);
  for (const it of input.items) {
    if (!findFood(it.code, mine)) throw new ApiError(400, "unknown_food");
    if (!(PORTIONS as readonly number[]).includes(it.portion)) throw new ApiError(400, "invalid_portion");
  }
  const date = input.date ?? kstDateKey();
  const today = kstDateKey();
  if (date > today || date < shiftDateKey(today, -7)) throw new ApiError(400, "invalid_meal_date");

  const nutrition = input.items.map((it) => ({ ...itemNutrition(it.code, it.portion, mine), sure: it.sure ?? true }));
  const drinks = nutrition.filter((n) => findFood(n.code, mine)?.role === "drink");
  await bumpUserFoods(userId, input.items.map((i) => i.code));

  const log = await prisma.mealLog.create({
    data: {
      petId,
      date,
      slot: input.slot,
      mode: opts?.photoPath ? "photo" : input.mode,
      note: input.note ?? "",
      photoPath: opts?.photoPath ?? null,
      items: {
        create: nutrition.map((n) => ({
          foodCode: n.code,
          name: n.name,
          portion: n.portion,
          grams: n.grams,
          kcal: n.kcal,
          carbG: n.carbG,
          proteinG: n.proteinG,
          fatG: n.fatG,
          sugarG: n.sugarG,
          sodiumMg: n.sodiumMg,
          sure: n.sure,
        })),
      },
    },
    include: { items: { orderBy: { id: "asc" } } },
  });

  // 음료는 수분으로도 함께 계산 (우유·커피·탄산 모두 마신 양에 포함)
  let waterAddedMl = 0;
  for (const d of drinks) {
    await prisma.waterLog.create({ data: { petId, date, ml: d.grams, source: "food", foodCode: d.code } });
    waterAddedMl += d.grams;
  }

  // 오늘 기록만 할 일 보상과 연결 (지난 기록 수정은 보상 없음)
  let reward: SaveMealResult["reward"] = null;
  if (date === today && !(await alertedToday(petId, date))) {
    const tasks = await ensureDailyMealTasks(petId, date);
    const next = tasks.find(
      (t) => t.status === "todo" && (t.title === MEAL_TASK_TITLES.first || t.title === MEAL_TASK_TITLES.second)
    );
    if (next) {
      const outcome = await completeTaskWithProof(userId, next.id, opts?.photoPath ? { proofImagePath: opts.photoPath } : undefined);
      if (!outcome.alreadyCompleted) {
        reward = { rewardPoints: outcome.rewardPoints, rewardXp: outcome.rewardXp, bonusApplied: outcome.bonusApplied };
        await prisma.mealLog.update({ where: { id: log.id }, data: { taskId: next.id } });
      }
    }
  }
  const waterReward = waterAddedMl > 0 ? await settleWaterTask(userId, petId, date) : null;
  if (date === today && !reward) await recordExtraMealProgress(userId, petId, "meal", log.id);

  publishUserEvent({
    type: "meal_logged",
    nickname: pet.user.nickname,
    petId,
    payload: { logId: log.id, slot: input.slot, foods: nutrition.map((n) => n.code) },
    ts: clockNow().toISOString(),
  });

  return { log: serializeLog(log), reward, waterAddedMl, waterReward };
}

export async function deleteMeal(userId: number, petId: number, logId: number) {
  await loadMealPet(userId, petId);
  const log = await prisma.mealLog.findFirst({ where: { id: logId, petId } });
  if (!log) throw new ApiError(404, "meal_not_found");
  // 보상은 회수하지 않는다 (정직하게 고치는 것이 손해가 되지 않게)
  const itemIds = (await prisma.mealItem.findMany({ where: { mealId: logId }, select: { foodCode: true } })).map((i) => i.foodCode);
  if (itemIds.length) {
    const drinkLogs = await prisma.waterLog.findMany({ where: { petId, date: log.date, source: "food", foodCode: { in: itemIds } } });
    for (const code of itemIds) {
      const w = drinkLogs.find((d) => d.foodCode === code);
      if (w) {
        await prisma.waterLog.delete({ where: { id: w.id } });
        drinkLogs.splice(drinkLogs.indexOf(w), 1);
      }
    }
  }
  await prisma.mealLog.delete({ where: { id: logId } });
  return { deletedLogId: logId };
}

/* ───────── 물 ───────── */

async function settleWaterTask(userId: number, petId: number, date: string) {
  if (date !== kstDateKey()) return null;
  const pet = await loadMealPet(userId, petId);
  if (!pet.mealProfile) return null;
  const targets = await getMealTargetsFor(petId, pet.user.birthYear, serializeProfile(pet.mealProfile));
  const { ml } = await waterTotal(petId, date);
  if (ml < targets.waterGoalMl) return null;
  if (await alertedToday(petId, date)) return null;
  const tasks = await ensureDailyMealTasks(petId, date);
  const task = tasks.find((t) => t.title === MEAL_TASK_TITLES.water && t.status === "todo");
  if (!task) return null;
  const outcome = await completeTaskWithProof(userId, task.id);
  return outcome.alreadyCompleted ? null : { rewardPoints: outcome.rewardPoints, rewardXp: outcome.rewardXp };
}

export async function addWater(userId: number, petId: number, rawMl: unknown, source: "tap" | "text" = "tap") {
  const pet = await loadMealPet(userId, petId);
  let ml = typeof rawMl === "number" ? Math.round(rawMl) : NaN;
  if (rawMl === undefined || rawMl === null) {
    // 방의 워터 디스펜서 탭: 사용자가 설정한 컵 크기로 기록
    const profile = await prisma.mealProfile.findUnique({ where: { petId } });
    ml = profile?.cupMl ?? 250;
  }
  if (!Number.isFinite(ml) || ml < 50 || ml > 2000) throw new ApiError(400, "invalid_water_ml");
  const date = kstDateKey();
  const row = await prisma.waterLog.create({ data: { petId, date, ml, source } });
  const reward = await settleWaterTask(userId, petId, date);
  if (!reward) await recordExtraMealProgress(userId, petId, "water", row.id);
  const total = await waterTotal(petId, date);
  publishUserEvent({
    type: "water_logged",
    nickname: pet.user.nickname,
    petId,
    payload: { ml, totalMl: total.ml },
    ts: clockNow().toISOString(),
  });
  return { logId: row.id, totalMl: total.ml, reward };
}

export async function removeWater(userId: number, petId: number, logId: number) {
  await loadMealPet(userId, petId);
  const row = await prisma.waterLog.findFirst({ where: { id: logId, petId } });
  if (!row) throw new ApiError(404, "water_not_found");
  if (row.source === "food") throw new ApiError(400, "water_from_meal");
  await prisma.waterLog.delete({ where: { id: logId } });
  return { deletedLogId: logId };
}

/** "물 두 컵", "물 500ml", "물 마셨어" → mL. 물냉면·물만두는 걸리지 않게 '물' 다음에 양/마셨어가 와야 한다. */
const KNUM: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 반: 0.5 };
const WATER_RE =
  /(?:^|[\s,.])물\s*(?:을|를)?\s*(?:(\d+(?:\.\d+)?)\s*(ml|mL|ML|밀리|리터|l|L|잔|컵|병)|(한|두|세|네|다섯|반)\s*(잔|컵|병)|(마셨|마심|먹었))/;
export function parseWater(text: string, cupMl: number): number | null {
  const m = ` ${text}`.match(WATER_RE);
  if (!m) return null;
  let ml: number;
  if (m[1]) {
    const n = Number(m[1]);
    const u = m[2];
    ml = /ml|밀리/i.test(u) ? n : /리터|^l$/i.test(u) ? n * 1000 : u === "병" ? n * 500 : n * cupMl;
  } else if (m[3]) {
    const n = KNUM[m[3]];
    ml = m[4] === "병" ? n * 500 : n * cupMl;
  } else {
    ml = cupMl;
  }
  if (!(ml >= 50) || ml > 2000) return null;
  return Math.round(ml);
}

/* ───────── 체중 (만 19세 이상) ───────── */

const WEIGHT_RE = /(?:체중|몸무게)\s*(?:은|는|이|:)?\s*(\d{2,3}(?:\.\d)?)|(\d{2,3}(?:\.\d)?)\s*(?:kg|킬로)\s*(?:나왔|됐|이야|찍)/i;
export function parseWeight(text: string): number | null {
  const m = text.match(WEIGHT_RE);
  if (!m) return null;
  const kg = Number(m[1] ?? m[2]);
  return kg >= 30 && kg <= 250 ? kg : null;
}

async function requireAdult(userId: number, petId: number) {
  const pet = await loadMealPet(userId, petId);
  if (isMealMinor(ageFromBirthYear(pet.user.birthYear))) throw new ApiError(403, "minor_weight");
  return pet;
}

export async function addWeight(userId: number, petId: number, rawKg: unknown) {
  await requireAdult(userId, petId);
  const kg = typeof rawKg === "number" ? Math.round(rawKg * 10) / 10 : NaN;
  if (!Number.isFinite(kg) || kg < 30 || kg > 250) throw new ApiError(400, "invalid_weight");
  const date = kstDateKey();
  await prisma.weightLog.upsert({
    where: { petId_date: { petId, date } },
    create: { petId, date, kg },
    update: { kg },
  });
  return getWeightSummary(userId, petId);
}

/** 지수이동평균(0.15) 추세. 하루하루 오르내림 대신 추세만 본다. */
export function trendSeries(points: { date: string; kg: number }[], endDate: string, days: number) {
  const byDate = new Map(points.map((p) => [p.date, p.kg]));
  const start = shiftDateKey(endDate, -(days - 1));
  let trend: number | null = null;
  for (const p of [...points].sort((a, b) => a.date.localeCompare(b.date))) {
    if (p.date >= start) break;
    trend = trend === null ? p.kg : trend + 0.15 * (p.kg - trend);
  }
  const out: { date: string; kg: number | null; trend: number | null }[] = [];
  for (let i = 0; i < days; i++) {
    const d = shiftDateKey(start, i);
    const kg = byDate.get(d) ?? null;
    if (kg !== null) trend = trend === null ? kg : trend + 0.15 * (kg - trend);
    out.push({ date: d, kg, trend: trend === null ? null : Math.round(trend * 100) / 100 });
  }
  return out;
}

export async function getWeightSummary(userId: number, petId: number) {
  const pet = await requireAdult(userId, petId);
  const today = kstDateKey();
  const rows = await prisma.weightLog.findMany({
    where: { petId, date: { gte: shiftDateKey(today, -60) } },
    orderBy: { date: "asc" },
  });
  const series = trendSeries(rows.map((r) => ({ date: r.date, kg: r.kg })), today, 28);
  const check = pet.mealProfile ? await weeklyCheck(petId, pet.user.birthYear, serializeProfile(pet.mealProfile)) : null;
  return { series, check };
}

/** 주간 목표 범위 점검: 섭취량과 체중 추세로 실제 소비량을 추정해 조정값을 제안한다. */
export async function weeklyCheck(petId: number, birthYear: number, profile: MealProfileSummary) {
  const today = kstDateKey();
  const rows = await prisma.weightLog.findMany({
    where: { petId, date: { gte: shiftDateKey(today, -60) } },
    orderBy: { date: "asc" },
  });
  const series = trendSeries(rows.map((r) => ({ date: r.date, kg: r.kg })), today, 14);
  const weighIns = series.filter((s) => s.kg !== null).length;
  const foodDays: number[] = [];
  for (let i = 1; i <= 14; i++) {
    const t = await totalsFor(petId, shiftDateKey(today, -i));
    if (t.count >= 3) foodDays.push(t.kcal);
  }
  const need = { weighIns: 8, foodDays: 8 };
  if (weighIns < need.weighIns || foodDays.length < need.foodDays) {
    return { ready: false as const, weighIns, foodDays: foodDays.length, need };
  }
  const first = series.find((s) => s.trend !== null)!;
  const last = series[series.length - 1];
  const span = Math.max(7, (Date.parse(last.date) - Date.parse(first.date)) / 864e5);
  const slope = ((last.trend! - first.trend!) / span) * 7; // kg/주
  const avgIn = foodDays.reduce((a, b) => a + b, 0) / foodDays.length;
  const tdee = avgIn - (slope * 7700) / 7;
  const age = ageFromBirthYear(birthYear);
  const raw = mealTargets({ ...toTargetInput(profile), adjustKcal: 0 }, age, last.trend);
  const rawCenter = (raw.min + raw.max) / 2;
  const want = profile.mode === "lose" ? tdee - 400 : profile.mode === "gain" ? tdee + 250 : tdee;
  const cur = profile.adjustKcal;
  let next = Math.max(-300, Math.min(300, want - rawCenter));
  next = Math.max(cur - 150, Math.min(cur + 150, next));
  next = Math.round(next / 10) * 10;
  let reason: string | null = null;
  const fast = slope < -0.01 * last.trend!;
  if (fast) {
    next = Math.max(next, cur + 100);
    reason = "체중이 주 1%보다 빠르게 줄고 있어 범위를 올렸어요.";
  } else if (next < cur) {
    reason = "기록한 섭취량에 비해 체중이 덜 줄어서, 실제 소비량이 계산보다 낮은 것 같아요.";
  } else if (next > cur) {
    reason = "기록한 섭취량에 비해 체중이 더 줄어서, 실제 소비량이 계산보다 높은 것 같아요.";
  }
  const now = mealTargets({ ...toTargetInput(profile) }, age, last.trend);
  const preview = mealTargets({ ...toTargetInput(profile), adjustKcal: next }, age, last.trend);
  return {
    ready: true as const,
    weighIns,
    foodDays: foodDays.length,
    slopeKgPerWeek: Math.round(slope * 100) / 100,
    avgIntake: Math.round(avgIn),
    estimatedTdee: Math.round(tdee / 10) * 10,
    currentAdjust: cur,
    nextAdjust: next,
    now: { min: now.min, max: now.max, floor: now.floor },
    preview: { min: preview.min, max: preview.max },
    reason,
  };
}

export async function applyWeeklyAdjust(userId: number, petId: number, rawAdjust: unknown) {
  const pet = await requireAdult(userId, petId);
  if (!pet.mealProfile) throw new ApiError(409, "meal_profile_required");
  const check = await weeklyCheck(petId, pet.user.birthYear, serializeProfile(pet.mealProfile));
  if (!check.ready) throw new ApiError(409, "weekly_check_not_ready");
  // 사용자가 보낸 값이 아니라 서버가 방금 계산한 제안값만 적용한다
  if (rawAdjust !== check.nextAdjust) throw new ApiError(409, "weekly_check_changed");
  await prisma.mealProfile.update({ where: { petId }, data: { adjustKcal: check.nextAdjust } });
  return { adjustKcal: check.nextAdjust, range: check.preview };
}

/* ───────── 주간 통계 (AI 작업 4의 재료) ───────── */

export async function weeklyStats(userId: number, petId: number) {
  const pet = await loadMealPet(userId, petId);
  if (!pet.mealProfile) throw new ApiError(409, "meal_profile_required");
  const profile = serializeProfile(pet.mealProfile);
  const targets = await getMealTargetsFor(petId, pet.user.birthYear, profile);
  const today = kstDateKey();
  const days: { date: string; kcal: number; count: number; sugarG: number; sodiumMg: number; waterMl: number; proteinG: number }[] = [];
  for (let i = 7; i >= 1; i--) {
    const d = shiftDateKey(today, -i);
    const t = await totalsFor(petId, d);
    const w = await waterTotal(petId, d);
    days.push({ date: d, kcal: t.kcal, count: t.count, sugarG: t.sugarG, sodiumMg: t.sodiumMg, waterMl: w.ml, proteinG: t.proteinG });
  }
  const logged = days.filter((d) => d.count > 0);
  const recent = await prisma.mealItem.findMany({
    where: { meal: { petId, date: { gte: shiftDateKey(today, -7), lt: today } } },
    select: { foodCode: true, name: true },
  });
  const sweetDrinks = recent.filter((r) => FOOD_BY_CODE.get(r.foodCode)?.sweetDrink).length;
  const noodleOrFried = recent.filter((r) => ["F09", "F10", "F24", "F38", "F39", "F40", "F42"].includes(r.foodCode)).length;
  const candidates: { id: string; finding: string; goal: string }[] = [];
  if (logged.length < 3) {
    candidates.push({ id: "log_more", finding: `지난주 기록한 날 ${logged.length}일`, goal: "하루 한 끼만이라도 기록해 보기" });
  } else {
    const inRange = logged.filter((d) => d.kcal >= targets.min && d.kcal <= targets.max).length;
    const waterDays = days.filter((d) => d.waterMl >= targets.waterGoalMl).length;
    const lowProtein = logged.filter((d) => d.proteinG < 50).length;
    if (sweetDrinks >= 3) candidates.push({ id: "sweet", finding: `단 음료 ${sweetDrinks}번`, goal: "단 음료 한 번을 물이나 우유로 바꾸기" });
    if (waterDays <= 2) candidates.push({ id: "water", finding: `물 목표 채운 날 ${waterDays}일`, goal: "점심 먹고 물 한 컵 마시기" });
    if (lowProtein >= 3) candidates.push({ id: "protein", finding: `단백질이 적었던 날 ${lowProtein}일`, goal: "하루 한 끼에 계란·두부·우유 중 하나 더하기" });
    if (noodleOrFried >= 4) candidates.push({ id: "noodle", finding: `면·튀김 메뉴 ${noodleOrFried}번`, goal: "주 2번은 밥·국 메뉴로 바꿔 보기" });
    candidates.push({ id: "keep", finding: `기록 ${logged.length}일 중 목표 범위 안 ${inRange}일`, goal: "지금처럼 꾸준히 기록하기" });
  }
  return { petName: pet.name, days: days.map((d) => ({ date: d.date, count: d.count, waterMl: d.waterMl })), loggedDays: logged.length, candidates };
}

/* ───────── 안전 신호 ───────── */

export async function recordMealSignal(petId: number, level: "gentle" | "alert") {
  await prisma.mealSignal.create({ data: { petId, date: kstDateKey(), level } });
}

async function alertedToday(petId: number, date: string): Promise<boolean> {
  return (await prisma.mealSignal.count({ where: { petId, date, level: "alert" } })) > 0;
}

/** concern 단계: 7일 안 gentle 3번 이상, 또는 어제가 하한선 아래로 끝났을 때. */
async function hasConcern(petId: number, date: string, targets: MealTargets): Promise<boolean> {
  const gentle = await prisma.mealSignal.count({
    where: { petId, level: "gentle", date: { gte: shiftDateKey(date, -6), lte: date } },
  });
  if (gentle >= 3) return true;
  const y = await totalsFor(petId, shiftDateKey(date, -1));
  return y.count >= 2 && y.kcal < targets.floor;
}
