import { listPetMemories } from "@/lib/llm/agent";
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
    const memories = await listPetMemories(user.id, petId);
    return jsonOk({ memories });
  } catch (err) {
    return handleRouteError(err);
  }
}
