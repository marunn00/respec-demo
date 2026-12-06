import { setPetWearables } from "@/lib/decor/service";
import { updatePetWearable } from "@/lib/inventory";
import type { WearableSlot } from "@/lib/types";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
  requireUserByNickname,
} from "@/lib/users";

/** PUT /api/pets/[id]/wearables { nickname, head, face, back, swap?, moveFromPetId? } */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await setPetWearables(user.id, petId, {
      head: body.head,
      face: body.face,
      back: body.back,
      swap: body.swap,
      moveFromPetId: body.moveFromPetId,
    });
    return jsonOk(result);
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
