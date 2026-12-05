import { deleteUserFood, isCustomCode, listUserFoods, saveUserFood } from "@/lib/meal/customFoods";
import { itemNutrition, searchFoods, type FoodItem } from "@/lib/meal/foods";
import { prisma } from "@/lib/db";
import {
  ApiError,
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

function toDto(f: FoodItem, mine: readonly FoodItem[]) {
  return {
    code: f.code,
    name: f.name,
    servingG: f.servingG,
    role: f.role,
    custom: isCustomCode(f.code),
    per1: itemNutrition(f.code, 1, mine),
  };
}

async function requireMealPetOwner(nickname: unknown, petId: number) {
  const user = await requireUserByNickname(nickname);
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId: user.id } });
  if (!pet) throw new ApiError(404, "pet_not_found");
  if (pet.category !== "meal") throw new ApiError(400, "not_meal_pet");
  return user;
}

/** 직접 검색 (확인 시트에서 음식 추가/교체). nickname이 있으면 내가 등록한 음식도 같이. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").slice(0, 40);
    const nickname = url.searchParams.get("nickname");
    let mine: FoodItem[] = [];
    if (nickname) {
      const user = await requireMealPetOwner(nickname, petId);
      mine = await listUserFoods(user.id);
    }
    const foods = searchFoods(q, 12, mine).map((f) => toDto(f, mine));
    return jsonOk({ foods });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 못 찾은 음식 직접 등록 → 서버에 저장, 다음부터 인식 후보에 들어간다. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireMealPetOwner(body.nickname, petId);
    const food = await saveUserFood(user.id, body.food);
    const mine = await listUserFoods(user.id);
    return jsonOk({ food: toDto(food, mine) }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 내가 등록한 음식 지우기 (?code=U12). 이미 저장한 기록의 숫자는 그대로 남는다. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireMealPetOwner(url.searchParams.get("nickname"), petId);
    await deleteUserFood(user.id, url.searchParams.get("code") ?? "");
    return jsonOk({});
  } catch (err) {
    return handleRouteError(err);
  }
}
