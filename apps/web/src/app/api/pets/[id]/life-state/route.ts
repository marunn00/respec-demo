import { now } from "@/lib/life/clock";
import { getLifeStateDto } from "@/lib/life/engine";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export const dynamic = "force-dynamic";

/** GET /api/pets/[id]/life-state?nickname= → { ok, state: PetLifeStateDto } */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const url = new URL(request.url);
    const user = await requireUserByNickname(url.searchParams.get("nickname") ?? "");
    const state = await getLifeStateDto(user.id, petId, now());
    return jsonOk({ state });
  } catch (err) {
    return handleRouteError(err);
  }
}
