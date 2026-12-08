import { getMealToday, upsertMealProfile } from "@/lib/meal/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

/** 식단 펫 오늘 요약 (목표·기록·물·할 일·7일 점). 프로필이 없으면 needsSetup. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const today = await getMealToday(user.id, petId);
    return jsonOk({ today });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** 프로필 설정·수정 (성별·키·활동량·모드·숫자 표시·컵 크기). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const profile = await upsertMealProfile(user.id, petId, body.profile);
    const today = await getMealToday(user.id, petId);
    return jsonOk({ profile, today });
  } catch (err) {
    return handleRouteError(err);
  }
}
