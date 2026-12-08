import { getHouseDecor, updateHouseDecor } from "@/lib/inventory";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const houseDecor = await getHouseDecor(user.id, petId);
    return jsonOk({ petId, houseDecor });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await updateHouseDecor(user.id, petId, {
      skinId: body.skinId,
      yard: body.yard,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context);
}
