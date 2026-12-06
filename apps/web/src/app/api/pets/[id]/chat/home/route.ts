import { getChatRoomHome } from "@/lib/chat/room-home";
import { publicChatResponse } from "@/lib/chat/surfaces/store";
import { handleRouteError, jsonOk, parsePositiveInt, requireUserByNickname } from "@/lib/users";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const petId = parsePositiveInt((await context.params).id, "invalid_pet_id");
    const user = await requireUserByNickname(new URL(request.url).searchParams.get("nickname") ?? "");
    return jsonOk(publicChatResponse({ home: await getChatRoomHome(user.id, petId) }, user.birthYear));
  } catch (error) { return handleRouteError(error); }
}
