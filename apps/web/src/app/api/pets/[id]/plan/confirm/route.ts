import { confirmGoalPlan } from "@/lib/llm/agent";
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
    const result = await confirmGoalPlan(user.id, petId, {
      plan: body.plan,
      planId: body.planId,
    });
    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
