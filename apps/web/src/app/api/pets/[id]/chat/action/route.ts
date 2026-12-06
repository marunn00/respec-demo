import { handleChatAction } from "@/lib/chat/actions";
import { publicChatResponse } from "@/lib/chat/surfaces/store";
import { handleRouteError, jsonOk, parsePositiveInt, readJsonBody, requireUserByNickname } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const petId = parsePositiveInt((await context.params).id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    return jsonOk(publicChatResponse(await handleChatAction(user.id, petId, body), user.birthYear));
  } catch (error) { return handleRouteError(error); }
}
