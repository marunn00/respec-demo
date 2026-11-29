import { deleteUserPet, getUserPet } from "@/lib/pets";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  requireUserByNickname,
} from "@/lib/users";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    const pet = await getUserPet(user.id, petId);
    return jsonOk({ pet });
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
    const user = await requireUserByNickname(
      url.searchParams.get("nickname") ?? ""
    );
    await deleteUserPet(user.id, petId);
    return jsonOk({ deletedPetId: petId });
  } catch (err) {
    return handleRouteError(err);
  }
}
