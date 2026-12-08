import { markThreadRead } from "@/lib/life/inbox";
import { ApiError, handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

/** POST /api/inbox/read { nickname, petId } → { ok, marked } */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const petId = typeof body.petId === "number" && Number.isSafeInteger(body.petId) && body.petId > 0 ? body.petId : null;
    if (!petId) throw new ApiError(400, "invalid_pet_id");
    const marked = await markThreadRead(user.id, user.nickname, petId);
    return jsonOk({ marked });
  } catch (err) {
    return handleRouteError(err);
  }
}
