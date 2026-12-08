/**
 * 사용자 등록 음식 ("못 찾은 음식"을 직접 입력).
 * - 서버(DB)에 사용자별로 저장하고, 이후 그 사용자의 글/사진 인식·검색 후보에 항상 넣는다.
 *   → 로컬 LLM이 다음부터 이 음식을 고를 수 있게 된다 (모델 재학습이 아니라 후보 목록에 추가).
 * - 숫자는 사용자가 넣은 값 그대로 쓰고, 칼로리를 비우면 탄·단·지로 계산한다 (4/4/9).
 */
import { z } from "zod";
import { prisma } from "../db";
import { ApiError } from "../users";
import { FOOD_BY_CODE, type FoodItem } from "./foods";

export const CUSTOM_PREFIX = "U";
export const MAX_CUSTOM_FOODS = 300;

export function isCustomCode(code: string): boolean {
  return /^U\d+$/.test(code);
}

type CustomRow = {
  id: number;
  name: string;
  aliases: string;
  servingG: number;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  sugarG: number;
  sodiumMg: number;
  isDrink: boolean;
};

export function customToFood(row: CustomRow): FoodItem {
  return {
    code: `${CUSTOM_PREFIX}${row.id}`,
    name: row.name,
    aliases: row.aliases ? row.aliases.split(",").map((a) => a.trim()).filter(Boolean) : [],
    servingG: row.servingG,
    kcal: row.kcal,
    carbG: row.carbG,
    proteinG: row.proteinG,
    fatG: row.fatG,
    sugarG: row.sugarG,
    sodiumMg: row.sodiumMg,
    role: row.isDrink ? "drink" : "main",
    places: ["편의점", "식당", "집"],
    sweetDrink: false,
  };
}

/** 이 사용자가 등록한 음식 (자주 쓴 것 먼저). */
export async function listUserFoods(userId: number): Promise<FoodItem[]> {
  const rows = await prisma.customFood.findMany({
    where: { userId },
    orderBy: [{ useCount: "desc" }, { updatedAt: "desc" }],
    take: MAX_CUSTOM_FOODS,
  });
  return rows.map(customToFood);
}

const num = (max: number) => z.number().min(0).max(max);

export const CustomFoodInput = z
  .object({
    name: z.string().trim().min(1).max(30),
    aliases: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
    servingG: z.number().int().min(1).max(3000).optional(),
    kcal: num(5000).optional().nullable(),
    carbG: num(1000).optional(),
    proteinG: num(500).optional(),
    fatG: num(500).optional(),
    sugarG: num(500).optional(),
    sodiumMg: num(20000).optional(),
    isDrink: z.boolean().optional(),
  })
  .strict();

export type CustomFoodInputT = z.infer<typeof CustomFoodInput>;

/** 등록(같은 이름이면 고쳐 쓰기). 칼로리나 탄·단·지 중 하나는 있어야 한다. */
export async function saveUserFood(userId: number, raw: unknown): Promise<FoodItem> {
  const parsed = CustomFoodInput.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_custom_food");
  const v = parsed.data;
  const carbG = v.carbG ?? 0;
  const proteinG = v.proteinG ?? 0;
  const fatG = v.fatG ?? 0;
  const fromMacros = Math.round(carbG * 4 + proteinG * 4 + fatG * 9);
  const kcal = v.kcal ?? null;
  if (kcal === null && fromMacros === 0) throw new ApiError(400, "custom_food_needs_numbers");
  if ([...FOOD_BY_CODE.values()].some((f) => f.name === v.name)) throw new ApiError(409, "custom_food_exists");

  const count = await prisma.customFood.count({ where: { userId } });
  const existing = await prisma.customFood.findUnique({ where: { userId_name: { userId, name: v.name } } });
  if (!existing && count >= MAX_CUSTOM_FOODS) throw new ApiError(400, "custom_food_limit");

  const data = {
    aliases: (v.aliases ?? []).join(","),
    servingG: v.servingG ?? 100,
    kcal: Math.round(kcal ?? fromMacros),
    carbG,
    proteinG,
    fatG,
    sugarG: Math.min(v.sugarG ?? 0, carbG || (v.sugarG ?? 0)),
    sodiumMg: Math.round(v.sodiumMg ?? 0),
    isDrink: v.isDrink ?? false,
  };
  const row = await prisma.customFood.upsert({
    where: { userId_name: { userId, name: v.name } },
    create: { userId, name: v.name, ...data },
    update: data,
  });
  return customToFood(row);
}

export async function deleteUserFood(userId: number, code: string): Promise<void> {
  if (!isCustomCode(code)) throw new ApiError(400, "invalid_custom_food");
  const id = Number(code.slice(1));
  const res = await prisma.customFood.deleteMany({ where: { id, userId } });
  if (res.count === 0) throw new ApiError(404, "custom_food_not_found");
}

/** 기록에 쓰인 내 음식은 다음 인식 때 앞쪽 후보가 되도록 사용 횟수를 올린다. */
export async function bumpUserFoods(userId: number, codes: string[]): Promise<void> {
  const ids = codes.filter(isCustomCode).map((c) => Number(c.slice(1)));
  if (ids.length === 0) return;
  await prisma.customFood.updateMany({ where: { userId, id: { in: ids } }, data: { useCount: { increment: 1 } } });
}
