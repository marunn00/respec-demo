import { deleteMeal } from "@/lib/meal/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  requireUserByNickname,
} from "@/lib/users";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; logId: string }> }
) {
  try {
    const { id, logId } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const mealId = parsePositiveInt(logId, "invalid_meal_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    return jsonOk(await deleteMeal(user.id, petId, mealId));
  } catch (err) {
    return handleRouteError(err);
  }
}
