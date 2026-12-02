import { updatePetWearable } from "@/lib/inventory";
import type { WearableSlot } from "@/lib/types";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const pet = await updatePetWearable(user.id, petId, {
      slot: body.slot as WearableSlot,
      itemId: body.itemId as string | null,
      moveFromPetId: body.moveFromPetId as number | undefined,
    });
    return jsonOk({ pet });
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
