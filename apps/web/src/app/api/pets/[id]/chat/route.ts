import { publicChatResponse } from "@/lib/chat/surfaces/store";
import { listPetChatMessages, runPetDialogue } from "@/lib/llm/agent";
import {
  handleRouteError,
  jsonOk,
  parsePositiveInt,
  readJsonBody,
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
    const messages = await listPetChatMessages(user.id, petId);
    return jsonOk(publicChatResponse({ messages }, user.birthYear));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const petId = parsePositiveInt(id, "invalid_pet_id");
    const body = await readJsonBody(request);
    const user = await requireUserByNickname(body.nickname);
    const result = await runPetDialogue(
      user.id,
      petId,
      body.message as string
    );
    return jsonOk(publicChatResponse(result, user.birthYear));
  } catch (err) {
    return handleRouteError(err);
  }
}
