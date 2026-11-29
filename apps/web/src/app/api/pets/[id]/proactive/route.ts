import { generateProactiveGreeting } from "@/lib/llm/agent";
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
    const result = await generateProactiveGreeting(user.id, petId, {
      period: body.period,
      force: body.force === true,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
