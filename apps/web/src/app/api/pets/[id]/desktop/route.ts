import { togglePetDesktop } from "@/lib/pets";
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
    const pet = await togglePetDesktop(
      user.id,
      petId,
      body.isOnDesktop as boolean
    );
    return jsonOk({ pet });
  } catch (err) {
    return handleRouteError(err);
  }
}
