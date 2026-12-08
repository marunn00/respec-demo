import { captureText } from "@/lib/connectors/hub";
import { requireOwnedPet } from "@/lib/ingest/sync";
import { ApiError, handleRouteError, jsonOk, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const petId = await requireOwnedPet(user.id, body.petId);
    if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 200_000) {
      throw new ApiError(400, "invalid_text");
    }
    return jsonOk({ capture: await captureText(user.id, user.nickname, petId, body.text) });
  } catch (err) {
    return handleRouteError(err);
  }
}
