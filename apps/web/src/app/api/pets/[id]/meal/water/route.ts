import { addWater, removeWater } from "@/lib/meal/service";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk(await addWater(user.id, petId, body.ml, "tap"), 201);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const logId = parsePositiveInt(url.searchParams.get("logId") ?? "", "invalid_water_id");
    return jsonOk(await removeWater(user.id, petId, logId));
  } catch (err) {
    return handleRouteError(err);
  }
}
